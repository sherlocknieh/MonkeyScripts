// 给「在下方插入其它消息」用的消息选择弹窗：先选会话（当前会话排在最前），再选一条消息。
// 只负责选择，不改会话；真正的截断 + import 仍由 add-bubble.js 处理。
import {
    errorMessage,
    listConversations,
    loadConversation,
    loadMessages,
    readConversationId,
} from './conversation-api.js';

const STYLE_ID = 'sichang-message-picker-style';
const CONVERSATION_SELECTOR = '[data-sichang-picker-cid]';
const MESSAGE_SELECTOR = '[data-sichang-picker-message]';
const CSS = `
.sichang-picker-dialog {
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
.sichang-picker-panel {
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
.sichang-picker-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
}
.sichang-picker-head .sichang-picker-title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sichang-picker-back,
.sichang-picker-close {
    padding: 2px 6px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: 1;
    cursor: pointer;
}
.sichang-picker-back { font-size: 16px; }
.sichang-picker-close { font-size: 20px; }
.sichang-picker-back:hover,
.sichang-picker-close:hover { background: var(--muted, rgba(127, 127, 127, .15)); }
.sichang-picker-tip {
    margin: 8px 0 10px;
    color: var(--muted-foreground, #6b7280);
    font-size: 12px;
    line-height: 1.4;
}
.sichang-picker-search {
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
.sichang-picker-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
}
.sichang-picker-item,
.sichang-picker-message {
    display: flex;
    gap: 8px;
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
.sichang-picker-item { display: block; }
.sichang-picker-item:hover,
.sichang-picker-message:hover { background: var(--muted, rgba(127, 127, 127, .15)); }
.sichang-picker-item-title {
    display: block;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sichang-picker-item-meta,
.sichang-picker-message-meta {
    display: block;
    margin-top: 2px;
    color: var(--muted-foreground, #6b7280);
    font-size: 11px;
}
.sichang-picker-role {
    flex: none;
    align-self: flex-start;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--muted, rgba(127, 127, 127, .15));
    color: var(--muted-foreground, #6b7280);
    font-size: 11px;
    line-height: 1.5;
}
.sichang-picker-message-body { min-width: 0; flex: 1; }
.sichang-picker-message-text {
    display: -webkit-box;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}
.sichang-picker-empty,
.sichang-picker-error {
    padding: 18px 0;
    font-size: 12px;
    line-height: 1.5;
    text-align: center;
}
.sichang-picker-empty { color: var(--muted-foreground, #6b7280); }
.sichang-picker-error { color: #c0392b; }
.sichang-picker-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 12px;
}
.sichang-picker-actions button {
    padding: 8px 14px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 10px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
}
.sichang-picker-actions button:hover { background: var(--muted, rgba(127, 127, 127, .15)); }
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

function metaLine(conversation, currentCid) {
    const parts = [];
    if (conversation.id === currentCid) parts.push('当前会话');
    parts.push(conversation.scope === 'character' ? '角色' : '普通');
    const time = formatTime(conversation.updatedAt || conversation.createdAt);
    if (time) parts.push(time);
    return parts.join(' · ');
}

function roleLabel(role) {
    if (role === 'user') return '提问';
    if (role === 'system') return '系统';
    return '回答';
}

// 列表只做预览：去掉零宽占位、压平空白，避免长消息把弹窗撑爆。
function preview(content) {
    const text = String(content ?? '')
        .replace(/\u200B/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!text) return '（空消息）';
    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return false;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
    return true;
}

// 返回选中的 { conversation, message }；关闭弹窗返回 null。
export function pickMessage() {
    const createdStyle = ensureStyle();
    const currentCid = readConversationId();
    return new Promise(resolve => {
        let settled = false;
        let requestToken = 0;
        let panel = null;
        let conversations = [];
        let currentConversation = null;
        let messages = [];
        let search = '';

        const dialog = element('div', 'sichang-picker-dialog');
        dialog.setAttribute('data-sichang-picker-dialog', '');
        panel = element('div', 'sichang-picker-panel');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        dialog.append(panel);

        function finish(value) {
            if (settled) return;
            settled = true;
            requestToken += 1;
            window.removeEventListener('keydown', onKeyDown, true);
            dialog.remove();
            if (createdStyle) document.getElementById(STYLE_ID)?.remove();
            resolve(value);
        }

        function buildHead(title, back) {
            const head = element('div', 'sichang-picker-head');
            if (back) {
                const backButton = element('button', 'sichang-picker-back', '←');
                backButton.type = 'button';
                backButton.setAttribute('data-sichang-picker-back', '');
                backButton.setAttribute('aria-label', '返回会话列表');
                head.append(backButton);
            }
            head.append(element('span', 'sichang-picker-title', title));
            const close = element('button', 'sichang-picker-close', '×');
            close.type = 'button';
            close.setAttribute('data-sichang-picker-close', '');
            close.setAttribute('aria-label', '关闭');
            head.append(close);
            return head;
        }

        function renderLoading(text) {
            panel.replaceChildren(
                buildHead('在下方插入其它消息', false),
                element('p', 'sichang-picker-tip', text),
            );
        }

        function renderError(title, message, options = {}) {
            const actions = element('div', 'sichang-picker-actions');
            if (options.retry) {
                const retry = element('button', '', '重试');
                retry.type = 'button';
                retry.setAttribute('data-sichang-picker-retry', '');
                actions.append(retry);
            }
            if (options.back) {
                const back = element('button', '', '返回会话列表');
                back.type = 'button';
                back.setAttribute('data-sichang-picker-back', '');
                actions.append(back);
            }
            const close = element('button', '', '关闭');
            close.type = 'button';
            close.setAttribute('data-sichang-picker-close', '');
            actions.append(close);
            panel.replaceChildren(
                buildHead(title, false),
                element('p', 'sichang-picker-error', message),
                actions,
            );
        }

        function applyFilter() {
            const keyword = search.trim().toLowerCase();
            let visible = 0;
            for (const item of panel.querySelectorAll(CONVERSATION_SELECTOR)) {
                const match = !keyword || item.dataset.sichangPickerTitle.includes(keyword);
                item.hidden = !match;
                if (match) visible += 1;
            }
            const empty = panel.querySelector('.sichang-picker-empty');
            if (!empty) return;
            empty.hidden = visible > 0;
            if (!visible) {
                empty.textContent = conversations.length ? '没有匹配的会话' : '没有可选的会话';
            }
        }

        function renderConversations() {
            requestToken += 1;
            const head = buildHead('在下方插入其它消息', false);
            const tip = element(
                'p',
                'sichang-picker-tip',
                '选择一条消息插入到目标消息下方。可以选当前会话，也可以选其它会话。',
            );
            const input = element('input', 'sichang-picker-search');
            input.type = 'search';
            input.placeholder = '搜索会话标题';
            input.value = search;
            input.setAttribute('aria-label', '搜索会话标题');
            input.addEventListener('input', () => {
                search = input.value;
                applyFilter();
            });

            const list = element('div', 'sichang-picker-list');
            for (const conversation of conversations) {
                const item = element('button', 'sichang-picker-item');
                item.type = 'button';
                item.setAttribute('data-sichang-picker-cid', conversation.id);
                item.dataset.sichangPickerTitle = String(conversation.title || '新对话').toLowerCase();
                item.append(
                    element('span', 'sichang-picker-item-title', conversation.title || '新对话'),
                    element('span', 'sichang-picker-item-meta', metaLine(conversation, currentCid)),
                );
                list.append(item);
            }
            const empty = element('div', 'sichang-picker-empty');
            panel.replaceChildren(head, tip, input, list, empty);
            applyFilter();
        }

        function renderMessages(conversation) {
            currentConversation = conversation;
            const head = buildHead(conversation.title || '新对话', true);
            const tip = element(
                'p',
                'sichang-picker-tip',
                '点击一条消息，把它插入到目标消息下方；只插入正文，分支、思考等内容不会带过去。',
            );
            const list = element('div', 'sichang-picker-list');
            if (!messages.length) {
                list.append(element('div', 'sichang-picker-empty', '这条会话还没有消息'));
            }
            messages.forEach((message, index) => {
                const item = element('button', 'sichang-picker-message');
                item.type = 'button';
                item.setAttribute('data-sichang-picker-message', String(index));
                const body = element('span', 'sichang-picker-message-body');
                body.append(
                    element('span', 'sichang-picker-message-text', preview(message.content)),
                    element(
                        'span',
                        'sichang-picker-message-meta',
                        `#${(Number(message.seq) || index) + 1}`,
                    ),
                );
                item.append(element('span', 'sichang-picker-role', roleLabel(message.role)), body);
                list.append(item);
            });
            panel.replaceChildren(head, tip, list);
        }

        async function loadList() {
            renderLoading('正在读取会话列表…');
            const token = ++requestToken;
            try {
                const [all, current] = await Promise.all([
                    listConversations(),
                    currentCid ? loadConversation(currentCid).catch(() => null) : null,
                ]);
                if (settled || token !== requestToken) return;
                const byId = new Map();
                if (current) {
                    byId.set(current.id || currentCid, { ...current, id: current.id || currentCid });
                }
                for (const conversation of all) byId.set(conversation.id, conversation);
                conversations = Array.from(byId.values()).sort((left, right) => {
                    const leftCurrent = left.id === currentCid ? 1 : 0;
                    const rightCurrent = right.id === currentCid ? 1 : 0;
                    if (leftCurrent !== rightCurrent) return rightCurrent - leftCurrent;
                    return (Number(right.updatedAt) || 0) - (Number(left.updatedAt) || 0);
                });
                renderConversations();
            } catch (error) {
                if (settled || token !== requestToken) return;
                renderError(
                    '读取会话列表失败',
                    `读取会话列表失败：${errorMessage(error)}`,
                    { retry: true },
                );
            }
        }

        async function openConversation(conversationId) {
            const conversation = conversations.find(item => item.id === conversationId);
            if (!conversation) return;
            renderLoading(`正在读取《${conversation.title || '新对话'}》的消息…`);
            const token = ++requestToken;
            try {
                const loaded = await loadMessages(conversation.id);
                if (settled || token !== requestToken) return;
                messages = loaded;
                renderMessages(conversation);
            } catch (error) {
                if (settled || token !== requestToken) return;
                renderError(
                    '读取消息失败',
                    `读取消息失败：${errorMessage(error)}`,
                    { back: true },
                );
            }
        }

        dialog.addEventListener('click', event => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (target === dialog) {
                finish(null);
                return;
            }
            if (target.closest('[data-sichang-picker-close]')) {
                finish(null);
                return;
            }
            if (target.closest('[data-sichang-picker-retry]')) {
                loadList();
                return;
            }
            if (target.closest('[data-sichang-picker-back]')) {
                renderConversations();
                return;
            }
            const conversationItem = target.closest(CONVERSATION_SELECTOR);
            if (conversationItem) {
                openConversation(conversationItem.getAttribute('data-sichang-picker-cid'));
                return;
            }
            const messageItem = target.closest(MESSAGE_SELECTOR);
            if (!messageItem) return;
            const index = Number(messageItem.getAttribute('data-sichang-picker-message'));
            const message = messages[index];
            if (!message) return;
            finish({ message, conversation: currentConversation });
        });

        function onKeyDown(event) {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            finish(null);
        }

        document.body.append(dialog);
        window.addEventListener('keydown', onKeyDown, true);
        loadList();
    });
}
