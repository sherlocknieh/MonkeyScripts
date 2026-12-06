---
audience: [developer, agent]
---

# Raindrop.io 触屏书签管理

`src/handlers/raindrop.js`，只处理 `app.raindrop.io`，且只在 `(hover: none), (pointer: coarse), (max-width: 767px)` 命中时注入一段 `<style>`。桌面宽屏连样式都不插。

## 为什么要做

站点的书签管理入口全绑在悬停上：

- `.element-DxJD:hover .actions-iba3 { display: grid }` — 卡片操作栏（直接打开、新标签页、预览、Web 预览、复制链接、询问 AI、收藏、标签、编辑、删除）。
- `.token-IUgz:hover .close-kBsL` — 编辑页标签块的删除叉。

触屏没有悬停态，点卡片只会走铺满整卡的 `.permalink-Wc76` 链接跳走。

## 为什么不用 JS 把按钮塞进 `.about-X3Q4`

塞得进去，但活不下来：`.about-X3Q4` 的子节点是 React 渲染的，卡片重新渲染时整块内容被重建，插入的元素跟着消失。实测（15 张卡片、切一次视图）：

| 时机 | `.about-X3Q4` 里的注入行 |
| --- | --- |
| 插入后 | 15 |
| 切换视图后 | 0 |
| 控制台 | 无报错，只是静默消失 |

要维持住就得给每张卡挂 `MutationObserver` + `requestAnimationFrame` 反复补插，既有闪烁也和虚拟列表回收赛跑。所以放弃插入，改成只动样式。

## 做法：把操作栏改成内容流里的一行

`.actions-iba3` 本来就是卡片的子节点，只是被站点绝对定位到右上角、且只在悬停时 `display: grid`。脚本把它改成 `position: relative`，它就回到卡片的内容流：

- 列表/标题视图：卡片是 `grid`（`auto 1fr`），`grid-column: 2` 让它落到文字列下方。
- 瀑布流/卡片视图：卡片是 `flex` 列，它自然排在 `.about-X3Q4` 之后。
- 结果：按钮就在文字块正下方，卡片高度按内容自然增长，不需要给 `about` 加底部内边距。

```css
.element-DxJD .actions-iba3 {
    position: relative;
    inset: auto;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    grid-column: 2;
    margin: 2px 0 6px;
    padding-inline-start: calc(var(--padding-medium) - var(--padding-mini));
}
```

- 显示哪几个按钮由账号设置决定：站点用 `.button-<name> [data-button="<name>"] { display: grid }` 控制，未启用的仍是 `display: none`。脚本不写死清单（当前账号是 新标签页 / 编辑 / 删除）。
- 按钮是站点原生节点，跳转、确认弹窗、拖拽都走站点自己的逻辑。
- 极窄屏（卡片只有 ~120px，如 293 CSS 宽的 Pixel）三个按钮一行放不下：操作栏用 `flex-wrap` 换到第二行，而不是被卡片的 `overflow: clip` 裁掉。
- `z-index: 1` 保证按钮压在铺满卡片的 `.permalink-Wc76` 之上；站点选择模式的 `.selectModeEnabled-RiCw .actions-iba3 { display: none !important }` 优先级更高，选择模式自动让位。
- 编辑页把 `.close-kBsL` 常显、`.icon-IS5D` 隐藏，触屏才能删标签。

## 选择器契约

站点 class 是构建产物，改版时先核对：

| 契约 | 用途 |
| --- | --- |
| `article.element-DxJD` | 书签卡片/列表行（`grid` 或 `flex` 两种布局） |
| `.actions-iba3` | 操作栏容器（`position/top/right/display` 都要覆盖） |
| `.about-X3Q4` | 文字块，操作栏在流里排在它之后 |
| `.selectModeEnabled-RiCw` | 选择模式标记 |
| `.token-IUgz` / `.close-kBsL` / `.icon-IS5D` | 标签块及其删除叉 |
| `[data-rbd-drag-handle-draggable-id]` | 侧栏收藏夹行（rbd 拖拽把手），长按拖拽只认它 |
| `.superLink-lGgz` | 铺满整行的透明 `<a>` 点击覆盖层；真实触摸落点，不能当交互控件排除 |
| `.expand-Wpo0` | 收藏夹行的展开箭头，触发站点自己的展开/收起 |
| `collapsed-*` / `expanded-*` | 行有子收藏夹时的状态类；只有这种行才把选中后的点击改成展开 |
| `[data-rbd-draggable-id][style*="position: fixed"]` | rbd 抬起后的拖拽克隆，用来判断已进入 `DRAGGING` |

