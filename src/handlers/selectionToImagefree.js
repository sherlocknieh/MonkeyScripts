import { isSupportedUrl } from '../core/sites.js';
import { buildImagefreePromptUrl } from '../core/imagefreePrompt.js';

// 在已支持的站点选中文字后浮现一个按钮，点开 imagefree 生成器并自动带入选中的提示词。
// imagefree 侧由 imagefree.js 读取 hash 填入 #prompt。
const BUTTON_ID = 'nsfw-imagefree-selection';
// 与站点「分享提示词」的上限一致，避免把整页正文塞进 URL
const MAX_PROMPT_LENGTH = 5000;
// 选区还在拖动时 selectionchange 会连续触发，停顿后才弹出按钮，避免跟手抖
const SHOW_DELAY = 180;

let button = null;
let pendingPrompt = '';
let showTimer = null;

function hideButton() {
    clearTimeout(showTimer);
    showTimer = null;
    if (button) button.style.display = 'none';
    pendingPrompt = '';
}

function openInBackground(url) {
    // GM_openInTab 是唯一能让浏览器把新标签放在后台的接口（grant 见 vite.config.js）；
    // 没有脚本管理器环境时退回普通新标签
    if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active: false });
        return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
}

function openImagefree() {
    if (!pendingPrompt) return;
    const url = buildImagefreePromptUrl(pendingPrompt);
    hideButton();
    openInBackground(url);
}

function ensureButton() {
    if (button && button.isConnected) return button;

    button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Imagefree 生成图片';
    button.title = '用选中的文字打开 Imagefree 生成图片';
    // 页面样式可能重设 button 的外观，先全部复位再写内联样式
    button.style.all = 'initial';
    Object.assign(button.style, {
        position: 'fixed',
        zIndex: '2147483647',
        display: 'none',
        padding: '6px 10px',
        border: '0',
        borderRadius: '999px',
        background: 'rgba(0, 0, 0, 0.85)',
        color: '#fff',
        font: '12px/1.4 system-ui, sans-serif',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
    });
    // 按下按钮时保住选区，否则浏览器会先清空选区再触发 click
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', openImagefree);
    document.body.appendChild(button);
    return button;
}

function showForSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
        hideButton();
        return;
    }

    const text = selection.toString().trim();
    if (!text) {
        hideButton();
        return;
    }

    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) {
        hideButton();
        return;
    }

    pendingPrompt = text.slice(0, MAX_PROMPT_LENGTH);
    const el = ensureButton();
    el.style.display = 'block';
    // 先显示再量尺寸，才能把按钮收进视口
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(
        Math.max(8, rect.right - width),
        Math.max(8, window.innerWidth - width - 8),
    );
    const below = rect.bottom + 8;
    const top = below + height <= window.innerHeight ? below : rect.top - height - 8;
    el.style.left = `${left}px`;
    el.style.top = `${Math.max(8, top)}px`;
}

function scheduleShow() {
    clearTimeout(showTimer);
    showTimer = setTimeout(showForSelection, SHOW_DELAY);
}

function onMouseDown(event) {
    // 点在按钮上时保留当前选区；点别处就收起按钮
    // 脚本在用户脚本沙箱里运行时 `instanceof Element` 可能跨 realm 失配，直接判断 closest
    if (event.target?.closest?.(`#${BUTTON_ID}`)) return;
    hideButton();
}

export default function initSelectionToImagefreeHandler() {
    const { hostname } = window.location;
    if (!isSupportedUrl()) return;
    // imagefree 自己页面不需要悬浮按钮
    if (hostname === 'imagefree.org' || hostname.endsWith('.imagefree.org')) return;

    document.addEventListener('selectionchange', scheduleShow);
    document.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('scroll', hideButton, true);
    window.addEventListener('resize', hideButton);

    return () => {
        document.removeEventListener('selectionchange', scheduleShow);
        document.removeEventListener('mousedown', onMouseDown, true);
        window.removeEventListener('scroll', hideButton, true);
        window.removeEventListener('resize', hideButton);
        hideButton();
        button?.remove();
        button = null;
    };
}
