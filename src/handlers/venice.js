import ElementTracker from '../core/ElementTracker.js';
import { ICONS } from '../core/icons.js';
import { buildImagefreePromptUrl } from '../core/imagefreePrompt.js';
import openInBackground from '../core/openInBackground.js';

// Venice 回复里的代码块，把整段代码当提示词，在后台标签打开 imagefree 生成器。
const CODEBLOCK_SELECTOR = 'div.codeblock';
const CODE_SELECTOR = 'pre code';
// 消息底部的操作栏（复制、重新生成、编辑、删除、文本详细信息）
const ACTIONS_SELECTOR = '.minds-chat-message-actions';
const MESSAGE_SELECTOR = '.assistant';
const OPEN_ALL_CLASS = 'nsfw-imagefree-open-all';
// 与站点分享提示词的上限一致，避免超长代码把 URL 撑到浏览器上限
const MAX_PROMPT_LENGTH = 5000;

// 操作栏 -> 清理函数；tracker 可能重复回调，这里保证每个位置只加一次按钮
const cleanups = new Map();

function readCode(block) {
    const code = block.querySelector(CODE_SELECTOR) || block.querySelector('pre');
    return code?.textContent?.trim().slice(0, MAX_PROMPT_LENGTH) || '';
}

// 没有代码块的回答直接用正文当提示词，克隆后剔除按钮、图标和操作栏
function readMessageText(message) {
    const clone = message.cloneNode(true);
    clone.querySelectorAll(`${ACTIONS_SELECTOR}, button, svg, script, style`).forEach(node => node.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT_LENGTH);
}

// 一次打开整条回答：有代码块就每个代码块各开一个后台 imagefree 标签，
// 没有代码块则用回答正文开一个
function openAllCodeblocks(group) {
    const message = group.closest(MESSAGE_SELECTOR);
    if (!message) return;
    const blocks = message.querySelectorAll(CODEBLOCK_SELECTOR);
    if (!blocks.length) {
        const prompt = readMessageText(message);
        if (prompt) openInBackground(buildImagefreePromptUrl(prompt));
        return;
    }
    for (const block of blocks) {
        const prompt = readCode(block);
        if (prompt) openInBackground(buildImagefreePromptUrl(prompt));
    }
}

function decorateActions(group) {
    if (!group || cleanups.has(group)) return;
    // 只处理回答消息，用户消息的操作栏不加按钮
    if (!group.closest(MESSAGE_SELECTOR)) return;
    if (group.querySelector(`.${OPEN_ALL_CLASS}`)) return;

    // 复用操作栏图标按钮的 class，跟随站点的尺寸、hover 和暗色主题
    const sample = group.querySelector('button');
    const button = document.createElement('button');
    button.type = 'button';
    if (sample) button.className = sample.className;
    button.classList.add(OPEN_ALL_CLASS);
    button.setAttribute('aria-label', '在 Imagefree 中打开本回答');
    button.title = '在后台打开 Imagefree：有代码块时逐个打开，否则用回答正文';
    button.innerHTML = ICONS.openExternal;
    const onClick = () => openAllCodeblocks(group);
    button.addEventListener('click', onClick);
    group.appendChild(button);

    cleanups.set(group, () => {
        button.removeEventListener('click', onClick);
        button.remove();
    });
}

export default function initVeniceHandler() {
    const { hostname } = window.location;
    if (hostname !== 'venice.ai' && !hostname.endsWith('.venice.ai')) return;

    const tracker = new ElementTracker();
    tracker.track(ACTIONS_SELECTOR, decorateActions);

    return () => {
        for (const cleanup of cleanups.values()) cleanup();
        cleanups.clear();
    };
}
