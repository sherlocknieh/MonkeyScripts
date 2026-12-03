// 每条回答操作行的「在 Imagefree 中打开这条回答」：把回答正文当提示词。
// 正文里有围栏代码块时逐个代码块各开一个后台标签，没有代码块则只开正文。
// 正文直接取 React fiber 上的 message.content（Markdown 源文本），不依赖气泡 DOM 结构。
import {
    IMAGEFREE_BUTTON_LABEL,
    IMAGEFREE_BUTTON_SELECTOR,
    OFFICIAL_COPY_SELECTOR,
    OFFICIAL_MESSAGE_GROUP_SELECTOR,
} from './constants.js';
import { canMutate, onSettled } from './hydration.js';
import { fiberMessage } from './official-page.js';
import { buildImagefreePromptUrl } from '../../core/imagefreePrompt.js';
import openInBackground from '../../core/openInBackground.js';

const IMAGEFREE_ICON = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
        stroke-linejoin="round" aria-hidden="true">
        <path d="M15 3h6v6"></path>
        <path d="M10 14L21 3"></path>
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
    </svg>
`;
const FENCED_CODE_RE = /```[^\n]*\n([\s\S]*?)```/g;
// 与 Venice 入口一致，避免超长正文把 URL 撑到浏览器上限
const MAX_PROMPT_LENGTH = 5000;

function promptsOf(content) {
    const text = String(content || '');
    const blocks = [...text.matchAll(FENCED_CODE_RE)]
        .map(match => match[1].trim())
        .filter(Boolean);
    const prompts = (blocks.length ? blocks : [text.trim()])
        .map(prompt => prompt.slice(0, MAX_PROMPT_LENGTH));
    return prompts.filter(Boolean);
}

// 消息对象的 fiber 挂在消息组上，从按钮向上找组再读 message
function messageOf(copy) {
    const group = copy.closest(OFFICIAL_MESSAGE_GROUP_SELECTOR) || copy.closest('.group');
    return fiberMessage(group);
}

function openImagefree(copy) {
    const message = messageOf(copy);
    if (!message) return;
    for (const prompt of promptsOf(message.content)) {
        openInBackground(buildImagefreePromptUrl(prompt));
    }
}

function isAssistant(copy) {
    const message = messageOf(copy);
    // 官方消息只有 user / assistant / system；用户消息不加按钮
    return Boolean(message) && message.role !== 'user';
}

export function createImagefree() {
    const state = {
        observer: null,
        timer: 0,
    };

    function ensureButtons() {
        for (const copy of document.querySelectorAll(OFFICIAL_COPY_SELECTOR)) {
            const span = copy.parentElement;
            const row = span?.parentElement;
            if (!span || !row || row.querySelector(IMAGEFREE_BUTTON_SELECTOR)) continue;
            if (!isAssistant(copy)) continue;
            // 水合完成前插节点会让 React 放弃当前子树，整页重渲染
            if (!canMutate(row)) continue;
            // 复制官方按钮外壳，尺寸、悬浮态与操作行一致
            const wrapper = span.cloneNode(true);
            const button = wrapper.querySelector('button');
            if (!button) continue;
            button.setAttribute('data-sichang-imagefree', '');
            button.setAttribute('aria-label', IMAGEFREE_BUTTON_LABEL);
            button.title = '在后台打开 Imagefree：有代码块时逐个打开，否则用回答正文';
            button.innerHTML = IMAGEFREE_ICON;
            // 追加到操作行末尾（「生成图片」之后）
            row.appendChild(wrapper);
        }
    }

    function scheduleEnsure() {
        if (state.timer) return;
        state.timer = window.setTimeout(() => {
            state.timer = 0;
            ensureButtons();
        }, 120);
    }

    // 消息列表频繁重绘：委托点击，避免按钮节点被换掉后丢事件
    function onClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const button = target.closest(IMAGEFREE_BUTTON_SELECTOR);
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        const copy = button.parentElement?.parentElement?.querySelector(OFFICIAL_COPY_SELECTOR);
        if (copy) openImagefree(copy);
    }

    ensureButtons();
    document.addEventListener('click', onClick, { capture: true });
    state.observer = new MutationObserver(scheduleEnsure);
    state.observer.observe(document.body, { childList: true, subtree: true });
    const unsubscribeSettled = onSettled(scheduleEnsure);

    return {
        api: {},
        dispose: () => {
            document.removeEventListener('click', onClick, { capture: true });
            state.observer?.disconnect();
            state.observer = null;
            unsubscribeSettled();
            if (state.timer) window.clearTimeout(state.timer);
            state.timer = 0;
            for (const button of document.querySelectorAll(IMAGEFREE_BUTTON_SELECTOR)) {
                button.parentElement?.remove();
            }
        },
    };
}
