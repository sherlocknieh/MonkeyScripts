// raindrop.io 触屏增强：书签卡片的操作栏（打开/预览/复制/编辑/删除…）只在 `.element-DxJD:hover`
// 下 display: grid，触屏没有悬停态，手机上等于无法管理书签；标签编辑页的删除叉同理。
// 这里给每张卡片角上加一个常显的「…」，点开把站点自己的操作栏镜像成底部面板。
// 只对 (hover: none) / (pointer: coarse) 生效，桌面端不注入任何节点。
// 站点 class 是构建产物，改版时先核对 SELECTORS 与 :hover 规则是否还成立。

import ElementTracker from '../core/ElementTracker.js';

const MOBILE_QUERY = '(hover: none), (pointer: coarse)';

const SELECTORS = {
    card: 'article.element-DxJD',
    actions: '.actions-iba3',
    thumb: '.wrap-Qx8h',
    title: '.title-yyxF',
};

// 底部面板文案：优先 data-button，回退到站点自己的 title / 文本
const LABELS = {
    current_tab: '直接打开',
    new_tab: '新标签页',
    preview: '预览模式',
    web: 'Web 预览',
    copy: '复制链接',
    ask: '询问 AI',
    important: '收藏',
    tags: '标签',
    edit: '编辑',
    remove: '删除',
};

const STYLE = `
.nsfw-rd-more {
    position: absolute;
    top: 6px;
    right: 6px;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: rgba(0, 0, 0, .55);
    color: #fff;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    backdrop-filter: blur(4px);
}
.nsfw-rd-more svg {
    width: 22px;
    height: 22px;
    display: block;
    fill: currentColor;
}
.nsfw-rd-more:active { background: rgba(0, 0, 0, .78); }
/* 列表视图缩略图只占左侧一小块，按钮贴右居中；瀑布流缩略图铺满整卡，贴右上角 */
.nsfw-rd-more--row { top: 50%; right: 8px; transform: translateY(-50%); }
.selectModeEnabled-RiCw .nsfw-rd-more { display: none; }

.nsfw-rd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    background: rgba(0, 0, 0, .55);
    animation: nsfw-rd-fade .15s ease-out;
}
.nsfw-rd-sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2147483001;
    box-sizing: border-box;
    max-height: 70vh;
    overflow-y: auto;
    padding: 6px 10px calc(10px + env(safe-area-inset-bottom));
    border-radius: 18px 18px 0 0;
    background: var(--background-color, #232427);
    color: var(--primary-text-color, #e8e8ea);
    box-shadow: 0 -8px 32px rgba(0, 0, 0, .5);
    font-size: 12px;
    animation: nsfw-rd-slide .2s ease-out;
}
.nsfw-rd-sheet__handle {
    width: 36px;
    height: 4px;
    margin: 4px auto 10px;
    border-radius: 999px;
    background: var(--secondary-text-color, #888);
    opacity: .6;
}
.nsfw-rd-sheet__title {
    padding: 0 6px 8px;
    font-size: 13px;
    opacity: .7;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.nsfw-rd-sheet__title[hidden] { display: none; }
.nsfw-rd-sheet__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
}
.nsfw-rd-sheet__item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 64px;
    padding: 10px 4px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
}
.nsfw-rd-sheet__item:active { background: var(--hover-background-color, rgba(255, 255, 255, .07)); }
.nsfw-rd-sheet__icon { display: block; width: 22px; height: 22px; }
.nsfw-rd-sheet__icon svg { display: block; width: 100%; height: 100%; fill: currentColor; }
.nsfw-rd-sheet__label { font-size: 11px; line-height: 1.2; opacity: .85; }
.nsfw-rd-sheet__item--danger .nsfw-rd-sheet__icon { color: #f27474; }

html.nsfw-rd-lock, html.nsfw-rd-lock body { overflow: hidden; }

@keyframes nsfw-rd-fade { from { opacity: 0 } }
@keyframes nsfw-rd-slide { from { transform: translateY(100%) } }

/* 标签编辑页：删除叉同样只在 :hover 下出现，触屏上换成常显 */
@media (hover: none), (pointer: coarse) {
    .token-IUgz .close-kBsL { display: block !important; }
    .token-IUgz .icon-IS5D { display: none !important; }
}
`;

function injectStyle() {
    const style = document.createElement('style');
    style.dataset.nsfwRd = '1';
    style.textContent = STYLE;
    document.head.appendChild(style);
    return style;
}

function readIcon(control) {
    const use = control.querySelector('svg use');
    if (!use) return '';
    return (
        use.getAttribute('href') ||
        use.getAttribute('xlink:href') ||
        use.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
        ''
    );
}

