import ElementTracker from '../core/ElementTracker.js';

const VOLUME = 0.5;
// 站点可能在 loadeddata / playing 里把视频重新静音（CreatePorn 的播放器就在 onLoadedData 里写 muted=true）。
// 每个视频最多自动补两次，避免浏览器拦下有声自动播放后进入「取消静音 → 暂停 → 恢复静音」的循环
const MAX_UNMUTE_ATTEMPTS = 2;
const attempts = new WeakMap();

function applyVolume(video) {
    video.volume = VOLUME;
}

// 站点的静音按钮通常和视频在同一个播放器容器里，向上找有限层即可；标签用英文或中文
function isMuteButton(button, action) {
    const label = (button.getAttribute('aria-label') || '').trim().toLowerCase();
    if (!label) return false;
    if (action === 'unmute') {
        return label.includes('unmute') || label.includes('取消静音') || label.includes('开启声音');
    }
    return (label === 'mute' || label.includes('静音') || label.includes('关闭声音'))
        && !label.includes('unmute')
        && !label.includes('取消静音');
}

function findMuteButton(video, action) {
    let root = video.parentElement;
    for (let depth = 0; depth < 4 && root; depth++, root = root.parentElement) {
        for (const button of root.querySelectorAll('button[aria-label]')) {
            if (!button.disabled && isMuteButton(button, action)) return button;
        }
    }
    return null;
}

// 优先点站点的静音图标，让播放器自己的状态和图标一起更新；没有按钮时退回改 video.muted
function unmute(video) {
    applyVolume(video);
    if (!video.muted) return;
    const button = findMuteButton(video, 'unmute');
    if (button) {
        button.click();
        // 站点的点击处理器没生效时至少保证视频有声
        if (video.muted) video.muted = false;
    } else {
        video.muted = false;
    }
}

// 没有用户手势时，浏览器会把「由静音自动播放改为有声」视为被拦下的自动播放并暂停视频。
// 这时通过静音图标把站点状态也切回静音，再把播放接回去；等用户第一次交互再真正取消静音。
function tryUnmute(video) {
    applyVolume(video);
    if (!video.muted) return;
    // 没有手势时，自动播放视频改成有声会被浏览器暂停；先保持静音播放，
    // 等第一次 pointerdown/keydown 再由 onGesture 点静音图标解除
    if (!hasUserActivation() && video.autoplay) return;

    const wasPlaying = !video.paused;
    unmute(video);
    if (!wasPlaying || !video.paused) return;

    requestAnimationFrame(() => {
        if (!video.paused) return;
        const button = findMuteButton(video, 'mute');
        if (button) button.click();
        if (!video.muted) video.muted = true;
        video.play().catch(() => {});
    });
}

function enforceUnmuted(video) {
    if (!video.muted) return;
    const count = attempts.get(video) || 0;
    if (count >= MAX_UNMUTE_ATTEMPTS) return;
    attempts.set(video, count + 1);
    tryUnmute(video);
}

function hasUserActivation() {
    return navigator.userActivation?.hasBeenActive ?? false;
}

export const manifest = { id: 'video', order: 10, init: initVideoHandler };

export default function initVideoHandler() {
    const tracker = new ElementTracker();
    tracker.track('video', video => {
        tryUnmute(video);
        if (window.location.href.includes('musedam.cc')) video.play().catch(() => {});
    });

    // 事件冒泡到站点的处理器后才会看到最终的 muted 状态，因此用微任务补一次
    const onMediaEvent = event => {
        if (!(event.target instanceof HTMLVideoElement)) return;
        const video = event.target;
        queueMicrotask(() => enforceUnmuted(video));
    };

    // 浏览器要求有声播放必须由用户手势发起；第一次交互时把当前所有视频解除静音。
    // 捕获阶段先执行：如果用户点的是站点自己的静音按钮，这里看到的还是未静音状态，
    // 随后站点的处理器再静音，不会被脚本抢回来。
    const onGesture = event => {
        if (!event.isTrusted) return;
        document.querySelectorAll('video').forEach(unmute);
        document.removeEventListener('pointerdown', onGesture, true);
        document.removeEventListener('keydown', onGesture, true);
    };

    document.addEventListener('loadeddata', onMediaEvent, true);
    document.addEventListener('canplay', onMediaEvent, true);
    document.addEventListener('playing', onMediaEvent, true);
    document.addEventListener('pointerdown', onGesture, true);
    document.addEventListener('keydown', onGesture, true);

    return () => {
        document.removeEventListener('loadeddata', onMediaEvent, true);
        document.removeEventListener('canplay', onMediaEvent, true);
        document.removeEventListener('playing', onMediaEvent, true);
        document.removeEventListener('pointerdown', onGesture, true);
        document.removeEventListener('keydown', onGesture, true);
    };
}
