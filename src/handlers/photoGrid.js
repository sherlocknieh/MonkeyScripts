import ElementTracker from '../core/ElementTracker.js';

// 不再登记站点或容器 id：脚本管理器的 @match 决定作用域，页面内自动检测图库结构。
const GRID_ATTR = 'data-photo-grid';
// 格子太少的容器更可能是推荐位、广告位，不当图库处理
const MIN_ITEMS = 6;
// 缩略图尺寸下限（CSS px）：收藏夹树、目录列表这类行里也有图标 <img>，按尺寸把它们排除掉
const MIN_THUMB = 48;

// 这些站点的图库排版由站点自己维护，脚本完全不接管：它们的虚拟列表会在滚动时回收/重插节点，
// 与一次性装箱的「按插入顺序算位置」冲突，接管只会和站点抢布局。新增同类站点只改这里。
const LAYOUT_EXCLUDED_HOSTS = ['createporn.com', 'createaiasian.com'];

// 只在窄屏接管布局；桌面让站点自己的砌砖脚本继续工作
const NARROW_QUERY = '(max-width: 767px)';
const COLUMNS = 2;
const GAP = 6;
// 既拿不到站点比例、也量不到预留高度时的兜底：按常见竖图 2:3 占位，图片解码后立刻换成真实比例
const FALLBACK_RATIO = 2 / 3;
// 标记「高度还是按兜底比例估的」，图片加载完要换成真实比例
const GUESS_ATTR = 'data-pg-guess';

/*
 * 为什么是自己装箱而不是 column-count：
 * 多列布局按整列填充，格子高度一变（图片陆续下载）或末尾追加新格子，浏览器都会重新平衡列高，
 * 于是已有图片在列间来回跳。这里给每张图只在插入时算一次位置（--pg-x/--pg-y），
 * 新格子放进当前较矮的一列，已有格子永不移动；图片高度靠 --pg-ratio 提前占位，下载完成也不撑动布局。
 */
const STYLE_TEXT = `
    @media ${NARROW_QUERY} {
        [${GRID_ATTR}] {
            display: block !important;
            /* 绝对定位的参照物；位置写进 --pg-* 变量，站点砌砖脚本再改内联 top/left 也盖不过 !important 的 var */
            position: relative !important;
            /* 站点把容器内联 translate 到屏幕外，不清掉整块图库会跑到视口右侧 */
            transform: none !important;
            translate: none !important;
            left: auto !important;
            right: auto !important;
            top: auto !important;
            /* 绝对定位的子项不贡献高度，总高由脚本算出写进变量，保证滚动条长度与无限滚动的判定正确 */
            height: var(--pg-height, auto) !important;
            min-height: 0 !important;
            max-height: none !important;
            margin: 0 !important;
            padding: 0 !important;
        }

        /* 覆盖砌砖脚本写入的 position/left/top/width/opacity */
        [${GRID_ATTR}] > * {
            position: absolute !important;
            left: var(--pg-x, 0px) !important;
            top: var(--pg-y, 0px) !important;
            width: var(--pg-w, 100%) !important;
            float: none !important;
            display: block !important;
            min-width: 0 !important;
            max-width: none !important;
            height: auto !important;
            min-height: 0 !important;
            /* 格子高度完全由图片决定，忽略站点给格子设的比例，避免与图片尺寸打架出现叠图 */
            aspect-ratio: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            transform: none !important;
            opacity: 1 !important;
            visibility: visible !important;
        }

        [${GRID_ATTR}] > * a,
        [${GRID_ATTR}] > * figure {
            display: block !important;
            position: relative !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
        }

        /* 已知比例时提前占住高度（--pg-ratio 继承自格子），没下载完也不改变布局；比例不准时裁切而非拉伸 */
        [${GRID_ATTR}] > * img {
            display: block !important;
            width: 100% !important;
            height: auto !important;
            max-width: none !important;
            aspect-ratio: var(--pg-ratio, auto) !important;
            object-fit: cover !important;
        }
    }
`;

