import ElementTracker from '../core/ElementTracker.js';
import { readImagefreePrompt } from '../core/imagefreePrompt.js';

// imagefree 的生成器把提示词框锁成固定高度、预览框锁成 1:1：
// 长提示词只能在框内滚动，非方形图片被 object-cover 裁掉边缘。
const PROMPT_SELECTOR = '#prompt';
const PREVIEW_SELECTOR = '#preview-container';
const GENERATE_SELECTOR = '#generate-btn';
const IMAGE_SELECTOR = '#generated-image';
const LOADING_SELECTOR = '#loading-state';
// 填入提示词后滚到这里：优先图片预览区，结构改版缺失时退回生成按钮
const SCROLL_TARGETS = [PREVIEW_SELECTOR, GENERATE_SELECTOR];
// 站点默认高度 82px；长到上限后不再变高，改为内部滚动，避免生成按钮被推到屏幕外
const PROMPT_MIN_HEIGHT = 82;
const PROMPT_MAX_HEIGHT = 320;

// 标签栏进度：站点用 #loading-state 的 display 表示生成中，结果图加载完成表示成功。
// 生成失败/超时时 loading 被隐藏但图片仍隐藏，因此把「结束」和「成功」分开判断。
const SPINNER_FRAME_COUNT = 8;
const SPINNER_INTERVAL = 100;
const SUCCESS_ICON = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
    + '<circle cx="32" cy="32" r="32" fill="#16a34a"/>'
    + '<path d="M17 33l10 10 20-22" fill="none" stroke="#fff" stroke-width="7" '
    + 'stroke-linecap="round" stroke-linejoin="round"/>'
    + '</svg>',
);

// 元素 -> 它那对监听的清理函数；tracker 的回调可能重复触发，这里保证只绑一次
const promptCleanups = new Map();
const imageCleanups = new Map();
const loadingCleanups = new Map();

// idle / generating / success-pending / success；pending 表示生成已结束、结果图还在加载
let progressState = 'idle';
let spinnerFrames = null;
let spinnerFrameIndex = 0;
let spinnerTimer = 0;
let pendingTimer = 0;
let iconLink = null;
let iconOriginal = null;
let createdIcon = false;
// 从外站链接带进来的提示词；输入框出现后填一次
let pendingPrompt = '';
// 填入提示词后把图片区滚到视野内；目标可能比输入框晚出现，先记标记
let pendingScroll = false;
let scrollRaf = 0;

function resizePrompt(el) {
    // 先归零再量：内容变短时高度才会跟着缩回去
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    const contentHeight = el.scrollHeight + border;
    el.style.height = `${Math.max(PROMPT_MIN_HEIGHT, Math.min(contentHeight, PROMPT_MAX_HEIGHT))}px`;
    el.style.minHeight = `${PROMPT_MIN_HEIGHT}px`;
    el.style.maxHeight = `${PROMPT_MAX_HEIGHT}px`;
    // 没到上限时不留滚动条，超过后框内滚动
    el.style.overflowY = contentHeight > PROMPT_MAX_HEIGHT ? 'auto' : 'hidden';
}

function scrollToTarget() {
    const target = SCROLL_TARGETS.map(selector => document.querySelector(selector)).find(Boolean);
    if (!target) return;
    pendingScroll = false;
    // 等一帧让输入框长高、预览区布局稳定后再滚，block: center 避免被吸顶栏挡住
    scrollRaf = requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}

function applyPendingPrompt(el) {
    if (!pendingPrompt) return;
    const text = pendingPrompt;
    pendingPrompt = '';
    // 站点已从分享链接回填提示词时不覆盖；hash 保留在地址栏，刷新时还能再次带入
    if (!el.value.trim()) {
        el.value = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // 带提示词打开时直接落到图片预览区，省去手动下滑
    pendingScroll = true;
    scrollToTarget();
}

function bindPrompt(el) {
    if (promptCleanups.has(el)) return;

    const original = {
        height: el.style.height,
        minHeight: el.style.minHeight,
        maxHeight: el.style.maxHeight,
        overflowY: el.style.overflowY,
    };
    const onInput = () => resizePrompt(el);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onInput);
    // 从分享链接带提示词进来时页面脚本直接写 value，不触发 input，初始化先量一次
    resizePrompt(el);
    applyPendingPrompt(el);

    promptCleanups.set(el, () => {
        el.removeEventListener('input', onInput);
        el.removeEventListener('change', onInput);
        el.style.height = original.height;
        el.style.minHeight = original.minHeight;
        el.style.maxHeight = original.maxHeight;
        el.style.overflowY = original.overflowY;
    });
}

function ensureIconLink() {
    if (iconLink?.isConnected) return iconLink;
    iconLink = document.querySelector('link[rel~="icon"]');
    if (iconLink) {
        createdIcon = false;
        iconOriginal = {
            href: iconLink.getAttribute('href'),
            type: iconLink.getAttribute('type'),
        };
    } else {
        // 站点没给 icon 链接时自己建一个，清理时移除
        iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        document.head.appendChild(iconLink);
        createdIcon = true;
        iconOriginal = null;
    }
    return iconLink;
}

function setTabIcon(url, type) {
    const link = ensureIconLink();
    link.href = url;
    link.type = type;
}

function restoreTabIcon() {
    if (!iconLink) return;
    if (createdIcon) {
        iconLink.remove();
    } else if (iconLink.isConnected) {
        // 站点原本可能没写 type，用 null 判断避免留下空属性
        if (iconOriginal?.href == null) iconLink.removeAttribute('href');
        else iconLink.setAttribute('href', iconOriginal.href);
        if (iconOriginal?.type == null) iconLink.removeAttribute('type');
        else iconLink.setAttribute('type', iconOriginal.type);
    }
    iconLink = null;
    iconOriginal = null;
    createdIcon = false;
}

