// 官方「生成图片」不展示实际提示词：真正发给图片模型的 prompt 只在
// POST /api/chat/image 的请求体里，生成后也只藏进图片的 alt 属性。
// 这里做两件事：
// - 已生成的图片上方补一条可展开/复制的「图片提示词」，历史消息和刷新后同样可见；
//   同一容器里多张图共用一段提示词时只保留一行；
// - 按 logId 缓存模型名（没有查询接口），让说明行也能显示是哪个模型生成的。
import { copyWithFeedback } from './clipboard.js';
import { CHAT_IMAGE_PATH, GENERATED_IMAGE_SELECTOR, IMAGE_MODEL_STORE_KEY, IMAGE_MODEL_STORE_LIMIT, IMAGE_PROMPT_ATTR } from './constants.js';
import { canMutate, onSettled } from './hydration.js';
import { pageWindow } from '../../core/pageWindow.js';

const STYLE_ID = 'sichang-image-prompt-style';
// 与 message-insights 共用：图片建议里同提示词的条目按这个标记并入说明行
const CAPTION_ATTR = IMAGE_PROMPT_ATTR;
const ENSURE_MS = 120;

const CSS = `
.sichang-image-prompt {
    box-sizing: border-box;
    font-size: 12px;
    line-height: 1.55;
    letter-spacing: normal;
    text-align: left;
}
.sichang-image-prompt {
    flex: 0 0 100%;
    width: 100%;
    margin-top: 2px;
    padding: 7px 10px 8px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 12px;
    background: var(--muted, rgba(127, 127, 127, .08));
    color: var(--muted-foreground, #6b7280);
}
.sichang-image-prompt-head {
    display: flex;
    align-items: center;
    gap: 8px;
}
.sichang-image-prompt-label {
    font-weight: 600;
    color: var(--foreground, #111);
}
.sichang-image-prompt-spacer {
    flex: 1;
}
.sichang-image-prompt-model {
    padding: 0 6px;
    border: 1px solid var(--border, rgba(127, 127, 127, .28));
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    line-height: 18px;
    color: var(--muted-foreground, #6b7280);
}
.sichang-image-prompt-model[hidden] {
    display: none;
}
.sichang-image-prompt-head button {
    padding: 1px 5px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: 1.4;
    cursor: pointer;
}
.sichang-image-prompt-head button:hover {
    background: var(--border, rgba(127, 127, 127, .2));
}
.sichang-image-prompt-text {
    margin-top: 3px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
}
.sichang-image-prompt.collapsed .sichang-image-prompt-text {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}
`;

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