/**
 * 图库容器与单张卡片都是站点的砌砖脚本定位的，因此判定依据是「被脚本接管」的痕迹：
 * 容器自身或子项带内联 position/transform，且子项里成片是图片链接。
 * 这样首页图库、相册页底部相关图库、以后新增的区块都能认出来。
 */
function isMasonryItem(el) {
    if (!el.matches('a, figure, div, li')) return false;
    const style = el.getAttribute('style') || '';
    return /position\s*:\s*(absolute|fixed)/.test(style)
        || /translate/.test(style)
        || /--(?:w|h)\s*:/.test(style);
}

// 图库格子里的缩略图会铺满格子；图标（100% 高度的侧栏收藏夹树、目录列表）只有十几像素，
// 光看「格子里有没有 img」会把它们误判成图库，所以按尺寸筛一遍。
function hasThumbnail(item) {
    const image = item.querySelector('img');
    if (!image) return false;
    const rect = image.getBoundingClientRect();
    // 已经排版：只认实际显示尺寸。收藏夹树的图标显示 20px 左右，原图却有 128/256px，
    // 先看 naturalWidth 会让它们重新混进缩略图，把图标列表排成两列。
    if (rect.width > 0 || rect.height > 0) {
        return Math.max(rect.width, rect.height) >= MIN_THUMB;
    }
    // 刚插入还没排版（0×0）量不出尺寸，才退到图片自身信息
    if (image.naturalWidth >= MIN_THUMB) return true;
    return parseFloat(image.getAttribute('width')) >= MIN_THUMB;
}

function hasImageLinks(container) {
    const items = container.children;
    if (items.length < MIN_ITEMS) return false;
    let linked = 0;
    for (const item of items) if (hasThumbnail(item)) linked++;
    return linked >= MIN_ITEMS && linked / items.length >= 0.6;
}

function isGalleryContainer(el) {
    if (!el.matches('div, ul, section, main')) return false;
    // 格子太少直接排除。先数子项再查子树，避免首次全量扫描时每个 div 都做一次后代查询
    if (el.children.length < MIN_ITEMS) return false;
    if (el.hasAttribute(GRID_ATTR)) return false;

    // 容器自己就被脚本内联定位（含 translate 到屏幕外的隐藏手法）
    const style = el.getAttribute('style') || '';
    const takenOver = /position\s*:\s*(absolute|fixed)/.test(style) || /translate/.test(style);
    if (!takenOver) {
        let masonry = false;
        for (const child of el.children) {
            if (isMasonryItem(child)) {
                masonry = true;
                break;
            }
        }
        if (!masonry) return false;
    }

    // 已接管图库的祖先不再当成另一个图库，避免嵌套布局。
    // 只在便宜的结构判断通过后才扫后代，普通容器不付这个代价。
    if (el.querySelector(`[${GRID_ATTR}]`)) return false;
    return hasImageLinks(el);
}

const GALLERY_SELECTOR = 'div, ul, section, main';

// 容器 -> 布局状态：列宽、每列已占用的高度、每个格子的列与顶端位置
let states = new WeakMap();
// 容器 -> 自己那份子项观察器与 load 监听，清理时逐个断开
const containerCleanups = new WeakMap();
// 已接管容器。ResizeObserver / MutationObserver 都会强引用目标，路由切换后
// 光靠 WeakMap 释放不掉，必须维护一份可遍历的集合主动 release
const activeContainers = new Set();

function isNarrow() {
    return window.matchMedia(NARROW_QUERY).matches;
}

function isExcludedHost() {
    const { hostname } = window.location;
    return LAYOUT_EXCLUDED_HOSTS.some(host => hostname === host || hostname.endsWith(`.${host}`));
}