// 用 canvas 逐帧画旋转的绿色圆弧，比 GIF 更可控，也不依赖外链资源
function buildSpinnerFrames() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const frames = [];
    const center = size / 2;
    for (let i = 0; i < SPINNER_FRAME_COUNT; i++) {
        ctx.clearRect(0, 0, size, size);
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(22, 163, 74, 0.25)';
        ctx.beginPath();
        ctx.arc(center, center, 24, 0, Math.PI * 2);
        ctx.stroke();

        const start = (i / SPINNER_FRAME_COUNT) * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = '#16a34a';
        ctx.beginPath();
        ctx.arc(center, center, 24, start, start + Math.PI * 1.25);
        ctx.stroke();
        frames.push(canvas.toDataURL('image/png'));
    }
    return frames;
}

function stopSpinner() {
    clearInterval(spinnerTimer);
    spinnerTimer = 0;
}

function showSpinner() {
    spinnerFrames ||= buildSpinnerFrames();
    stopSpinner();
    spinnerFrameIndex = 0;
    setTabIcon(spinnerFrames[0], 'image/png');
    spinnerTimer = setInterval(() => {
        spinnerFrameIndex = (spinnerFrameIndex + 1) % spinnerFrames.length;
        setTabIcon(spinnerFrames[spinnerFrameIndex], 'image/png');
    }, SPINNER_INTERVAL);
}

function startGenerating() {
    progressState = 'generating';
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    showSpinner();
}

function markSuccess() {
    if (progressState === 'success') return;
    progressState = 'success';
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    stopSpinner();
    setTabIcon(SUCCESS_ICON, 'image/svg+xml');
}

// 失败/超时：loading 隐藏但结果图没有出现，停掉动画并还原站点图标
function markInterrupted() {
    progressState = 'idle';
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    stopSpinner();
    restoreTabIcon();
}

function isLoading(loading) {
    return getComputedStyle(loading).display !== 'none';
}

function syncProgress(loading) {
    if (isLoading(loading)) {
        if (progressState !== 'generating') startGenerating();
        return;
    }
    if (progressState !== 'generating') return;

    // 页面先隐藏 loading 再显示结果图；图片可见说明是在等加载，不是中断
    const image = document.querySelector(IMAGE_SELECTOR);
    const waitingImage = image
        && getComputedStyle(image).display !== 'none'
        && image.getAttribute('src');
    if (!waitingImage) {
        markInterrupted();
        return;
    }

    progressState = 'success-pending';
    if (image.complete && image.naturalWidth) markSuccess();
    // 结果图加载失败或长时间无响应时按中断处理，不能让标签页一直转
    else pendingTimer = setTimeout(markInterrupted, 10000);
}

// 结果图加载完成才是成功；图片元素在 handler 里已经绑定，这里复用同一个 load 事件
function onGeneratedImageLoad() {
    if (progressState === 'generating' || progressState === 'success-pending') markSuccess();
}

function bindLoading(el) {
    if (loadingCleanups.has(el)) return;
    const observer = new MutationObserver(() => syncProgress(el));
    observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
    // 脚本晚注入时可能正处在生成中，初始化先同步一次
    syncProgress(el);
    loadingCleanups.set(el, () => observer.disconnect());
}

function bindImage(image) {
    if (imageCleanups.has(image)) return;
    const container = image.closest(PREVIEW_SELECTOR);
    if (!container) return;

    const original = {
        aspectRatio: container.style.aspectRatio,
        objectFit: image.style.objectFit,
        height: image.style.height,
    };

    const apply = () => {
        if (!image.naturalWidth || !image.naturalHeight) return;
        // 容器按图片原生比例撑开，图片用 contain 完整显示，不再被方形框裁切
        container.style.aspectRatio = `${image.naturalWidth} / ${image.naturalHeight}`;
        image.style.objectFit = 'contain';
        image.style.height = 'auto';
    };
    image.addEventListener('load', apply);
    image.addEventListener('load', onGeneratedImageLoad);
    // 脚本注入时图片可能已经加载完成，load 不会再触发
    if (image.complete) apply();

    imageCleanups.set(image, () => {
        image.removeEventListener('load', apply);
        image.removeEventListener('load', onGeneratedImageLoad);
        if (original.aspectRatio) container.style.aspectRatio = original.aspectRatio;
        else container.style.removeProperty('aspect-ratio');
        image.style.objectFit = original.objectFit;
        image.style.height = original.height;
    });
}

export default function initImagefreeHandler() {
    const { hostname } = window.location;
    if (hostname !== 'imagefree.org' && !hostname.endsWith('.imagefree.org')) return;

    pendingPrompt = readImagefreePrompt();
    const tracker = new ElementTracker();
    tracker.track(PROMPT_SELECTOR, bindPrompt);
    // 预览区/生成按钮若晚于输入框出现，在这里补一次滚动
    tracker.track(SCROLL_TARGETS.join(','), () => {
        if (pendingScroll) scrollToTarget();
    });
    tracker.track(IMAGE_SELECTOR, bindImage);
    tracker.track(LOADING_SELECTOR, bindLoading);

    return () => {
        pendingPrompt = '';
        pendingScroll = false;
        cancelAnimationFrame(scrollRaf);
        for (const cleanup of promptCleanups.values()) cleanup();
        promptCleanups.clear();
        for (const cleanup of imageCleanups.values()) cleanup();
        imageCleanups.clear();
        for (const cleanup of loadingCleanups.values()) cleanup();
        loadingCleanups.clear();
        clearTimeout(pendingTimer);
        pendingTimer = 0;
        stopSpinner();
        restoreTabIcon();
        progressState = 'idle';
        spinnerFrames = null;
    };
}