// 生成图地址形如 /api/image/logs/<logId>/media；logId 也用来给说明去重
function logIdOf(image) {
    const match = /\/api\/image\/logs\/([^/?#]+)/.exec(image.getAttribute('src') || '');
    return match ? decodeURIComponent(match[1]) : '';
}

function promptOf(image) {
    return String(image.getAttribute('alt') || '').trim();
}

function buildCaption(prompt, logId, model) {
    const caption = document.createElement('div');
    caption.className = 'sichang-image-prompt collapsed';
    caption.setAttribute(CAPTION_ATTR, '');
    caption.dataset.logId = logId;
    caption.innerHTML = `
        <div class="sichang-image-prompt-head">
            <span class="sichang-image-prompt-label">图片提示词</span>
            <span class="sichang-image-prompt-model" hidden></span>
            <span class="sichang-image-prompt-spacer"></span>
            <button type="button" class="sichang-image-prompt-toggle">展开</button>
            <button type="button" class="sichang-image-prompt-copy">复制</button>
        </div>
        <div class="sichang-image-prompt-text"></div>
    `;
    caption.querySelector('.sichang-image-prompt-text').textContent = prompt;
    const badge = caption.querySelector('.sichang-image-prompt-model');
    if (model) {
        badge.textContent = model;
        badge.title = `图片模型：${model}`;
        badge.hidden = false;
    }
    const toggle = caption.querySelector('.sichang-image-prompt-toggle');
    const copy = caption.querySelector('.sichang-image-prompt-copy');
    // 说明行在官方消息气泡里，点击不要触发整条消息的选中/复制行为
    toggle.addEventListener('click', event => {
        event.stopPropagation();
        const folded = caption.classList.toggle('collapsed');
        toggle.textContent = folded ? '展开' : '收起';
    });
    copy.addEventListener('click', async event => {
        event.stopPropagation();
        await copyWithFeedback(copy, prompt);
    });
    return caption;
}

function promptOfCaption(caption) {
    return String(caption.querySelector('.sichang-image-prompt-text')?.textContent || '').trim();
}

function findCaption(container, prompt) {
    for (const child of container.children) {
        if (!child.hasAttribute(CAPTION_ATTR)) continue;
        if (promptOfCaption(child) === prompt) return child;
    }
    return null;
}

export function createImagePrompt() {
    const state = { timer: 0, models: loadModels() };

    // 模型没有查询接口，只能从生成响应里记住；上限内按最近使用保留
    function loadModels() {
        try {
            const data = JSON.parse(localStorage.getItem(IMAGE_MODEL_STORE_KEY) || '[]');
            if (!Array.isArray(data)) return new Map();
            return new Map(data
                .filter(entry => entry && typeof entry.id === 'string' && typeof entry.model === 'string' && entry.model)
                .map(entry => [entry.id, entry]));
        } catch {
            return new Map();
        }
    }

    function saveModels() {
        try {
            const entries = [...state.models.values()]
                .sort((a, b) => (b.at || 0) - (a.at || 0))
                .slice(0, IMAGE_MODEL_STORE_LIMIT);
            localStorage.setItem(IMAGE_MODEL_STORE_KEY, JSON.stringify(entries));
        } catch {}
    }

    function modelOf(logId) {
        return logId ? state.models.get(logId)?.model || '' : '';
    }

    function captionLogIds(caption) {
        return String(caption.dataset.logIds || caption.dataset.logId || '').split(/\s+/).filter(Boolean);
    }

    // 一行说明可能代表多张图：模型按 logId 缓存补全，多个模型并列显示
    function applyCaptionMeta(caption, logIds) {
        caption.dataset.logIds = logIds.join(' ');
        const models = [...new Set(logIds.map(modelOf).filter(Boolean))];
        const badge = caption.querySelector('.sichang-image-prompt-model');
        if (badge) {
            badge.hidden = !models.length;
            badge.textContent = models.join(' / ');
            badge.title = models.length ? `图片模型：${models.join('、')}` : '';
        }
    }

    function syncCaptionModel(logId) {
        if (!modelOf(logId)) return;
        for (const caption of document.querySelectorAll(`[${CAPTION_ATTR}]`)) {
            const logIds = captionLogIds(caption);
            if (!logIds.includes(logId)) continue;
            // 说明行可能先于响应解析完成插入，这里补一次模型标签
            applyCaptionMeta(caption, logIds);
        }
    }

    function rememberModel(logId, info) {
        if (!logId || !info?.model) return;
        state.models.set(logId, { id: logId, model: info.model, variant: info.variant || '', at: Date.now() });
        saveModels();
        // 说明行可能先于响应解析完成插入，补一次模型标签
        syncCaptionModel(logId);
    }

    // 同一容器里多张图共用一段提示词时只保留一行，放在这一组第一张图上方
    function ensureCaptions() {
        const groups = new Map();
        for (const image of document.querySelectorAll(GENERATED_IMAGE_SELECTOR)) {
            const prompt = promptOf(image);
            if (!prompt) continue;
            // 官方附件图是 <a><img></a>；正文里的 Markdown 图片没有链接，改成插在所在段落后面
            const target = image.closest('a') || image.closest('p') || image;
            const container = target.parentElement;
            if (!container) continue;
            let byPrompt = groups.get(container);
            if (!byPrompt) groups.set(container, byPrompt = new Map());
            const entries = byPrompt.get(prompt) || [];
            entries.push({ image, target });
            byPrompt.set(prompt, entries);
        }
        for (const [container, byPrompt] of groups) {
            // 水合完成前插入会触发 React 整页重渲染
            if (!canMutate(container)) continue;
            const kept = new Set();
            for (const [prompt, entries] of byPrompt) {
                const first = entries[0];
                const logIds = entries.map(entry => logIdOf(entry.image)).filter(Boolean);
                let caption = findCaption(container, prompt);
                if (!caption) {
                    caption = buildCaption(prompt, logIds[0] || '', '');
                    first.target.insertAdjacentElement('beforebegin', caption);
                } else if (caption.nextElementSibling !== first.target) {
                    // 说明行在图片下方或顺序变动时，挪到这一组第一张图上方
                    first.target.insertAdjacentElement('beforebegin', caption);
                }
                applyCaptionMeta(caption, logIds);
                kept.add(caption);
            }
            for (const child of [...container.children]) {
                if (!child.hasAttribute(CAPTION_ATTR)) continue;
                if (!kept.has(child)) child.remove();
            }
        }
    }

    function scheduleEnsure() {
        if (state.timer) return;
        state.timer = window.setTimeout(() => {
            state.timer = 0;
            ensureCaptions();
        }, ENSURE_MS);
    }

    function isChatImageRequest(url) {
        if (!url) return false;
        try {
            return new URL(url, window.location.origin).pathname === CHAT_IMAGE_PATH;
        } catch {
            return false;
        }
    }

    ensureStyle();
    ensureCaptions();
    // 只观察已有的 fetch，不改请求/响应；官方代码仍拿到原始 Promise 和 Response
    const originalFetch = pageWindow.fetch;
    pageWindow.fetch = function (input) {
        const url = typeof input === 'string'
            ? input
            : input instanceof Request ? input.url : '';
        const result = originalFetch.apply(this, arguments);
        if (!isChatImageRequest(url)) return result;
        if (result && typeof result.then === 'function') {
            result.then(async response => {
                if (!response.ok) return;
                try {
                    const data = await response.clone().json();
                    if (data?.logId) rememberModel(data.logId, { model: data.model, variant: data.variant });
                } catch {}
            }, () => {});
        }
        return result;
    };

    // 消息/图片随回复和切换会话重绘，说明行被 React 一并移除时补回；不做轮询
    const observer = new MutationObserver(scheduleEnsure);
    observer.observe(document.body, { childList: true, subtree: true });
    const unsubscribeSettled = onSettled(scheduleEnsure);

    return {
        api: {},
        dispose: () => {
            pageWindow.fetch = originalFetch;
            observer.disconnect();
            unsubscribeSettled();
            if (state.timer) window.clearTimeout(state.timer);
            state.timer = 0;
            document.getElementById(STYLE_ID)?.remove();
            for (const caption of document.querySelectorAll(`[${CAPTION_ATTR}]`)) caption.remove();
        },
    };
}