/**
 * 窄屏下站点自己已经排成目标列数时不要接管。
 * 虚拟列表会随滚动把已渲染的节点移出再插到列表另一头，DOM 顺序不断变化；
 * 一次性装箱按 DOM 顺序算位置，顺序一变就会整块重排，正在看的图会被挪走，
 * 而站点自己的绝对定位在节点回收后仍然成立。因此只在站点列数不对时才接管，
 * 避免和这类布局抢所有权。（已知的 CreatePorn 站点已在 LAYOUT_EXCLUDED_HOSTS 里整体排除。）
 */
function siteOwnsLayout(el) {
    const items = [...el.children];
    if (!items.length) return false;
    const lefts = new Set();
    for (const item of items) {
        if (getComputedStyle(item).position !== 'absolute') return false;
        lefts.add(Math.round(item.getBoundingClientRect().left));
        if (lefts.size > COLUMNS) return false;
    }
    return lefts.size === COLUMNS;
}

// 站点常把缩略图宽高比写在格子的自定义属性上（如 elitebabes 的 --ratio），用它就能在下载前算准高度；
// 没有的话退到图片自身信息：已解码用自然尺寸，未解码用 width/height 属性
function ratioOf(item) {
    const raw = item.style.getPropertyValue('--ratio')
        || getComputedStyle(item).getPropertyValue('--ratio');
    const ratio = parseFloat(raw);
    if (ratio > 0) return ratio;

    const image = item.querySelector('img');
    if (image && image.naturalWidth && image.naturalHeight) {
        return image.naturalWidth / image.naturalHeight;
    }
    const width = parseFloat(image?.getAttribute('width'));
    const height = parseFloat(image?.getAttribute('height'));
    return width > 0 && height > 0 ? width / height : 0;
}

function containerHeight(state) {
    const total = Math.max(0, ...state.heights);
    return total > 0 ? total - GAP : 0;
}

function syncHeight(el, state) {
    const height = containerHeight(state);
    // 同类追加/图片加载常连续触发 layout，高度没变就不要再写一次自定义属性
    if (height === state.height) return;
    state.height = height;
    el.style.setProperty('--pg-height', `${height}px`);
}

// 单张格子：优先用比例算高度；比例未知时先按兜底比例占位，避免图片加载前整页塌成一条
function place(el, state, item) {
    // 只有新格子需要写列宽；列宽变化会走 repack，所有格子都会重新 place
    item.style.setProperty('--pg-w', `${state.colWidth}px`);
    const ratio = ratioOf(item);
    // 比例写在格子上（img 继承），图片按此提前占位，下载完成也不会撑动布局
    item.style.setProperty('--pg-ratio', String(ratio || FALLBACK_RATIO));
    if (ratio) item.removeAttribute(GUESS_ATTR);
    else item.setAttribute(GUESS_ATTR, '');
    const height = Math.max(state.colWidth / (ratio || FALLBACK_RATIO), item.offsetHeight);

    // 放进当前较矮的一列；并列时取左列，顺序可预期
    const col = state.heights[0] <= state.heights[1] ? 0 : 1;
    const top = state.heights[col];
    item.style.setProperty('--pg-x', `${col * (state.colWidth + GAP)}px`);
    item.style.setProperty('--pg-y', `${top}px`);

    state.placed.set(item, { col, top, height });
    state.heights[col] = top + height + GAP;
    resizeObserver.observe(item);
}

// 格子被移除或被重新排序时，保留的旧位置全部失效，只能整体重排；
// 只是追加新格子时不要重排，已有格子保持不动
function needsRepack(state, items) {
    const known = state.placed.keys();
    let remaining = state.placed.size;
    for (const item of items) {
        if (!state.placed.has(item)) continue;
        if (item !== known.next().value) return true;
        remaining--;
    }
    return remaining !== 0;
}

