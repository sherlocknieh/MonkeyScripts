import ElementTracker from '../core/ElementTracker.js';
import { buildImagefreePromptUrl } from '../core/imagefreePrompt.js';
import openInBackground from '../core/openInBackground.js';

// Venice 回复里的代码块自带 Copy code / 下载按钮的头部，这里在同一组按钮里加一个
// 「Imagefree」按钮：把整段代码当提示词，在后台标签打开 imagefree 生成器。
const CODEBLOCK_SELECTOR = 'div.codeblock';
const HEADER_SELECTOR = '.code-block-header';
const CODE_SELECTOR = 'pre code';
const BUTTON_CLASS = 'nsfw-imagefree-codeblock';
// 消息底部的操作栏（复制、重新生成、编辑、删除、文本详细信息）
const ACTIONS_SELECTOR = '.minds-chat-message-actions';
const MESSAGE_SELECTOR = '.assistant';
const OPEN_ALL_CLASS = 'nsfw-imagefree-open-all';
const OPEN_ALL_ICON = '<svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg"><path d="M15 3h6v6"></path><path d="M10 14L21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path></svg>';
// 与站点分享提示词的上限一致，避免超长代码把 URL 撑到浏览器上限
const MAX_PROMPT_LENGTH = 5000;

// 代码块/操作栏 -> 清理函数；tracker 可能重复回调，这里保证每个位置只加一次按钮
const cleanups = new Map();

function readCode(block) {
    const code = block.querySelector(CODE_SELECTOR) || block.querySelector('pre');
    return code?.textContent?.trim().slice(0, MAX_PROMPT_LENGTH) || '';
}

function decorate(block) {
    if (!block || cleanups.has(block)) return;
    const header = block.querySelector(HEADER_SELECTOR);
    if (!header) return;
    const group = header.querySelector('[role="group"]') || header;
    if (group.querySelector(`.${BUTTON_CLASS}`)) return;

    // 复制现有按钮的 class，跟随站点的按钮样式（含 hover 和暗色主题）
    const sample = Array.from(group.querySelectorAll('button'))
        .find(btn => /copy/i.test(btn.textContent)) || group.querySelector('button');
    const button = document.createElement('button');
    button.type = 'button';
    if (sample) button.className = sample.className;
    button.classList.add(BUTTON_CLASS);
    button.textContent = 'Imagefree';
    button.title = '在后台打开 Imagefree 并填入此代码块';
    const onClick = () => {
        const prompt = readCode(block);
        if (prompt) openInBackground(buildImagefreePromptUrl(prompt));
    };
    button.addEventListener('click', onClick);
    group.appendChild(button);

    cleanups.set(block, () => {
        button.removeEventListener('click', onClick);
        button.remove();
    });
}

// 一次打开整条回答里的所有代码块：每个代码块一个后台 imagefree 标签
function openAllCodeblocks(group) {
    const message = group.closest(MESSAGE_SELECTOR);
    if (!message) return;
    for (const block of message.querySelectorAll(CODEBLOCK_SELECTOR)) {
        const prompt = readCode(block);
        if (prompt) openInBackground(buildImagefreePromptUrl(prompt));
    }
}

function decorateActions(group) {
    if (!group || cleanups.has(group)) return;
    // 只处理回答消息；用户消息的操作栏没有可解析的代码块
    if (!group.closest(MESSAGE_SELECTOR)) return;
    if (group.querySelector(`.${OPEN_ALL_CLASS}`)) return;

    // 复用操作栏图标按钮的 class，跟随站点的尺寸、hover 和暗色主题
    const sample = group.querySelector('button');
    const button = document.createElement('button');
    button.type = 'button';
    if (sample) button.className = sample.className;
    button.classList.add(OPEN_ALL_CLASS);
    button.setAttribute('aria-label', '在 Imagefree 中打开本回答的所有代码');
    button.title = '在后台打开本回答每个代码块对应的 Imagefree';
    button.innerHTML = OPEN_ALL_ICON;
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
    tracker.track(CODEBLOCK_SELECTOR, decorate);
    // 代码块与头部可能分两次插入，头部出现时再尝试一次（decorate 自身幂等）
    tracker.track(HEADER_SELECTOR, header => decorate(header.closest(CODEBLOCK_SELECTOR)));
    tracker.track(ACTIONS_SELECTOR, decorateActions);

    return () => {
        for (const cleanup of cleanups.values()) cleanup();
        cleanups.clear();
    };
}
