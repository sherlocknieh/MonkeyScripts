import ElementTracker from '../core/ElementTracker.js';

// 标签分类栏：头部按钮的结构是「标题/占位 div + 类型 div + 折叠箭头」，
// 不用文案判断，切换语言后仍能命中。数据未到时标题位置是骨架 div，
// 不能要求 span.font-bold；ElementTracker 每个按钮只回调一次，骨架阶段漏掉就再也不会处理。
const TAG_HEADER_SELECTOR = 'button[class*="justify-between"]';
// 站点 SSR 先输出分类栏、React 水合后才绑定点击事件；未绑定时点击无效，
// 因此点完确认箭头状态，没折叠就短暂重试（最多约 5 秒）。
const RETRY_MS = 200;
const MAX_ATTEMPTS = 25;
// 标签数据到达后页面会重新渲染，把折叠好的分类再展开；回弹就再折一次。
// 次数设上限，避免和站点自身状态互相抢。
const RECHECK_LIMIT = 10;

function isCreatePage() {
    return window.location.pathname.split('/').includes('create');
}

function isTagHeader(button) {
    return Boolean(
        button.querySelector(':scope > div') &&
        button.querySelector(':scope > span:last-child > svg'),
    );
}

// 展开时箭头带 rotate-180；内容高度归零后由页面自己维护折叠状态。
function isExpanded(button) {
    return button.querySelector('svg')?.classList.contains('rotate-180') ?? false;
}

function schedule(timers, fn, delay) {
    const timer = setTimeout(() => {
        timers.delete(timer);
        fn();
    }, delay);
    timers.add(timer);
}

export default function initCreatepornHandler() {
    const { hostname } = window.location;
    if (hostname !== 'createporn.com' && !hostname.endsWith('.createporn.com')) return;

    const timers = new Set();
    // 脚本折叠过的分类头，页面重新渲染后要检查是否被展开
    const autoCollapsed = new Set();
    // 用户自己点过的分类头，之后不再干预
    const userToggled = new WeakSet();
    const rechecks = new WeakMap();

    const collapse = button => {
        let attempts = 0;

        const attempt = () => {
            if (!button.isConnected || userToggled.has(button)) return;
            if (!isExpanded(button)) {
                autoCollapsed.add(button);
                return;
            }
            button.click();
            attempts += 1;
            if (!isExpanded(button)) {
                autoCollapsed.add(button);
                return;
            }
            // 水合前点击无效，短暂重试
            if (attempts < MAX_ATTEMPTS) schedule(timers, attempt, RETRY_MS);
        };

        attempt();
    };

    // 站点在标签数据到达后会重新渲染，把折叠状态改回展开；只处理脚本折叠过、
    // 且用户没点过的分类头。程序自己触发的 click 不是 trusted，不会被误判成用户操作。
    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            const button = mutation.target.closest?.(TAG_HEADER_SELECTOR);
            if (!button || !autoCollapsed.has(button)) continue;
            if (!button.isConnected) {
                autoCollapsed.delete(button);
                continue;
            }
            if (userToggled.has(button) || !isExpanded(button)) continue;
            const count = rechecks.get(button) ?? 0;
            if (count >= RECHECK_LIMIT) continue;
            rechecks.set(button, count + 1);
            collapse(button);
        }
    });
    observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });

    const onUserClick = event => {
        if (!event.isTrusted) return;
        const button = event.target.closest?.(TAG_HEADER_SELECTOR);
        if (!button) return;
        userToggled.add(button);
        autoCollapsed.delete(button);
    };
    document.addEventListener('click', onUserClick, true);

    new ElementTracker().track(TAG_HEADER_SELECTOR, button => {
        // 站点是客户端路由：从首页点「创建」不会重新加载脚本，
        // 因此路径要等分类栏真正出现时再判断，不能在初始化时取一次。
        if (!isCreatePage() || !isTagHeader(button)) return;
        collapse(button);
    });

    return () => {
        timers.forEach(timer => clearTimeout(timer));
        timers.clear();
        observer.disconnect();
        document.removeEventListener('click', onUserClick, true);
        autoCollapsed.clear();
    };
}