function layout(el) {
    // 已释放的容器不再 layout；也要挡掉 ResizeObserver 在 release 前已排队的旧条目
    if (!activeContainers.has(el)) return;
    // 宽屏交回站点自己的砌砖脚本，这里只负责窄屏
    if (!isNarrow()) return;
    const width = el.clientWidth;
    if (width <= 0) return;

    const colWidth = (width - GAP * (COLUMNS - 1)) / COLUMNS;
    let state = states.get(el);
    if (!state) {
        // 站点窄屏已经是目标列数：交还布局，不要因为后续虚拟列表重排而整块装箱
        if (siteOwnsLayout(el)) {
            release(el);
            return;
        }
        el.setAttribute(GRID_ATTR, '');
        state = {
            colWidth: 0,
            heights: new Array(COLUMNS).fill(0),
            placed: new Map(),
            // 上一次写进 --pg-height 的值，避免重复写同一个高度
            height: -1,
        };
        states.set(el, state);
    }

    const items = [...el.children];
    if (needsRepack(state, items) || Math.abs(state.colWidth - colWidth) > 0.5) {
        for (const item of state.placed.keys()) {
            if (!item.isConnected) resizeObserver.unobserve(item);
        }
        state.placed.clear();
        state.heights.fill(0);
        state.colWidth = colWidth;
    }

    // 新格子由 place() 自己写列宽；已排好的格子不重复写
    for (const item of items) {
        if (!state.placed.has(item)) place(el, state, item);
    }
    syncHeight(el, state);
}

// 图片陆续解码时，load 与 ResizeObserver 可能在同一帧触发多次。
// 合并到 rAF 后先统一量高度、再统一写位置，避免每张图都同步回流一次
const pendingHeights = new Map();
let heightFrame = null;

function queueMeasuredHeight(el, item) {
    let items = pendingHeights.get(el);
    if (!items) {
        items = new Set();
        pendingHeights.set(el, items);
    }
    items.add(item);
    if (heightFrame !== null) return;
    heightFrame = requestAnimationFrame(flushMeasuredHeights);
}

function flushMeasuredHeights() {
    heightFrame = null;
    const batches = [...pendingHeights];
    pendingHeights.clear();
    const measured = [];
    for (const [el, items] of batches) {
        const state = states.get(el);
        if (!state) continue;
        for (const item of items) {
            if (!state.placed.has(item)) continue;
            measured.push({ el, state, item, height: item.offsetHeight });
        }
    }
    // 先量完再写，避免第一张图的位置修正影响下一张图的高度读取
    for (const { el, state, item, height } of measured) {
        applyMeasuredHeight(el, state, item, height);
    }
}

// 图片下载完才露出真实高度（站点没给比例的情况）：只把同列后面的格子跟着挪，前面的和另一列都不动
function applyMeasuredHeight(el, state, item, height = item.offsetHeight) {
    const placed = state.placed.get(item);
    if (!placed) return;
    const delta = height - placed.height;
    if (Math.abs(delta) < 1) return;

    placed.height = height;
    for (const [other, position] of state.placed) {
        if (position.col !== placed.col || position.top <= placed.top) continue;
        position.top += delta;
        other.style.setProperty('--pg-y', `${position.top}px`);
    }
    state.heights[placed.col] += delta;
    syncHeight(el, state);
}

const resizeObserver = new ResizeObserver(entries => {
    for (const { target } of entries) {
        const container = target.closest(`[${GRID_ATTR}]`);
        const state = container && states.get(container);
        if (state) queueMeasuredHeight(container, target);
    }
});

// 兜底比例只是占位：图片解码后换成真实比例，高度变化交给 applyMeasuredHeight，仍只挪同列后面的格子
function refineRatio(el, item) {
    if (!item.hasAttribute(GUESS_ATTR)) return;
    const image = item.querySelector('img');
    if (!image || !image.naturalWidth || !image.naturalHeight) return;
    item.removeAttribute(GUESS_ATTR);
    item.style.setProperty('--pg-ratio', String(image.naturalWidth / image.naturalHeight));
    const state = states.get(el);
    if (state) queueMeasuredHeight(el, item);
}

// 容器宽度变了（滚动条出现、旋转、窗口缩放）列宽就变了，只能整体重排
const containerObserver = new ResizeObserver(entries => {
    for (const { target } of entries) layout(target);
});

