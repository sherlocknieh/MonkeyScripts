// 官方只把图片建议藏进消息 meta，界面最多显示一个相机入口；分支回复的模型
// 也只在 meta.variants 里。这里把它们补到消息上：
// - 助手消息末尾列出全部图片建议（场景/自拍/改图、自动、已生成、来自哪个分支）；
// - 有多个分支时，在 1/2 翻页旁显示当前分支模型，悬停列出全部分支。
// 消息 DOM 与官方消息顺序一致，但数据按 fiber 里的 message.id 去 context 里查，
// 不依赖顺序猜位置。
import { IMAGE_PROMPT_ATTR, OFFICIAL_COPY_SELECTOR, OFFICIAL_MESSAGE_GROUP_SELECTOR } from './constants.js';
import { copyWithFeedback } from './clipboard.js';
import { canMutate, onSettled } from './hydration.js';
import { fiberMessage, officialContext } from './official-page.js';

const STYLE_ID = 'sichang-message-insights-style';
const BLOCK_ATTR = 'data-sichang-image-suggestions';
const CHIP_ATTR = 'data-sichang-variant-model';
const ENSURE_MS = 150;
const KIND_LABELS = { scene: '场景', selfie: '自拍', edit: '改图' };

const CSS = `
.sichang-image-suggestions {
    margin-top: 6px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 12px;
    background: var(--muted, rgba(127, 127, 127, .08));
    color: var(--muted-foreground, #6b7280);
    font-size: 12px;
    line-height: 1.5;
    text-align: left;
}
.sis-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    cursor: pointer;
    user-select: none;
}
.sis-title {
    font-weight: 600;
    color: var(--foreground, #111);
}
.sis-count {
    min-width: 16px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--border, rgba(127, 127, 127, .28));
    font-size: 11px;
    line-height: 18px;
    text-align: center;
}
.sis-spacer { flex: 1; }
.sis-toggle { font-size: 11px; }
.sis-list {
    display: none;
    padding: 0 10px 6px;
}
.sichang-image-suggestions[data-open="1"] .sis-list { display: block; }
.sis-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 8px;
    padding: 6px 0;
    border-top: 1px solid var(--border, rgba(127, 127, 127, .2));
}
.sis-tags {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
}
.sis-tag {
    padding: 0 6px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 999px;
    font-size: 11px;
    line-height: 18px;
}
.sis-tag.sis-auto { color: #b45309; }
.sis-tag.sis-used { color: #16a34a; }
.sis-copy {
    padding: 1px 5px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.sis-copy:hover { background: var(--border, rgba(127, 127, 127, .2)); }
.sis-prompt {
    grid-column: 1 / -1;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    user-select: text;
    cursor: pointer;
}
.sis-row.open .sis-prompt {
    display: block;
    overflow: visible;
}
.sichang-variant-model {
    display: inline-flex;
    align-items: center;
    height: 20px;
    max-width: 190px;
    margin-left: 2px;
    padding: 0 6px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 999px;
    color: var(--muted-foreground, #6b7280);
    font-size: 11px;
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
`;

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

function fullMessageOf(group) {
    const display = fiberMessage(group);
    if (!display?.id) return null;
    const context = officialContext(group);
    const messages = context?.activeConversation?.messages;
    const full = Array.isArray(messages) ? messages.find(message => message.id === display.id) : null;
    return { message: full || display, conversation: context?.activeConversation || null };
}

function variantInfo(message, conversation) {
    const meta = message?.meta;
    const variants = Array.isArray(meta?.variants) ? meta.variants : [];
    const active = Number.isInteger(meta?.activeVariant)
        ? meta.activeVariant
        : Number.isInteger(message?.activeVariant) ? message.activeVariant : 0;
    const fallback = String(conversation?.model || message?.model || '').trim();
    const models = variants.map(variant => String(variant?.model || fallback || '').trim());
    return { variants, active, models, fallback };
}

