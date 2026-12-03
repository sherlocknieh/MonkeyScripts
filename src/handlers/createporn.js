import ElementTracker from '../core/ElementTracker.js';

// 标签分类栏：头部按钮的结构是「标题 span.font-bold + 类型 div + 折叠箭头」，
// 不用文案判断，切换语言后仍能命中。
const TAG_HEADER_SELECTOR = 'button[class*="justify-between"]';
// 站点 SSR 先输出分类栏、React 水合后才绑定点击事件；未绑定时点击无效，
// 因此点完确认箭头状态，没折叠就短暂重试（最多约 5 秒）。
const RETRY_MS = 200;
const MAX_ATTEMPTS = 25;

function isCreatePage() {
    return window.location.pathname.split('/').includes('create');
}

function isTagHeader(button) {
    return Boolean(
        button.querySelector(':scope > span.font-bold') &&
        button.querySelector(':scope > div') &&
        button.querySelector(':scope > span > svg'),
    );
}

// 展开时箭头带 rotate-180；内容高度归零后由页面自己维护折叠状态。
function isExpanded(button) {
    return button.querySelector('svg')?.classList.contains('rotate-180') ?? false;
}

function collapse(button, timers) {
    let attempts = 0;

    const attempt = () => {
        if (!button.isConnected || !isExpanded(button)) return;
        button.click();
        if (++attempts >= MAX_ATTEMPTS) return;
        const timer = setTimeout(() => {
            timers.delete(timer);
            attempt();
        }, RETRY_MS);
        timers.add(timer);
    };

    attempt();
}

export default function initCreatepornHandler() {
    const { hostname } = window.location;
    if (hostname !== 'createporn.com' && !hostname.endsWith('.createporn.com')) return;

    const timers = new Set();
    new ElementTracker().track(TAG_HEADER_SELECTOR, button => {
        // 站点是客户端路由：从首页点「创建」不会重新加载脚本，
        // 因此路径要等分类栏真正出现时再判断，不能在初始化时取一次。
        if (!isCreatePage() || !isTagHeader(button)) return;
        collapse(button, timers);
    });

    return () => {
        timers.forEach(timer => clearTimeout(timer));
        timers.clear();
    };
}