## 侧栏收藏夹长按拖拽的抖动容错

收藏夹的排序/嵌套由站点自带的 react-beautiful-dnd（rbd）触摸传感器驱动：`touchstart` 后等 120ms 进入 `DRAGGING`，但**等待期间收到任意一次 `touchmove` 就按「用户想滚动」取消**。手机上手指几乎不可能 120ms 一动不动，实测 60ms 时抖 3px 就再也拖不起来。

脚本不改 rbd，也不接管拖拽，只补这一段等待窗口：

- 触摸起点在收藏夹行上（包括铺满整行的 `<a class="superLink">` 覆盖层）时记下起点；行内的 `⋯` 菜单、表单控件、可编辑元素仍走普通触摸。rbd 自己只拦表单/媒体元素，不拦 `<a>`；真实手指基本都落在覆盖层上，把它当交互控件排除会让整段拖拽增强完全不生效。
- 等待窗口内累计位移 ≤ 8px：在 `document` 捕获阶段 `stopPropagation()` 掉 `touchmove`，rbd 收不到取消信号，它自己的 120ms 定时器照常把行抬起来。
- **不调用 `preventDefault`**：是否开始原生滚动仍由浏览器判断，侧栏的正常滚动不受影响。
- 位移 > 8px：视为确实要滚动，立即放行，rbd 照常取消。
- 已经抬起（出现 `position: fixed` 的拖拽克隆）或等待超过 250ms：放行，后续移动交给 rbd 跟手；250ms 是克隆判断失效时的兜底。
- 多指触摸、`touchend`、`touchcancel` 都会清空等待状态。
- 触屏下给行加 `-webkit-touch-callout: none; user-select: none`，避免 iOS 长按弹出文字选择/系统菜单。

监听与样式都只在 `(hover: none), (pointer: coarse), (max-width: 767px)` 命中时挂上，桌面宽屏不安装。

### 虚拟列表抬起后事件目标被移除

收藏夹树是 rbd 的虚拟列表：长按抬起时它会把原行节点替换成拖拽克隆，原节点脱离文档。浏览器后续的 `touchmove` / `touchend` 仍以原节点为目标，事件不再冒泡到 `window`，rbd 挂在 `window` 上的监听收不到，表现为「第一次长按抬不起来」。

脚本在 `touchstart` 时给实际触摸目标挂 `touchmove` / `touchend` / `touchcancel`（`passive: false`）：

- 事件触发时目标还在文档里：正常冒泡，rbd 自己收得到，脚本不重复转发。
- 目标已被移除：先确认确实出现了拖拽克隆（`position: fixed`），再 `preventDefault()` 并把事件转发到 `document`（会继续冒泡到页面 `window`），rbd 的 `window` 监听继续收到移动/结束信号；转发时阻止原生滚动和拖拽后的 click。节点只是因列表重渲染被替换、并没有真正拖拽时，不转发也不吞点击。
- 转发事件带 `nsfwRdForwarded` 标记，脚本自己的捕获监听会跳过它，避免重复处理。
- `touchend` / `touchcancel` 或下一次落在收藏夹行上的 `touchstart` 时清掉桥接，避免残留监听。

### 拖拽时冻结侧栏滚动

rbd 在指针进入滚动容器边缘 25% 后会自动滚动，并且会随时间加速（实测 800ms 滚了 200+ px）。手机侧栏可视高度小，拖到边缘时列表容易被带着跑，落点很难控制；虚拟列表在滚动中还会回收行。

脚本在触摸收藏夹行时给最近的滚动容器（`.tree-iRkm`）挂一个 `scroll` 监听，把 `scrollTop` 钉回触摸开始时的位置：

- 长按拖拽期间列表不再自动滚动，落点稳定。
- 手指位移超过 8px 视为滚动意图，立刻移除监听，原生滚动照常接管。
- `touchend` / `touchcancel` / 清理时移除监听。
- 要拖到屏幕外的位置，先滚动到目标附近再开始拖；拖拽过程中不再自动滚动。

