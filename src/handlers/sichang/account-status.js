// 官方把积分余额和模型单价藏在 /api/billing/status 与 /api/models 里，
// 界面上看不到。这里在语音面板标题栏放一个积分位：显示余额，
// 悬停给出订阅/永久积分明细和当前模型的每条消耗；聊天与生图结束后自动刷新。
import { BILLING_PATH, CHAT_IMAGE_PATH, MODELS_PATH } from './constants.js';
import { loadConversation, readConversationId, requestJson } from './conversation-api.js';
import { onSettled } from './hydration.js';
import { findComposer, officialContext } from './official-page.js';
import { pageWindow } from '../../core/pageWindow.js';

const REFRESH_MS = 600;
const CHAT_PATH = '/api/chat';

function pathOf(url) {
    try {
        return new URL(url, window.location.origin).pathname;
    } catch {
        return '';
    }
}

export function createAccountStatus(host) {
    const { ui } = host;
    const state = { billing: null, models: null, modelId: '', cid: '', imageCost: null, timer: 0, token: 0 };

    function contextModel() {
        const composer = findComposer();
        return composer?.textarea ? officialContext(composer.textarea)?.activeConversation?.model || '' : '';
    }

    function modelInfo() {
        if (!Array.isArray(state.models) || !state.modelId) return null;
        return state.models.find(model => model?.id === state.modelId) || null;
    }

    function render() {
        if (!ui.credits) return;
        const billing = state.billing;
        if (!billing) {
            ui.credits.hidden = true;
            return;
        }
        ui.credits.hidden = false;
        ui.credits.classList.remove('low');
        if (billing.unauthorized) {
            ui.credits.textContent = '未登录';
            ui.credits.title = '登录后可查看积分余额与模型消耗';
            return;
        }
        const credits = Number(billing.credits) || 0;
        const model = modelInfo();
        const cost = typeof model?.creditCost === 'number' ? model.creditCost : null;
        const imageLow = typeof state.imageCost === 'number' && credits < state.imageCost;
        const low = (cost !== null && credits < cost) || imageLow;
        if (imageLow) ui.credits.textContent = `${credits} 积分 · 生图 ${state.imageCost}`;
        else ui.credits.textContent = cost > 0 ? `${credits} 积分 · ${cost}/条` : `${credits} 积分`;
        ui.credits.classList.toggle('low', low);
        const costText = cost === null ? (state.models ? '免费/不限' : '未知') : `${cost} 积分/条`;
        ui.credits.title = [
            `积分余额：${credits}`,
            `订阅积分：${Number(billing.subscriptionCredits) || 0}，永久积分：${Number(billing.permanentCredits) || 0}`,
            `当前模型：${model?.name || state.modelId || '未知'}（${costText}）`,
            ...(typeof state.imageCost === 'number'
                ? [`图片生成：需 ${state.imageCost} 积分${credits < state.imageCost ? '（当前不足）' : ''}`]
                : []),
        ].join('\n');
    }

    async function refresh() {
        const token = ++state.token;
        let billing = null;
        try {
            billing = await requestJson(BILLING_PATH);
        } catch (error) {
            if (error?.status === 401) billing = { unauthorized: true };
        }
        if (!Array.isArray(state.models)) {
            try {
                const data = await requestJson(MODELS_PATH);
                if (Array.isArray(data?.models)) state.models = data.models;
            } catch {}
        }
        if (token !== state.token) return;
        if (billing) state.billing = billing;

        const cid = readConversationId();
        if (cid && cid !== state.cid) {
            state.cid = cid;
            state.modelId = '';
        }
        state.modelId = contextModel() || state.modelId;
        if (!state.modelId && cid) {
            try {
                state.modelId = (await loadConversation(cid)).model || '';
            } catch {}
        }
        if (token !== state.token) return;
        render();
    }

    function scheduleRefresh() {
        if (state.timer) return;
        state.timer = window.setTimeout(() => {
            state.timer = 0;
            refresh();
        }, REFRESH_MS);
    }

    // 只旁听 /api/chat 与 /api/chat/image；整段流读完再刷新，余额才是结算后的值
    const originalFetch = pageWindow.fetch;
    pageWindow.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : input?.url || '';
        const result = originalFetch.apply(this, arguments);
        const path = pathOf(url);
        if (path !== CHAT_PATH && path !== CHAT_IMAGE_PATH) return result;
        Promise.resolve(result).then(async response => {
            try {
                const copy = response.clone();
                if (!response.ok) {
                    // 402 响应里的 required 是本次生图/回复所需积分，先记下来给积分位提示
                    try {
                        const data = await copy.json();
                        if (path === CHAT_IMAGE_PATH && typeof data?.required === 'number') {
                            state.imageCost = data.required;
                            render();
                        }
                    } catch {}
                } else {
                    const reader = copy.body?.getReader();
                    if (reader) {
                        for (;;) {
                            const { done } = await reader.read();
                            if (done) break;
                        }
                    } else {
                        await copy.text();
                    }
                }
            } catch {}
            scheduleRefresh();
        }, () => scheduleRefresh());
        return result;
    };

    // SPA 切会话时当前模型会变；不轮询，跟随 history 变化刷新
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    const pushWrapper = function (...args) {
        const result = originalPush.apply(this, args);
        scheduleRefresh();
        return result;
    };
    const replaceWrapper = function (...args) {
        const result = originalReplace.apply(this, args);
        scheduleRefresh();
        return result;
    };
    history.pushState = pushWrapper;
    history.replaceState = replaceWrapper;

    refresh();
    // 水合完成后再取一次当前会话模型；不伴随 DOM 变化时也能补上
    const unsubscribeSettled = onSettled(scheduleRefresh);

    return {
        api: { refresh },
        dispose: () => {
            pageWindow.fetch = originalFetch;
            if (history.pushState === pushWrapper) history.pushState = originalPush;
            if (history.replaceState === replaceWrapper) history.replaceState = originalReplace;
            unsubscribeSettled();
            if (state.timer) window.clearTimeout(state.timer);
            state.timer = 0;
        },
    };
}
