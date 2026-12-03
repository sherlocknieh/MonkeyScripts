// 官方消息里的代码块没有折叠也没有复制入口，长代码会把整条回答撑得很长。
// 这里给每个代码块加一行操作：默认收成一行，点「展开代码」再完整显示，旁边是复制。
// 收起的可见高度按代码实际行高和内边距现算，不写死像素：站点改字号后仍只露一行。
import {
    CHAT_CODE_BLOCK_SELECTOR,
    CODE_ACTIONS_SELECTOR,
    CODE_COPY_SELECTOR,
    CODE_FOLD_TOGGLE_SELECTOR,
} from './constants.js';
import { copyWithFeedback } from './clipboard.js';
import { canMutate, onSettled } from './hydration.js';

const STYLE_ID = 'sichang-code-fold-style';
const FOLD_ATTR = 'data-sichang-code-fold';
const ID_ATTR = 'data-sichang-code-id';
const ACTIONS_ATTR = 'data-sichang-code-actions';
const ACTIONS_FOR_ATTR = 'data-sichang-code-for';
const COPY_ATTR = 'data-sichang-code-copy';
const TOGGLE_ATTR = 'data-sichang-code-toggle';
const COLLAPSED_CLASS = 'sichang-code-collapsed';
const ENSURE_MS = 150;
const PEEK_LINES = 1;
// scrollHeight 与一行高度相差太小时不值得出现折叠入口
const OVERFLOW_SLACK = 3;

const CSS = `
.chat-message-markdown .sichang-code-collapsed {
    max-height: var(--sichang-code-peek);
    overflow: hidden;
    cursor: pointer;
}
${CODE_ACTIONS_SELECTOR} {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    margin: 0.2rem 0 -0.55rem;
}
${CODE_ACTIONS_SELECTOR} button {
    display: flex;
    width: max-content;
    padding: 1px 10px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 999px;
    background: var(--muted, rgba(127, 127, 127, .08));
    color: var(--muted-foreground, #6b7280);
    font: inherit;
    font-size: 12px;
    line-height: 20px;
    cursor: pointer;
    user-select: none;
}
${CODE_ACTIONS_SELECTOR} button:hover {
    color: var(--foreground, #111);
    background: var(--border, rgba(127, 127, 127, .2));
}
${CODE_FOLD_TOGGLE_SELECTOR}[hidden] { display: none; }
`;

let nextCodeId = 0;

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

function codeId(pre) {
    let id = pre.getAttribute(ID_ATTR);
    if (!id) {
        nextCodeId += 1;
        id = String(nextCodeId);
        pre.setAttribute(ID_ATTR, id);
    }
    return id;
}

function actionsOf(pre) {
    const id = pre.getAttribute(ID_ATTR);
    if (!id) return null;
    return pre.parentElement?.querySelector(`${CODE_ACTIONS_SELECTOR}[${ACTIONS_FOR_ATTR}="${id}"]`) || null;
}

function codeText(pre) {
    return (pre.querySelector('code') || pre).textContent || '';
}

// 第一行文字实际离块顶多远。不同字体的行盒内空隙不一样，按 CSS 行高估算
// 会多露几个像素，所以用 Range 量文字首行；只取前 200 字，长代码也只量一次。
function firstLineTop(block) {
    const blockTop = block.getBoundingClientRect().top;
    const range = document.createRange();
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = (node.nodeValue || '').length;
        if (!length) continue;
        range.setStart(node, 0);
        range.setEnd(node, Math.min(length, 200));
        for (const rect of range.getClientRects()) {
            if (rect.height > 0) return rect.top - blockTop;
        }
    }
    return null;
}

// 下边框落在第二行字的顶边：按文字首行位置 + 一行行高算，再退 1px，
// 避免字体抗锯齿让第二行露出发丝一样的几像素。
function peekHeight(pre) {
    const code = pre.querySelector('code') || pre;
    const codeStyle = getComputedStyle(code);
    const fontSize = parseFloat(codeStyle.fontSize) || 14;
    const lineHeight = parseFloat(codeStyle.lineHeight) || fontSize * 1.5;
    const top = firstLineTop(pre);
    if (top !== null) {
        return Math.max(1, Math.floor(top + lineHeight * PEEK_LINES) - 1);
    }
    const leading = Math.max(0, lineHeight - fontSize) / 2;
    const preStyle = getComputedStyle(pre);
    const paddingTop = parseFloat(preStyle.paddingTop) || 0;
    const border = (parseFloat(preStyle.borderTopWidth) || 0)
        + (parseFloat(preStyle.borderBottomWidth) || 0);
    return Math.max(1, Math.floor(border + paddingTop + lineHeight * PEEK_LINES + leading) - 1);
}