监听只在触屏/窄屏媒体查询下安装，桌面宽屏不装。

### 选中收藏夹后点图标/标题展开

侧栏行表面是一层铺满整行的透明 `<a class="superLink">`，正常点击是导航。脚本在触屏/窄屏下拦截**当前已选中的收藏夹**在行表面的点击：

- 用行内 `<a href>` 的 `pathname` 与 `location.pathname` 判断是否选中；只有选中的行才改行为。
- 行内有 `collapsed-` / `expanded-` 状态（说明有子收藏夹）且存在 `.expand-Wpo0` 时，阻止导航，并模拟完整的 `mousedown` → `mouseup` → `click` 去触发站点自己的展开/收起。
- `⋯` 菜单、表单控件、没有子收藏夹的行不拦截，保持原导航。
- 站点的展开箭头不响应裸 `click()`，所以必须补 mousedown/mouseup；模拟的 mousedown 在 `document` 冒泡阶段截住，避免继续冒泡到 `window` 触发 rbd 的鼠标拖拽。
- 桌面宽屏不安装（整个 handler 只在触屏/窄屏启用）。

## 已知取舍

- `grid-column: 2` 依赖列表视图是两列（`auto 1fr`）。站点若改成单列网格，会多出一个隐式列，需要换定位方式。
- 按钮左对齐文字列但带 `calc(padding-medium - padding-mini)` 的缩进，列表视图下比正文右移约 8px。
- 站点自己的悬停态在触屏上仍可能「粘住」一次，脚本不干预。
- 抖动容错依赖 rbd 抬起后克隆带 `position: fixed` 这一实现；rbd 若改成纯 `transform` 克隆，会退回到 250ms 超时放行，拖拽仍能开始，只是等待窗口内的容错变短。

## 侧栏曾经「两列只剩数字」

手机（约 293 CSS 宽）打开抽屉时收藏夹树被挤成两列、只剩数量，**不是本 handler 造成的**：`photoGrid.js` 把它当图库接管了（每行都有图标 `<img>`，行又都是内联绝对定位）。`hasThumbnail()` 现在先看图片的**渲染尺寸**（48px 下限），只有图片还没排版成 0×0 时才看 `naturalWidth`——收藏夹图标显示 20px 左右、原图却有 128/256px，早先并列判断 `naturalWidth` 时仍会误判。细节见 `docs/known-issues.md`。排查这类「某块布局突然被排成两列」时，先看元素有没有 `data-photo-grid` 和 `--pg-*` 内联变量。

## 验证

400px 宽（DevTools 设备模拟或真机）打开 https://app.raindrop.io/my/-1 。注意 raindrop 的 CSP 会拦掉 `npm run dev` 的 localhost 注入，看不到效果时先按 `docs/known-issues.md` 的「CSP 拦掉 localhost 注入」换调试方式；桌面宽度下 handler 本来就不注入样式。

1. 列表、卡片、瀑布流三种视图下，每张卡片的文字块下方常显 新标签页 / 编辑 / 删除，卡片高度随之增长，没有大片空白。
2. 点「编辑」进入编辑页；点「删除」走站点自己的逻辑。
3. 进入选择模式，三个按钮消失。
4. 标签编辑页的标签块带 ✕。
5. 窗口拉宽到 768px 以上：`style[data-nsfw-rd]` 为 0，操作栏恢复绝对定位与悬停显示。
6. 安卓 UA / 真机：手指按在收藏夹行中间（覆盖层上）长按约 0.2s 后出现拖拽克隆，按住时手指抖动 3–5px 不会取消；拖到另一行可排序或嵌套。必须用真实触摸验证，DevTools 里对内部节点派发合成事件会绕过覆盖层，测不出问题。
7. 快速上下滑动侧栏仍正常滚动，不会误触拖拽。
8. 点行尾 `⋯` 仍打开菜单，不进入拖拽。
9. 长按拖到侧栏顶部/底部边缘：列表不再自己滚动，落点稳定；先滚动到目标附近再拖可以跨屏排序。
10. 选中一个有子收藏夹的收藏夹，再次点它的图标/标题区域：展开/收起，URL 不变；点未选中的行仍然导航；点 `⋯` 仍打开菜单；没有子收藏夹的选中行仍然导航。