// 站点操作栏里的按钮分两类：正常链接直接复制 href；复制/收藏/删除是 React 处理器，
// 转发一次真实点击即可，不复制站点的业务逻辑。
function buildEntry(control, close) {
    if (control.nodeType !== 1) return null;
    const key = control.dataset.button || '';
    const label = (LABELS[key] || control.getAttribute('title') || control.textContent || '').trim();
    if (!label) return null;

    const isLink = control.tagName === 'A' && !!control.getAttribute('href');
    const node = document.createElement(isLink ? 'a' : 'button');
    node.className = 'nsfw-rd-sheet__item';
    if (isLink) {
        node.href = control.getAttribute('href');
        if (control.getAttribute('target')) {
            node.target = control.getAttribute('target');
            node.rel = 'noopener';
        }
    } else {
        node.type = 'button';
        node.addEventListener('click', () => control.click());
    }
    node.addEventListener('click', close);

    const icon = readIcon(control);
    if (icon) {
        const wrap = document.createElement('span');
        wrap.className = 'nsfw-rd-sheet__icon';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', icon);
        svg.appendChild(use);
        wrap.appendChild(svg);
        node.appendChild(wrap);
    }

    const text = document.createElement('span');
    text.className = 'nsfw-rd-sheet__label';
    text.textContent = label;
    node.appendChild(text);

    if (key === 'remove') node.classList.add('nsfw-rd-sheet__item--danger');
    return node;
}

function createSheet() {
    const backdrop = document.createElement('div');
    backdrop.className = 'nsfw-rd-backdrop';

    const panel = document.createElement('div');
    panel.className = 'nsfw-rd-sheet';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '书签操作');

    const handle = document.createElement('div');
    handle.className = 'nsfw-rd-sheet__handle';
    const title = document.createElement('div');
    title.className = 'nsfw-rd-sheet__title';
    const grid = document.createElement('div');
    grid.className = 'nsfw-rd-sheet__grid';
    panel.append(handle, title, grid);

    const close = () => {
        backdrop.remove();
        panel.remove();
        document.documentElement.classList.remove('nsfw-rd-lock');
    };
    backdrop.addEventListener('click', close);
    const onKey = event => {
        if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);

    return {
        open(card) {
            const actions = card.querySelector(SELECTORS.actions);
            if (!actions) return;
            grid.textContent = '';
            for (const control of [...actions.children]) {
                const entry = buildEntry(control, close);
                if (entry) grid.appendChild(entry);
            }
            if (!grid.firstElementChild) return;
            const heading = card.querySelector(SELECTORS.title)?.textContent?.trim() || '';
            title.textContent = heading;
            title.hidden = !heading;
            close();
            document.body.append(backdrop, panel);
            document.documentElement.classList.add('nsfw-rd-lock');
        },
        dispose() {
            document.removeEventListener('keydown', onKey);
            close();
        },
    };
}

// 列表行与瀑布流卡片没有稳定的容器 class 可依赖，用缩略图占卡片宽度的比例区分
function place(card, btn, tries = 0) {
    if (!card.isConnected) return;
    const width = card.clientWidth;
    if (!width) {
        if (tries < 10) requestAnimationFrame(() => place(card, btn, tries + 1));
        return;
    }
    const thumb = card.querySelector(SELECTORS.thumb);
    const thumbWidth = thumb ? thumb.getBoundingClientRect().width : 0;
    btn.classList.toggle('nsfw-rd-more--row', thumbWidth > 0 && thumbWidth < width * 0.55);
}

function decorate(card, sheet, isActive) {
    if (!isActive()) return;
    if (card.querySelector(':scope > .nsfw-rd-more')) return;
    if (!card.querySelector(SELECTORS.actions)) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nsfw-rd-more';
    btn.setAttribute('aria-label', '更多操作');
    btn.setAttribute('title', '更多操作');
    btn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle></svg>';
    // 卡片整块被 permalink 链接覆盖、且可拖拽，这里把事件截住，只留自己的点击
    btn.addEventListener('pointerdown', event => event.stopPropagation());
    btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        sheet.open(card);
    });
    card.appendChild(btn);
    place(card, btn);
}

function enable() {
    const styleEl = injectStyle();
    const sheet = createSheet();
    const state = { active: true };

    const tracker = new ElementTracker();
    // ElementTracker 的 seen 集合跨实例保留，重复启用时先手动补一遍已存在的卡片
    document.querySelectorAll(SELECTORS.card).forEach(card => decorate(card, sheet, () => state.active));
    tracker.track(SELECTORS.card, card => decorate(card, sheet, () => state.active));

    let resizeTimer = 0;
    const onResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            document.querySelectorAll('.nsfw-rd-more').forEach(btn => {
                if (btn.parentElement) place(btn.parentElement, btn);
            });
        }, 200);
    };
    window.addEventListener('resize', onResize);

    return () => {
        state.active = false;
        clearTimeout(resizeTimer);
        window.removeEventListener('resize', onResize);
        document.querySelectorAll('.nsfw-rd-more').forEach(btn => btn.remove());
        sheet.dispose();
        styleEl.remove();
    };
}

export default function initRaindropHandler() {
    if (window.location.hostname !== 'app.raindrop.io') return;
    const media = window.matchMedia(MOBILE_QUERY);
    let cleanup = null;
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