// 无限滚动会不断追加格子：追加多少就只排多少，已有格子不动
function observeContainer(el) {
    // 已接管过就不再重复挂监听，重跑初始化时只补布局
    if (containerCleanups.has(el)) {
        layout(el);
        return;
    }
    activeContainers.add(el);
    const childObserver = new MutationObserver(() => layout(el));
    childObserver.observe(el, { childList: true });
    containerObserver.observe(el);
    // 图片懒加载，解码完成才知道真实比例；capture 才能收到不冒泡的 load
    const onLoad = event => {
        const image = event.target;
        if (!(image instanceof HTMLImageElement)) return;
        const item = image.closest(`[${GRID_ATTR}] > *`);
        if (item) refineRatio(el, item);
    };
    el.addEventListener('load', onLoad, true);
    containerCleanups.set(el, { childObserver, onLoad });
    layout(el);
}

let resizeTimer = null;
let resizeHandler = null;
let styleElement = null;
let removalObserver = null;

function relayoutAll() {
    document.querySelectorAll(`[${GRID_ATTR}]`).forEach(el => layout(el));
}

// 把单个图库的布局交还站点：断开它的观察与监听，清掉接管标记和写进去的定位变量
function release(el) {
    activeContainers.delete(el);
    pendingHeights.delete(el);
    const tracked = containerCleanups.get(el);
    if (tracked) {
        tracked.childObserver.disconnect();
        el.removeEventListener('load', tracked.onLoad, true);
        containerCleanups.delete(el);
    }
    containerObserver.unobserve(el);
    const state = states.get(el);
    if (state) {
        for (const item of state.placed.keys()) resizeObserver.unobserve(item);
        states.delete(el);
    }
    el.removeAttribute(GRID_ATTR);
    el.style.removeProperty('--pg-height');
    for (const item of el.children) {
        for (const name of ['--pg-x', '--pg-y', '--pg-w', '--pg-ratio']) item.style.removeProperty(name);
        item.removeAttribute(GUESS_ATTR);
    }
}

// 热更新或重复注入时把全部图库交还站点
function teardown() {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
    clearTimeout(resizeTimer);
    resizeTimer = null;
    if (heightFrame !== null) {
        cancelAnimationFrame(heightFrame);
        heightFrame = null;
    }
    pendingHeights.clear();
    // 用 activeContainers 而不是 querySelectorAll：路由切换后已脱离 DOM 的图库也要断开
    for (const el of [...activeContainers]) release(el);
    activeContainers.clear();
    removalObserver?.disconnect();
    removalObserver = null;
    containerObserver.disconnect();
    resizeObserver.disconnect();

    styleElement?.remove();
    styleElement = null;
    // 丢弃装箱状态，下次初始化按当前 DOM 重新算
    states = new WeakMap();
}

export const manifest = { id: 'photoGrid', order: 70, init: initPhotoGridHandler };

export default function initPhotoGridHandler() {
    if (isExcludedHost()) return;

    const style = document.createElement('style');
    style.textContent = STYLE_TEXT;
    (document.head || document.documentElement).appendChild(style);
    styleElement = style;

    // 客户端路由会整块移除图库，但 ResizeObserver / MutationObserver 仍持有它。
    // 只在移除后仍 isConnected === false 时释放，避免「先移除再插回」的节点被误拆
    removalObserver = new MutationObserver(records => {
        const removed = new Set();
        for (const record of records) {
            for (const node of record.removedNodes) {
                if (node.nodeType !== 1) continue;
                for (const el of activeContainers) {
                    if (!el.isConnected && (node === el || node.contains(el))) removed.add(el);
                }
            }
        }
        for (const el of removed) release(el);
    });
    removalObserver.observe(document.documentElement, { childList: true, subtree: true });

    new ElementTracker().trackStructure(isGalleryContainer, observeContainer, GALLERY_SELECTOR);

    resizeHandler = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(relayoutAll, 150);
    };
    window.addEventListener('resize', resizeHandler);

    return teardown;
}
