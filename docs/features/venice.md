# Venice 代码块增强

`src/handlers/venice.js`，只处理 `venice.ai` 及子域（当前 `@match` 为 `https://venice.ai/*`）。

## 代码块加「Imagefree」按钮

Venice 回复里的代码块结构是 `div.codeblock > .code-block-header > [role="group"] > button`，头部自带 Copy code 和下载按钮。脚本在同一个按钮组末尾追加「Imagefree」按钮：

- 按钮的 `class` 复制自同组第一个带文字（Copy code）的按钮，跟随站点的按钮尺寸、hover 和暗色主题；站点改版导致结构变化时只需调整 `CODEBLOCK_SELECTOR` / `HEADER_SELECTOR`。
- 点击时取 `pre code` 的 `textContent`（没有则取 `pre`），裁到 5000 字，用 `src/core/openInBackground.js` 在后台标签打开 `https://imagefree.org/zh/#nsfw_prompt=<base64url>`。
- 代码块与头部可能分两次插入，`decorate` 对同一个代码块幂等，两处 tracker 回调重复触发也只会加一个按钮。
- 清理时移除按钮与点击监听。

## 回答操作栏一键打开全部代码

每条回答底部的 `.minds-chat-message-actions` 里有一排图标按钮（复制、重新生成、编辑、删除、文本详细信息）。脚本在其末尾追加一个外链图标按钮：

- 点击时从按钮所在的 `.assistant` 消息里收集所有 `div.codeblock`，逐个取代码文本（各裁到 5000 字），每个代码块调用一次 `openInBackground()`，即一次性打开多条后台 imagefree 标签。
- 图标按钮的 `class` 复制自操作栏第一个按钮，尺寸、hover 与主题跟随站点。
- 用户消息的操作栏、以及没有代码块的回答不加按钮；`decorateActions` 幂等，tracker 重复回调也只加一个。
- 无脚本管理器时回退 `window.open`，浏览器可能只放行第一个后台标签。

## 与选区入口的关系

同一页面上仍可用「选中文字 → Imagefree」；代码块按钮解决整段生成好的提示词一键带走，不需要先手动全选。
