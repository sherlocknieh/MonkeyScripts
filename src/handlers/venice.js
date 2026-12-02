import ElementTracker from '../core/ElementTracker.js';
import { buildImagefreePromptUrl } from '../core/imagefreePrompt.js';
import openInBackground from '../core/openInBackground.js';

// Venice 回复里的代码块自带 Copy code / 下载按钮的头部，这里在同一组按钮里加一个
// 「Imagefree」按钮：把整段代码当提示词，在后台标签打开 imagefree 生成器。
const CODEBLOCK_SELECTOR = 'div.codeblock';
const HEADER_SELECTOR = '.code-block-header';
const CODE_SELECTOR = 'pre code';
const BUTTON_CLASS = 'nsfw-imagefree-codeblock';
// 与选区入口一致，避免超长代码把 URL 撑到浏览器上限
const MAX_PROMPT_LENGTH = 5000;

// 代码块 -> 清理函数；tracker 可能重复回调，这里保证每个代码块只加一次按钮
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

export default function initVeniceHandler() {
    const { hostname } = window.location;
    if (hostname !== 'venice.ai' && !hostname.endsWith('.venice.ai')) return;

    const tracker = new ElementTracker();
    tracker.track(CODEBLOCK_SELECTOR, decorate);
    // 代码块与头部可能分两次插入，头部出现时再尝试一次（decorate 自身幂等）
    tracker.track(HEADER_SELECTOR, header => decorate(header.closest(CODEBLOCK_SELECTOR)));

    return () => {
        for (const cleanup of cleanups.values()) cleanup();
        cleanups.clear();
    };
}
