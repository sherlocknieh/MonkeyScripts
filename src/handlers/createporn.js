import ElementTracker from '../core/ElementTracker.js';

// 标签分类栏的头部按钮：直系 div（骨架占位或 [单选]/[多选] 标记）+ 末位 span > svg 箭头。
// 数据未到时标题位置是骨架 div，不能要求 span.font-bold；ElementTracker 每个按钮只回调一次，
// 骨架阶段漏掉就再也不会处理。
const TAG_HEADER_SELECTOR = 'button[class*="justify-between"]';

const SUPPORTED_HOSTS = ['createporn.com', 'createaiasian.com'];

function isCreatePage() {
    return window.location.pathname.split('/').includes('create');
}

function isTagHeader(button) {
    return Boolean(
        button.querySelector(':scope > div') &&
        button.querySelector(':scope > span:last-child > svg'),
    );
}

// 展开时箭头带 rotate-180；折叠后页面自己维护内容高度。
function isExpanded(button) {
    return button.querySelector('svg')?.classList.contains('rotate-180') ?? false;
}

export const manifest = { id: 'createporn', order: 100, init: initCreatepornHandler };

export default function initCreatepornHandler() {
    const { hostname } = window.location;
    if (!SUPPORTED_HOSTS.some(host => hostname === host || hostname.endsWith(`.${host}`))) return;

    new ElementTracker().track(TAG_HEADER_SELECTOR, button => {
        // 站点是客户端路由：从首页点「创建」不会重新加载脚本，
        // 因此路径要等分类栏真正出现时再判断，不能在初始化时取一次。
        // 分类头在 React 水合后由客户端插入，点击立即生效，不需要轮询重试。
        if (!isCreatePage() || !isTagHeader(button) || !isExpanded(button)) return;
        button.click();
    });
}
