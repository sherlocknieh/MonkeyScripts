---
audience: [developer, agent]
---

# Raindrop.io 触屏书签管理

`src/handlers/raindrop.js`，只处理 `app.raindrop.io`，且只在 `(hover: none), (pointer: coarse)` 命中时启用。桌面端不注入任何节点、样式或监听。

## 为什么要做

站点的书签管理入口全部绑在悬停上：

- `.element-DxJD:hover .actions-iba3 { display: grid }` — 卡片操作栏（直接打开、新标签页、预览、Web 预览、复制链接、询问 AI、收藏、标签、编辑、删除）。
- `.token-IUgz:hover .close-kBsL` — 编辑页标签块的删除叉。
- `.button-select .element-DxJD:hover .select-BIuO { display: flex }` — 批量选择框（另有一条 `.selectModeEnabled-RiCw .select-BIuO { display: flex !important }`，进入选择模式后本来就能点，未处理）。

触屏没有稳定的悬停态：点卡片只会走铺满整卡的 `.permalink-Wc76` 链接跳走，操作栏永远不出现。脚本按移动端 App 的样子补一个常显「…」。

## 行为

- 每张卡片右上角注入 `.nsfw-rd-more`（36×36 圆点按钮，`z-index: 3` 压在 permalink 之上）。
- 点击后把该卡片 `.actions-iba3` 的子项镜像成底部面板：`A` 复制 `href` 与 `target`；`div[role=button]`（复制链接 / 收藏 / 删除）转发一次真实 `control.click()`，站点的 React 处理器照常执行，脚本不重写业务逻辑。
- 面板点空白、按 Esc、或选中任一项后关闭；打开期间给 `html` 加 `nsfw-rd-lock` 锁滚动。
- 列表行与瀑布流卡片用缩略图占卡片宽度的比例区分：`.wrap-Qx8h` 宽度小于卡片 55% 判为列表行，按钮贴右居中，否则贴右上角。
- 选择模式（卡片带 `.selectModeEnabled-RiCw`）下按钮隐藏，交给站点自己的选择框。
- 标签编辑页把 `.close-kBsL` 改成常显、`.icon-IS5D` 隐藏，让触屏能删标签。

## 选择器与失效点

都集中在文件顶部的 `SELECTORS` / `LABELS`，站点 class 是构建产物，改版时先核对：

| 契约 | 用途 |
| --- | --- |
| `article.element-DxJD` | 书签卡片/列表行 |
| `.actions-iba3` | 操作栏容器，镜像的数据源 |
| `.wrap-Qx8h` | 缩略图容器，用于判定列表/瀑布流 |
| `.title-yyxF` | 卡片标题，面板顶部提示 |
| `.selectModeEnabled-RiCw` | 选择模式标记 |
| `.token-IUgz` / `.close-kBsL` / `.icon-IS5D` | 标签块及其删除叉 |

操作项文案优先取 `data-button` 对应的 `LABELS`，未登记的按钮回退到站点自己的 `title` 或文本，站点新增按钮不会消失。

## 已知取舍

- 面板里的「删除」与站点原按钮行为一致：普通列表是移进废纸篓，废纸篓页是**永久删除且不弹确认**。脚本不额外加确认，避免和站点自己的确认流程叠加。
- 卡片被虚拟列表回收重建时由 `ElementTracker` 重新注入；`ElementTracker` 的 `seen` 集合跨启用周期保留，因此重复启用时先手动补一遍已存在的卡片，再挂 `track`。
- 悬停态在触屏上仍可能被「粘住」一次（点完卡片后操作栏短暂出现），脚本不干预，避免和站点状态打架。

## 验证

在 390px 触屏（DevTools 设备模拟或真机）打开 https://app.raindrop.io/my/-1 ：

1. 每张卡片右上角有「…」，列表视图时贴右居中。
2. 点「…」弹出底部面板，10 个操作都在，图标与文案正常。
3. 点「标签」「编辑」跳到对应页面；点「新标签页」新开一个标签。
4. 点空白关闭面板，页面滚动被锁住后又恢复。
5. 桌面窗口（能悬停）刷新后，页面里没有 `.nsfw-rd-more` 与本脚本的 `<style>`。
