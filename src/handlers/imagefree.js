import ElementTracker from '../core/ElementTracker.js';
import { PROMPT_HASH_KEY, readImagefreePrompt } from '../core/imagefreePrompt.js';

// imagefree 的生成器把提示词框锁成固定高度、预览框锁成 1:1：
// 长提示词只能在框内滚动，非方形图片被 object-cover 裁掉边缘。
const PROMPT_SELECTOR = '#prompt';
const GENERATE_SELECTOR = '#generate-btn';
const PREVIEW_SELECTOR = '#preview-container';
const IMAGE_SELECTOR = '#generated-image';
// 站点默认高度 82px；长到上限后不再变高，改为内部滚动，避免生成按钮被推到屏幕外
const PROMPT_MIN_HEIGHT = 82;
const PROMPT_MAX_HEIGHT = 320;

// 元素 -> 它那对监听的清理函数；tracker 的回调可能重复触发，这里保证只绑一次
const promptCleanups = new Map();
const imageCleanups = new Map();
// 从外站链接带进来的提示词；输入框出现后填一次
let pendingPrompt = '';
// 填入提示词后把生成按钮滚到视野内；按钮可能比输入框晚出现，先记标记
let pendingScrollToGenerate = false;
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

function clearPromptHash() {
    if (!window.location.hash.startsWith(`#${PROMPT_HASH_KEY}=`)) return;
    const url = new URL(window.location.href);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
}

function scrollToGenerate() {
    const button = document.querySelector(GENERATE_SELECTOR);
    if (!button) return;
    pendingScrollToGenerate = false;
    // 等一帧让输入框长高、验证区布局稳定后再滚，block: center 避免被吸顶栏挡住
    scrollRaf = requestAnimationFrame(() => {
        button.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}

function applyPendingPrompt(el) {
    if (!pendingPrompt) return;
    const text = pendingPrompt;
    pendingPrompt = '';
    // 站点已从分享链接回填提示词时不覆盖；清掉 hash，刷新时不再重复填
    if (!el.value.trim()) {
        el.value = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    clearPromptHash();
    // 带提示词打开时直接落到生成按钮，省去手动下滑
    pendingScrollToGenerate = true;
    scrollToGenerate();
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
    // 脚本注入时图片可能已经加载完成，load 不会再触发
    if (image.complete) apply();

    imageCleanups.set(image, () => {
        image.removeEventListener('load', apply);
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
    // 生成按钮若晚于输入框出现（或直接访问时已在页面），在这里补一次滚动
    tracker.track(GENERATE_SELECTOR, () => {
        if (pendingScrollToGenerate) scrollToGenerate();
    });
    tracker.track(IMAGE_SELECTOR, bindImage);

    return () => {
        pendingPrompt = '';
        pendingScrollToGenerate = false;
        cancelAnimationFrame(scrollRaf);
        for (const cleanup of promptCleanups.values()) cleanup();
        promptCleanups.clear();
        for (const cleanup of imageCleanups.values()) cleanup();
        imageCleanups.clear();
    };
}
