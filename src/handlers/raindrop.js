// raindrop.io 触屏增强：书签卡片的操作栏只在 `.element-DxJD:hover` 下 display: grid，
// 触屏没有悬停态，手机上等于无法管理书签；标签编辑页的删除叉同理。
// 做法：把站点自己的操作栏从「右上角悬浮」改成卡片内容流里的一行，排在文字块 `.about-X3Q4`
// 正下方——列表视图是 grid，指定第 2 列；瀑布流/卡片视图是 flex 列，自然落到最后。
// 只改样式不插节点：往 about 里插入元素会被 React 重渲染抹掉（切视图后全部消失）。
// 只对触屏或窄屏生效，其余环境不注入样式。

const MOBILE_QUERY = '(hover: none), (pointer: coarse), (max-width: 767px)';

const STYLE = `
.element-DxJD .actions-iba3 {
    /* 站点原本 position: absolute; top/right: var(--padding-medium)，只在悬停时 display: grid */
    position: relative;
    inset: auto;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    grid-column: 2;
    margin: 2px 0 6px;
    padding-inline-start: calc(var(--padding-medium) - var(--padding-mini));
}
/* 极窄屏（卡片只有 120px 宽）放不下三个按钮，换行而不是被裁掉 */
.element-DxJD .actions-iba3 > * { flex: 0 0 auto; }

/* 标签编辑页：删除叉同样只在 :hover 下出现，触屏上换成常显 */
.token-IUgz .close-kBsL { display: block !important; }
.token-IUgz .icon-IS5D { display: none !important; }
`;

let cleanup = null;

function enable() {
    const style = document.createElement('style');
    style.dataset.nsfwRd = '1';
    // 整个规则包在媒体查询里，样式只在该环境生效，注入本身不改变桌面布局
    style.textContent = `@media ${MOBILE_QUERY} {${STYLE}}`;
    document.head.appendChild(style);
    return () => style.remove();
}

export default function initRaindropHandler() {
    if (window.location.hostname !== 'app.raindrop.io') return;
    const media = window.matchMedia(MOBILE_QUERY);
    const sync = () => {
        if (media.matches) {
            if (!cleanup) cleanup = enable();
        } else if (cleanup) {
            cleanup();
            cleanup = null;
        }
    };
    sync();
    // 旧版 Safari 只有 addListener/removeListener
    const listen = media.addEventListener ? 'addEventListener' : 'addListener';
    const unlisten = media.addEventListener ? 'removeEventListener' : 'removeListener';
    media[listen]('change', sync);
    return () => {
        media[unlisten]('change', sync);
        cleanup?.();
        cleanup = null;
    };
}
