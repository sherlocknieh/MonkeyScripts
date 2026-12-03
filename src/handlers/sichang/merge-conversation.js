// 合并两个会话：在顶栏「克隆会话」左侧注入按钮，弹出云端会话列表，选一条作为目标，
// 再把当前会话的全部消息追加到目标会话末尾（顺序：目标 → 当前）。
// 官方 import 只能追加，因此目标会话是写入方，当前会话只读；成功后整页进入目标会话。
import {
    CLONE_BUTTON_SELECTOR,
    CONVERSATION_IMPORT_MAX_CHARS,
    MERGE_BUTTON_LABEL,
    MERGE_BUTTON_SELECTOR,
    OFFICIAL_CHAT_HEADER_SELECTOR,
    OFFICIAL_HEADER_HISTORY_SELECTOR,
    OFFICIAL_NEW_CHAT_SELECTOR,
} from './constants.js';
import { clearBusyIcons, setBusyIcon } from './busy-icon.js';
import { canMutate, onSettled } from './hydration.js';
import {
    conversationOwner,
    errorMessage,
    importMessages,
    listConversations,
    loadConversation,
    loadMessages,
    newId,
    readConversationId,
    request,
} from './conversation-api.js';
import {
    copyMessageText,
    validateCopyMessages,
} from './conversation-copy.js';

const MERGE_ICON = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
        stroke-linejoin="round" aria-hidden="true">
        <path d="M8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3"></path>
        <path d="M14 3h7v7"></path>
        <path d="M10 14 21 3"></path>
    </svg>
