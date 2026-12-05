// raindrop.io 触屏增强：书签卡片的操作栏只在 `.element-DxJD:hover` 下 display: grid，
// 触屏没有悬停态，手机上等于无法管理书签；标签编辑页的删除叉同理。
// 这里只改样式：把站点自己的操作按钮（数量由账号设置里的「按钮」决定）常显并挪进
// `.about-X3Q4` 那块文字区，不插入任何节点，避免和 React 的列表回收打架。
// 只对触屏或窄屏生效，其余环境不注入样式。

const MOBILE_QUERY = '(hover: none), (pointer: coarse), (max-width: 767px)';

// 操作栏高约 31px，按真实高度留出底部空间，按钮落在文字下方而不是压住信息行
const BAR_SPACE = '42px';

const STYLE = `
.element-DxJD .actions-iba3 {
    display: grid;
    top: auto;
    bottom: 6px;
}
.element-DxJD .about-X3Q4 {
    padding-bottom: ${BAR_SPACE};
}
/* 选择模式下站点自己会接管卡片，别抢它的布局 */
.element-DxJD.selectModeEnabled-RiCw .actions-iba3 { display: none; }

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
