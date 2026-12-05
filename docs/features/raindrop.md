---
audience: [developer, agent]
---

# Raindrop.io 触屏书签管理

`src/handlers/raindrop.js`，只处理 `app.raindrop.io`，且只在 `(hover: none), (pointer: coarse), (max-width: 767px)` 命中时注入样式。桌面端连 `<style>` 都不插。

## 为什么要做

站点的书签管理入口全部绑在悬停上：

- `.element-DxJD:hover .actions-iba3 { display: grid }` — 卡片操作栏（直接打开、新标签页、预览、Web 预览、复制链接、询问 AI、收藏、标签、编辑、删除）。
- `.token-IUgz:hover .close-kBsL` — 编辑页标签块的删除叉。

触屏没有悬停态，点卡片只会走铺满整卡的 `.permalink-Wc76` 链接跳走。

## 做法：只改样式，不动 DOM

`actions-iba3` 本来就是卡片子节点，`position: absolute` 且默认 `top/right: var(--padding-medium)`。脚本只把它从右上角挪到卡片右下角，并让 `.about-X3Q4` 在底部留出同等高度的内边距，按钮就落在文字块的最后一行下面：

```css
.element-DxJD .actions-iba3 { display: grid; top: auto; bottom: 6px; }
.element-DxJD .about-X3Q4 { padding-bottom: 42px; }
```

- 显示哪些按钮由站点自己的账号设置决定：`.button-<name> [data-button="<name>"] { display: grid }` 只对启用的按钮生效，其余是 `display: none`。脚本不写死按钮清单，用户改了设置就跟着变（当前账号是 新标签页 / 编辑 / 删除 三个）。
- 按钮仍是站点原生节点，点击、跳转、确认弹窗都走站点自己的逻辑，没有克隆、没有事件转发。
- 不往 React 管理的节点里插东西：早先版本在 `.about-X3Q4` 里注入克隆按钮，站点重新渲染时会与 React 的列表回收打架（视图菜单打不开），因此改成纯样式方案。
- 选择模式（`.selectModeEnabled-RiCw`）下站点会接管卡片，脚本让出 `.actions-iba3` 并把 `about` 的底部内边距还原。
- 编辑页把 `.close-kBsL` 常显、`.icon-IS5D` 隐藏，触屏才能删标签。

媒体查询同时覆盖窄屏，所以桌面窗口拖到 767px 以下也会得到同样的常显按钮；`matchMedia` 的 `change` 监听在环境切换时注入或撤销 `<style>`。

## 选择器契约

站点 class 是构建产物，改版时先核对：

| 契约 | 用途 |
| --- | --- |
| `article.element-DxJD` | 书签卡片/列表行 |
| `.actions-iba3` | 操作栏容器（`top/right` 定位） |
| `.about-X3Q4` | 文字块（标题/摘要/信息），底部留白 |
| `.selectModeEnabled-RiCw` | 选择模式标记 |
| `.token-IUgz` / `.close-kBsL` / `.icon-IS5D` | 标签块及其删除叉 |

## 已知取舍

- 每个卡片底部多了约 42px 空白（按钮高度 31px + 间距），列表视图因此比原来高；换来不遮挡标题、摘要和信息行。
- 按钮靠右对齐（继承站点的 `right: var(--padding-medium)`），与文字左对齐不同轴。
- 站点自己的悬停态在触屏上仍可能「粘住」一次，脚本不干预，避免和站点状态打架。

## 验证

390px 触屏（DevTools 设备模拟或真机）打开 https://app.raindrop.io/my/-1 ：

1. 每张卡片文字下方常显 新标签页 / 编辑 / 删除 三个按钮，不遮挡信息行。
2. 点「编辑」进入编辑页；「删除」走站点自己的逻辑。
3. 标签编辑页的标签块带 ✕，可直接删除。
4. 切到选择模式后三个按钮消失，退出后恢复。
5. 窗口拉宽到 768px 以上，页面里没有 `style[data-nsfw-rd]`，卡片恢复悬停才显示。