`;

const ITEM_SELECTOR = '[data-sichang-merge-id]';
const STYLE_ID = 'sichang-merge-dialog-style';
const CSS = `
.sichang-merge-dialog {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(0, 0, 0, .42);
    font: inherit;
}
.sichang-merge-dialog [hidden] { display: none !important; }
.sichang-merge-panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: min(460px, 100%);
    max-height: min(70vh, 640px);
    min-height: 0;
    padding: 14px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 16px;
    background: var(--card, #fff);
    color: var(--foreground, #111);
    box-shadow: 0 24px 64px rgba(0, 0, 0, .32);
}
.sichang-merge-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
}
.sichang-merge-head .sichang-merge-title { flex: 1; }
.sichang-merge-close {
    padding: 2px 6px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
}
.sichang-merge-close:hover { background: var(--muted, rgba(127, 127, 127, .15)); }
.sichang-merge-tip {
    margin: 8px 0 10px;
    color: var(--muted-foreground, #6b7280);
    font-size: 12px;
    line-height: 1.4;
}
.sichang-merge-search {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: 8px;
    padding: 8px 10px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 10px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 13px;
}
.sichang-merge-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
}
.sichang-merge-item {
    display: block;
    width: 100%;
    padding: 9px 10px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: inherit;
    text-align: left;
    font: inherit;
    cursor: pointer;
}
.sichang-merge-item:hover { background: var(--muted, rgba(127, 127, 127, .15)); }
.sichang-merge-item-title {
    display: block;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sichang-merge-item-meta {
    display: block;
    margin-top: 2px;
    color: var(--muted-foreground, #6b7280);
    font-size: 11px;
}
.sichang-merge-empty {
    padding: 18px 0;
    color: var(--muted-foreground, #6b7280);
    font-size: 12px;
    text-align: center;
}
.sichang-merge-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 12px;
}
.sichang-merge-actions button {
    padding: 8px 14px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 10px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
}
.sichang-merge-actions button[data-sichang-merge-confirm] {
    border-color: transparent;
    background: var(--primary, #111);
    color: var(--primary-foreground, #fff);
}
.sichang-merge-actions button:disabled { opacity: .5; cursor: not-allowed; }
.sichang-merge-error {
    margin: 4px 0 0;
    color: #c0392b;
    font-size: 12px;
    line-height: 1.45;
}
`;

function element(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function formatTime(value) {
    const time = Number(value);
    if (!Number.isFinite(time) || time <= 0) return '';
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) return '';
    const pad = number => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function conversationMetaLine(conversation) {
    const parts = [];
    if (conversation.isPinned) parts.push('置顶');
    parts.push(conversation.scope === 'character' ? '角色' : '普通');
    const time = formatTime(conversation.updatedAt || conversation.createdAt);
    if (time) parts.push(time);
    return parts.join(' · ');
}

function roleOf(message) {
    return message.role === 'system' ? 'system' : message.role === 'user' ? 'user' : 'assistant';
}

function sameRange(actual, expected, offset) {
    for (let index = 0; index < expected.length; index += 1) {
        const left = actual[offset + index];
        const right = expected[index];
        if (!left) return false;
        if (left.id !== right.id) return false;
        if (left.content !== right.content) return false;
        if (left.role !== right.role) return false;
    }
    return true;
}

function mergedMatches(actual, targetMessages, appended) {
    if (actual.length !== targetMessages.length + appended.length) return false;
    return sameRange(actual, targetMessages, 0)
        && sameRange(actual, appended, targetMessages.length);
}

function downloadBackup(meta, messages) {
    const blob = new Blob([JSON.stringify({ conversation: meta, messages }, null, 2)], {
        type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `sichang-merge-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 合并只在目标会话末尾追加，失败时用官方 DELETE 从第一条新消息截断即可回滚。
async function rollbackMerge(targetCid, targetMessages, baseSeq) {
    const after = await loadMessages(targetCid);
    const start = after.findIndex(message => Number(message.seq) >= baseSeq);
    if (start >= 0) {
        await request(
            `/api/conversations/${encodeURIComponent(targetCid)}/messages/${encodeURIComponent(after[start].id)}`,
            { method: 'DELETE' },
        );
    }
    const restored = await loadMessages(targetCid);
    if (restored.length !== targetMessages.length || !sameRange(restored, targetMessages, 0)) {
        throw new Error('回滚后目标会话与合并前不一致。');
    }
}

async function mergeIntoConversation(sourceCid, targetCid) {
    if (!sourceCid) throw new Error('当前没有可合并的会话。');
    if (!targetCid || targetCid === sourceCid) throw new Error('请选择另一条会话作为合并目标。');
    const owner = conversationOwner(targetCid);
    if (!owner) throw new Error('无法识别目标会话归属，暂不支持合并。');

    const [sourceMessages, targetMeta, targetMessages] = await Promise.all([
        loadMessages(sourceCid),
        loadConversation(targetCid),
        loadMessages(targetCid),
    ]);
    if (!sourceMessages.length) throw new Error('当前会话没有可合并的消息。');
    validateCopyMessages(sourceMessages);

    // seq 接在目标最后一条之后；createdAt 也整体后移，避免官方按时间排序时插到目标消息前面。
    const baseSeq = targetMessages.length
        ? Math.max(...targetMessages.map(message => Number(message.seq) || 0)) + 1
        : 0;
    const latestCreatedAt = Math.max(
        0,
        ...targetMessages.map(message => Number(message.createdAt) || 0),
        ...sourceMessages.map(message => Number(message.createdAt) || 0),
    );
    const baseCreatedAt = Math.max(Date.now(), latestCreatedAt + 1);
    const appended = sourceMessages.map((message, index) => ({
        id: `msg__${owner}__${newId()}`,
        seq: baseSeq + index,
        role: roleOf(message),
        ...(message.model ? { model: message.model } : {}),
        content: copyMessageText(message),
        createdAt: baseCreatedAt + index,
        state: 'complete',
    }));
    const tooLong = appended.find(message => message.content.length > CONVERSATION_IMPORT_MAX_CHARS);
    if (tooLong) {
        throw new Error(`追加消息超过 ${CONVERSATION_IMPORT_MAX_CHARS} 字，官方导入接口会截断。`);
    }

    try {
        await importMessages(targetCid, targetMeta, appended);
        const after = await loadMessages(targetCid);
        if (!mergedMatches(after, targetMessages, appended)) {
            throw new Error('写入后校验失败：目标会话消息与服务端不一致，可能受导入上限或并发影响。');
        }
        return { cid: targetCid };
    } catch (error) {
        try {
            await rollbackMerge(targetCid, targetMessages, baseSeq);
        } catch (rollbackError) {
            error.rollbackFailed = true;
            console.warn('[SichangTools] 合并回滚失败：', rollbackError);
            downloadBackup(targetMeta, targetMessages);
        }
        throw error;
    }
}

export function createConversationMerge() {
    const state = {
        busy: false,
        observer: null,
        timer: 0,
        dialog: null,
        panel: null,
        currentCid: '',
        conversations: [],
        target: null,
        search: '',
    };
    let button = null;

    function findHeader() {
        for (const element of document.querySelectorAll(OFFICIAL_CHAT_HEADER_SELECTOR)) {
            if (element.querySelector(OFFICIAL_HEADER_HISTORY_SELECTOR)
                && element.querySelector(OFFICIAL_NEW_CHAT_SELECTOR)) {
                return element;
            }
        }
        return null;
    }

    function setBusy(busy) {
        state.busy = busy;
        if (!button) return;
        button.disabled = busy;
        setBusyIcon(button, busy);
    }

    function ensureButton() {
        const header = findHeader();
        if (!header) return;
        if (button?.isConnected) {
            // 克隆按钮可能比合并按钮晚插入；始终保持在克隆按钮左侧。
            const clone = header.querySelector(CLONE_BUTTON_SELECTOR);
            const newChat = header.querySelector(OFFICIAL_NEW_CHAT_SELECTOR);
            const anchor = clone || newChat;
            if (anchor && button.nextElementSibling !== anchor) {
                anchor.parentElement.insertBefore(button, anchor);
            }
            setBusy(state.busy);
            return;
        }
        // 水合完成前不要往官方顶栏插节点，否则会触发 React 整页重渲染
        if (!canMutate(header)) return;
        const existing = header.querySelector(MERGE_BUTTON_SELECTOR);
        if (existing) {
            button = existing;
            setBusy(state.busy);
            return;
        }
        const newChat = header.querySelector(OFFICIAL_NEW_CHAT_SELECTOR);
        if (!newChat) return;
        const clone = header.querySelector(CLONE_BUTTON_SELECTOR);
        const anchor = clone || newChat;
        // 直接复制官方按钮的 class，站点换主题/尺寸时不用再维护一套 Tailwind。
        const next = newChat.cloneNode(false);
        next.setAttribute('data-sichang-merge', '');
        next.setAttribute('aria-label', MERGE_BUTTON_LABEL);
        next.title = `${MERGE_BUTTON_LABEL}（把当前会话追加到另一条会话）`;
        next.innerHTML = MERGE_ICON;
        anchor.parentElement.insertBefore(next, anchor);
        button = next;
        setBusy(state.busy);
    }

    function scheduleEnsure() {
        if (state.timer) return;
        state.timer = window.setTimeout(() => {
            state.timer = 0;
            ensureButton();
        }, 120);
    }

    // ---------- 选择目标会话的弹窗 ----------

    function ensureDialogStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
    }

    function closeDialog() {
        if (state.busy) return;
        state.dialog?.remove();
        state.dialog = null;
        state.panel = null;
        state.currentCid = '';
        state.conversations = [];
        state.target = null;
        state.search = '';
    }

    function buildHead(title, closable = true) {
        const head = element('div', 'sichang-merge-head');
        head.append(element('span', 'sichang-merge-title', title));
        if (closable) {
            const close = element('button', 'sichang-merge-close', '×');
            close.type = 'button';
            close.setAttribute('data-sichang-merge-close', '');
            close.setAttribute('aria-label', '关闭');
            head.append(close);
        }
        return head;
    }

    function actionButton(label, attribute) {
        const node = element('button', '', label);
        node.type = 'button';
        node.setAttribute(attribute, '');
        return node;
    }

    function renderLoading() {
        if (!state.panel) return;
        state.panel.replaceChildren(
            buildHead('合并到会话'),
            element('p', 'sichang-merge-tip', '正在读取会话列表…'),
        );
    }

    function applyFilter() {
        if (!state.panel) return;
        const keyword = state.search.trim().toLowerCase();
        let visible = 0;
        for (const item of state.panel.querySelectorAll(ITEM_SELECTOR)) {
            const match = !keyword || item.dataset.sichangMergeTitle.includes(keyword);
            item.hidden = !match;
            if (match) visible += 1;
        }
        const empty = state.panel.querySelector('.sichang-merge-empty');
        if (!empty) return;
        empty.hidden = visible > 0;
        if (!visible) {
            empty.textContent = state.conversations.length ? '没有匹配的会话' : '没有其他云端会话';
        }
    }

    function renderList() {
        if (!state.panel) return;
        const head = buildHead('合并到会话');
        const tip = element(
            'p',
            'sichang-merge-tip',
            '选择作为合并目标的会话。当前会话会追加到它后面，目标会话会被修改。',
        );
        const search = element('input', 'sichang-merge-search');
        search.type = 'search';
        search.placeholder = '搜索会话标题';
        search.value = state.search;
        search.setAttribute('aria-label', '搜索会话标题');
        search.addEventListener('input', () => {
            state.search = search.value;
            applyFilter();
        });

        const list = element('div', 'sichang-merge-list');
        for (const conversation of state.conversations) {
            const item = element('button', 'sichang-merge-item');
            item.type = 'button';
            item.setAttribute('data-sichang-merge-id', conversation.id);
            item.dataset.sichangMergeTitle = String(conversation.title || '新对话').toLowerCase();
            item.append(
                element('span', 'sichang-merge-item-title', conversation.title || '新对话'),
                element('span', 'sichang-merge-item-meta', conversationMetaLine(conversation)),
            );
            list.append(item);
        }
        const empty = element('div', 'sichang-merge-empty');
        state.panel.replaceChildren(head, tip, search, list, empty);
        applyFilter();
    }

    function renderConfirm(conversation) {
        if (!state.panel) return;
        const tip = element('p', 'sichang-merge-tip');
        tip.textContent = `将把当前会话的全部消息追加到《${conversation.title || '新对话'}》末尾。`
            + '目标会话会被修改；合并期间请勿关闭页面。';
        const actions = element('div', 'sichang-merge-actions');
        actions.append(
            actionButton('返回', 'data-sichang-merge-back'),
            actionButton('开始合并', 'data-sichang-merge-confirm'),
        );
        state.panel.replaceChildren(buildHead('确认合并'), tip, actions);
    }

    function renderMerging(conversation) {
        if (!state.panel) return;
        const tip = element('p', 'sichang-merge-tip');
        tip.textContent = `正在把当前会话追加到《${conversation.title || '新对话'}》…请勿关闭页面。`;
        state.panel.replaceChildren(buildHead('正在合并', false), tip);
    }

    function renderError(message) {
        if (!state.panel) return;
        const actions = element('div', 'sichang-merge-actions');
        actions.append(
            actionButton('返回列表', 'data-sichang-merge-back'),
            actionButton('关闭', 'data-sichang-merge-close'),
        );
        state.panel.replaceChildren(
            buildHead('合并失败'),
            element('p', 'sichang-merge-error', message),
            actions,
        );
    }

    function onDialogClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target === state.dialog) {
            closeDialog();
            return;
        }
        if (target.closest('[data-sichang-merge-close]')) {
            closeDialog();
            return;
        }
        if (target.closest('[data-sichang-merge-back]')) {
            renderList();
            return;
        }
        if (target.closest('[data-sichang-merge-confirm]')) {
            runMerge();
            return;
        }
        const item = target.closest(ITEM_SELECTOR);
        if (!item) return;
        const conversation = state.conversations.find(entry => entry.id === item.getAttribute('data-sichang-merge-id'));
        if (!conversation) return;
        state.target = conversation;
        renderConfirm(conversation);
    }

    function onDialogKeyDown(event) {
        if (event.key !== 'Escape' || !state.dialog) return;
        event.preventDefault();
        closeDialog();
    }

    async function openDialog() {
        if (state.busy) return;
        closeDialog();
        const currentCid = readConversationId();
        if (!currentCid) {
            console.warn('[SichangTools] 当前没有可合并的会话。');
            return;
        }
        ensureDialogStyle();
        const dialog = element('div', 'sichang-merge-dialog');
        dialog.setAttribute('data-sichang-merge-dialog', '');
        const panel = element('div', 'sichang-merge-panel');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        dialog.append(panel);
        dialog.addEventListener('click', onDialogClick);
        document.body.append(dialog);
        state.dialog = dialog;
        state.panel = panel;
        state.currentCid = currentCid;
        renderLoading();

        try {
            const conversations = await listConversations();
            if (state.dialog !== dialog) return;
            state.conversations = conversations.filter(conversation => conversation.id !== currentCid);
            renderList();
        } catch (error) {
            if (state.dialog !== dialog) return;
            renderError(`读取会话列表失败：${errorMessage(error)}`);
        }
    }

    async function runMerge() {
        if (state.busy || !state.target) return;
        const targetConversation = state.target;
        // 弹窗期间可能切过会话，以合并执行时的当前会话为准；目标等于当前时会拒绝。
        const sourceCid = readConversationId();
        if (!sourceCid) return;
        setBusy(true);
        renderMerging(targetConversation);
        try {
            const result = await mergeIntoConversation(sourceCid, targetConversation.id);
            // 与克隆一致：整页进入目标会话，由官方按服务端最新状态渲染。
            window.location.assign(`/chat/${encodeURIComponent(result.cid)}`);
        } catch (error) {
            console.warn('[SichangTools] 合并失败：', error);
            setBusy(false);
            const message = error?.rollbackFailed
                ? `${errorMessage(error)}；自动回滚失败，已下载备份，请手动检查目标会话。`
                : errorMessage(error);
            renderError(`合并失败：${message}`);
        }
    }

    function onDocumentClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const trigger = target.closest(MERGE_BUTTON_SELECTOR);
        if (!trigger) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        openDialog();
    }

    ensureButton();
    // 用文档级委托，官方重绘换掉按钮节点后点击仍然有效。
    document.addEventListener('click', onDocumentClick, { capture: true });
    document.addEventListener('keydown', onDialogKeyDown, true);
    // SPA 切会话/窗口尺寸变化时官方会重绘顶栏，按钮可能被 React 一并移除；只做去抖后的补插。
    state.observer = new MutationObserver(scheduleEnsure);
    state.observer.observe(document.body, { childList: true, subtree: true });
    // 水合完成时不一定有 DOM 变化，补一次插入检查
    const unsubscribeSettled = onSettled(scheduleEnsure);

    return {
        api: {},
        dispose: () => {
            document.removeEventListener('click', onDocumentClick, { capture: true });
            document.removeEventListener('keydown', onDialogKeyDown, true);
            state.observer?.disconnect();
            state.observer = null;
            unsubscribeSettled();
            if (state.timer) window.clearTimeout(state.timer);
            state.timer = 0;
            state.busy = false;
            closeDialog();
            button?.remove();
            button = null;
            document.getElementById(STYLE_ID)?.remove();
            clearBusyIcons();
        },
    };
}
