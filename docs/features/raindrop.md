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

## 已知取舍

- `grid-column: 2` 依赖列表视图是两列（`auto 1fr`）。站点若改成单列网格，会多出一个隐式列，需要换定位方式。
- 按钮左对齐文字列但带 `calc(padding-medium - padding-mini)` 的缩进，列表视图下比正文右移约 8px。
- 站点自己的悬停态在触屏上仍可能「粘住」一次，脚本不干预。

## 侧栏曾经「两列只剩数字」

手机（约 293 CSS 宽）打开抽屉时收藏夹树被挤成两列、只剩数量，**不是本 handler 造成的**：`photoGrid.js` 把它当图库接管了（每行都有图标 `<img>`，行又都是内联绝对定位）。`hasThumbnail()` 加上 48px 缩略图下限后不再误判，细节见 `docs/known-issues.md`。排查这类「某块布局突然被排成两列」时，先看元素有没有 `data-photo-grid` 和 `--pg-*` 内联变量。

## 验证

400px 宽（DevTools 设备模拟或真机）打开 https://app.raindrop.io/my/-1 ：

1. 列表、卡片、瀑布流三种视图下，每张卡片的文字块下方常显 新标签页 / 编辑 / 删除，卡片高度随之增长，没有大片空白。
2. 点「编辑」进入编辑页；点「删除」走站点自己的逻辑。
3. 进入选择模式，三个按钮消失。
4. 标签编辑页的标签块带 ✕。
5. 窗口拉宽到 768px 以上：`style[data-nsfw-rd]` 为 0，操作栏恢复绝对定位与悬停显示。