// 建议分散在活动分支和每个 meta.variants 里；按 kind+auto+prompt 去重
function collectSuggestions(message, active) {
    const out = [];
    const seen = new Set();
    const add = (list, variant) => {
        if (!Array.isArray(list)) return;
        for (const item of list) {
            const prompt = String(item?.prompt || '').trim();
            if (!prompt) continue;
            const kind = String(item?.kind || 'scene');
            const auto = Boolean(item?.auto);
            const key = `${kind}|${auto ? 1 : 0}|${prompt}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ prompt, kind, auto, variant });
        }
    };
    if (Array.isArray(message?.meta?.variants)) {
        message.meta.variants.forEach((variant, index) => add(variant?.imageSuggestions, index));
    }
    add(message?.imageSuggestions, active);
    add(message?.meta?.imageSuggestions, active);
    return out;
}

function usedPrompts(message, group) {
    const used = new Set();
    const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
    for (const item of attachments) {
        if (item?.prompt) used.add(String(item.prompt).trim());
    }
    for (const image of group.querySelectorAll('img[src*="/api/image/logs/"]')) {
        const alt = String(image.getAttribute('alt') || '').trim();
        if (alt) used.add(alt);
    }
    return used;
}

// 图片说明行按提示词原文和图片建议对应；同提示词的建议直接并入说明行，不再重复列出
function captionPrompts(column) {
    const map = new Map();
    for (const caption of column.querySelectorAll(`[${IMAGE_PROMPT_ATTR}]`)) {
        if (!caption.isConnected) continue;
        const prompt = String(caption.querySelector('.sichang-image-prompt-text')?.textContent || '').trim();
        if (!prompt || map.has(prompt)) continue;
        map.set(prompt, caption);
    }
    return map;
}

function buildBlock(message, group, suggestions, variantCount) {
    const used = usedPrompts(message, group);
    const expanded = suggestions.length === 1;
    const block = document.createElement('div');
    block.className = 'sichang-image-suggestions';
    block.setAttribute(BLOCK_ATTR, message.id);
    block.dataset.open = expanded ? '1' : '0';
    block.innerHTML = `
        <div class="sis-head" role="button" tabindex="0" aria-expanded="${expanded}">
            <span class="sis-title">图片建议</span>
            <span class="sis-count"></span>
            <span class="sis-spacer"></span>
            <span class="sis-toggle">${expanded ? '收起' : '展开'}</span>
        </div>
        <div class="sis-list"></div>
    `;
    block.querySelector('.sis-count').textContent = String(suggestions.length);
    const list = block.querySelector('.sis-list');
    for (const suggestion of suggestions) {
        const row = document.createElement('div');
        row.className = 'sis-row';
        const tags = document.createElement('div');
        tags.className = 'sis-tags';
        const addTag = (text, extra = '') => {
            const tag = document.createElement('span');
            tag.className = `sis-tag ${extra}`.trim();
            tag.textContent = text;
            tags.appendChild(tag);
        };
        addTag(KIND_LABELS[suggestion.kind] || suggestion.kind);
        if (suggestion.auto) addTag('自动', 'sis-auto');
        if (used.has(suggestion.prompt)) addTag('已生成', 'sis-used');
        if (variantCount > 1 && Number.isInteger(suggestion.variant)) {
            addTag(`分支 ${suggestion.variant + 1}`);
        }
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'sis-copy';
        copy.textContent = '复制';
        copy.addEventListener('click', event => {
            event.stopPropagation();
            copyWithFeedback(copy, suggestion.prompt);
        });
        const text = document.createElement('div');
        text.className = 'sis-prompt';
        text.textContent = suggestion.prompt;
        text.title = suggestion.prompt;
        text.addEventListener('click', event => {
            event.stopPropagation();
            row.classList.toggle('open');
        });
        row.append(tags, copy, text);
        list.appendChild(row);
    }
    const head = block.querySelector('.sis-head');
    const toggle = () => {
        const open = block.dataset.open !== '1';
        block.dataset.open = open ? '1' : '0';
        head.setAttribute('aria-expanded', String(open));
        block.querySelector('.sis-toggle').textContent = open ? '收起' : '展开';
    };
    head.addEventListener('click', event => {
        event.stopPropagation();
        toggle();
    });
    head.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        toggle();
    });
    return block;
}

function findPager(row) {
    for (const element of row.querySelectorAll('span, div')) {
        if (element.children.length) continue;
        if (/^\d+\/\d+$/.test((element.textContent || '').trim())) return element;
    }
    return null;
}

function syncVariantChip(group, message, conversation, variants, active, models) {
    if (variants.length < 2) return;
    const copy = group.querySelector(OFFICIAL_COPY_SELECTOR);
    const row = copy?.parentElement?.parentElement;
    if (!row) return;
    const pager = findPager(row);
    if (!pager) return;
    let chip = row.querySelector(`[${CHIP_ATTR}]`);
    // 插在「上一个 / 1/2 / 下一个」整组之后，别把翻页按钮拆开
    const anchor = pager.parentElement && pager.parentElement !== row ? pager.parentElement : pager;
    if (!chip) {
        if (!canMutate(row)) return;
        chip = document.createElement('span');
        chip.className = 'sichang-variant-model';
        chip.setAttribute(CHIP_ATTR, '');
        anchor.insertAdjacentElement('afterend', chip);
    } else if (chip.previousElementSibling !== anchor) {
        anchor.insertAdjacentElement('afterend', chip);
    }
    const activeModel = models[active] || models.find(Boolean) || message.model || '默认模型';
    chip.textContent = `模型 ${activeModel}`;
    chip.title = models.map((model, index) => `分支 ${index + 1}：${model || '默认模型'}`).join('\n');
}

function syncMessage(group) {
    const found = fullMessageOf(group);
    if (!found?.message || found.message.role !== 'assistant') return;
    const { message, conversation } = found;
    const column = [...group.children].find(child => child.matches('div.flex.min-w-0.flex-col'));
    if (!column) return;
    const { variants, active, models } = variantInfo(message, conversation);
    syncVariantChip(group, message, conversation, variants, active, models);

    const suggestions = collectSuggestions(message, active);
    const captions = captionPrompts(column);
    const merged = suggestions.filter(item => captions.has(item.prompt));
    const pending = suggestions.filter(item => !captions.has(item.prompt));

    const existing = [...column.children].find(child => child.hasAttribute(BLOCK_ATTR));
    if (!pending.length) {
        existing?.remove();
        return;
    }
    const signature = JSON.stringify({
        id: message.id,
        suggestions: suggestions.map(item => [item.prompt, item.kind, item.auto, item.variant]),
        merged: [...new Set(merged.map(item => item.prompt))].sort(),
        used: [...usedPrompts(message, group)].sort(),
    });
    if (existing?.dataset.sig === signature) return;
    if (!canMutate(column)) return;
    const block = buildBlock(message, group, pending, variants.length);
    block.dataset.sig = signature;
    if (existing) existing.replaceWith(block);
    else column.appendChild(block);
}

export function createMessageInsights() {
    let timer = 0;

    function ensure() {
        ensureStyle();
        for (const group of document.querySelectorAll(OFFICIAL_MESSAGE_GROUP_SELECTOR)) {
            try {
                syncMessage(group);
            } catch (error) {
                console.warn('[SichangTools] 读取消息隐藏信息失败', error);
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

    ensure();
    // 消息区随回复、切换分支和会话切换重绘；合并成一次延迟检查，不轮询
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const unsubscribeSettled = onSettled(schedule);

    return {
        api: {},
        dispose: () => {
            observer.disconnect();
            unsubscribeSettled();
            if (timer) window.clearTimeout(timer);
            timer = 0;
            document.getElementById(STYLE_ID)?.remove();
            for (const node of document.querySelectorAll(`[${BLOCK_ATTR}], [${CHIP_ATTR}]`)) node.remove();
        },
    };
}