function ensureActions(pre, id, canFold, collapsed) {
    let actions = actionsOf(pre);
    if (!actions) {
        if (!pre.parentElement || !canMutate(pre.parentElement)) return null;
        actions = document.createElement('div');
        actions.setAttribute(ACTIONS_ATTR, '');
        actions.setAttribute(ACTIONS_FOR_ATTR, id);
        actions.innerHTML = `
            <button type="button" ${COPY_ATTR}>复制</button>
            <button type="button" ${TOGGLE_ATTR}></button>
        `;
        // 操作行放在代码块上方，读长回答时不用先滚到块尾
        pre.insertAdjacentElement('beforebegin', actions);
    }
    const fold = actions.querySelector(CODE_FOLD_TOGGLE_SELECTOR);
    if (!fold) return actions;
    fold.hidden = !canFold;
    if (canFold) {
        const label = collapsed ? '展开代码' : '收起代码';
        if (fold.textContent !== label) fold.textContent = label;
        fold.setAttribute('aria-expanded', String(!collapsed));
    }
    return actions;
}

function syncBlock(pre) {
    if (!canMutate(pre)) return;
    const id = codeId(pre);
    const peek = peekHeight(pre);
    const peekValue = `${peek}px`;
    if (pre.style.getPropertyValue('--sichang-code-peek') !== peekValue) {
        pre.style.setProperty('--sichang-code-peek', peekValue);
    }

    // scrollHeight 量的是收起后仍被隐藏的完整内容；不超过一行就不需要折叠入口
    const canFold = pre.scrollHeight > peek + OVERFLOW_SLACK;
    if (!canFold) pre.removeAttribute(FOLD_ATTR);
    else if (!pre.hasAttribute(FOLD_ATTR)) pre.setAttribute(FOLD_ATTR, 'collapsed');
    const collapsed = canFold && pre.getAttribute(FOLD_ATTR) !== 'expanded';
    pre.classList.toggle(COLLAPSED_CLASS, collapsed);
    ensureActions(pre, id, canFold, collapsed);
}

function toggle(pre) {
    if (!pre) return;
    const collapsed = pre.getAttribute(FOLD_ATTR) !== 'expanded';
    pre.setAttribute(FOLD_ATTR, collapsed ? 'expanded' : 'collapsed');
    pre.classList.toggle(COLLAPSED_CLASS, !collapsed);
    const actions = actionsOf(pre);
    const fold = actions?.querySelector(CODE_FOLD_TOGGLE_SELECTOR);
    if (fold) {
        fold.textContent = collapsed ? '收起代码' : '展开代码';
        fold.setAttribute('aria-expanded', String(collapsed));
    }
}

function preOf(element) {
    const id = element.closest(CODE_ACTIONS_SELECTOR)?.getAttribute(ACTIONS_FOR_ATTR);
    return id ? document.querySelector(`[${ID_ATTR}="${id}"]`) : null;
}

export function createCodeFold() {
    let timer = 0;

    function ensure() {
        ensureStyle();
        for (const pre of document.querySelectorAll(CHAT_CODE_BLOCK_SELECTOR)) {
            try {
                syncBlock(pre);
            } catch (error) {
                console.warn('[SichangTools] 折叠代码块失败', error);
            }
        }
    }

    function schedule() {
        if (timer) return;
        timer = window.setTimeout(() => {
            timer = 0;
            ensure();
        }, ENSURE_MS);
    }

    // 消息流式输出会持续重绘：统一延迟检查一遍，操作行被 React 清掉后会补回
    function onClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const copy = target.closest(CODE_COPY_SELECTOR);
        if (copy) {
            event.preventDefault();
            event.stopPropagation();
            const pre = preOf(copy);
            if (pre) copyWithFeedback(copy, codeText(pre));
            return;
        }
        const fold = target.closest(CODE_FOLD_TOGGLE_SELECTOR);
        if (fold) {
            event.preventDefault();
            event.stopPropagation();
            toggle(preOf(fold));
            return;
        }
        // 折叠状态下点内容区直接展开；正在拖选文字时不抢点击，避免复制代码时误触
        const block = target.closest(CHAT_CODE_BLOCK_SELECTOR);
        if (!block || !block.classList.contains(COLLAPSED_CLASS)) return;
        if (!window.getSelection()?.isCollapsed) return;
        toggle(block);
    }

    ensure();
    document.addEventListener('click', onClick, { capture: true });
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const unsubscribeSettled = onSettled(schedule);

    return {
        api: {},
        dispose: () => {
            document.removeEventListener('click', onClick, { capture: true });
            observer.disconnect();
            unsubscribeSettled();
            if (timer) window.clearTimeout(timer);
            timer = 0;
            document.getElementById(STYLE_ID)?.remove();
            for (const pre of document.querySelectorAll(`[${ID_ATTR}]`)) {
                pre.classList.remove(COLLAPSED_CLASS);
                pre.removeAttribute(FOLD_ATTR);
                pre.removeAttribute(ID_ATTR);
                pre.style.removeProperty('--sichang-code-peek');
            }
            for (const actions of document.querySelectorAll(CODE_ACTIONS_SELECTOR)) actions.remove();
        },
    };
}
