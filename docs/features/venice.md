# Venice 回答增强

`src/handlers/venice.js`，只处理 `venice.ai` 及子域（当前 `@match` 为 `https://venice.ai/*`）。

## 回答操作栏打开 Imagefree

每条回答底部的 `.minds-chat-message-actions` 里有一排图标按钮（复制、重新生成、编辑、删除、文本详细信息）。脚本在其末尾追加一个外链图标按钮：

- 点击时从按钮所在的 `.assistant` 消息里收集所有 `div.codeblock`，逐个取代码文本（各裁到 5000 字），每个代码块调用一次 `openInBackground()`，即一次性打开多条后台 imagefree 标签。
- 回答里没有代码块时，克隆消息并剔除操作栏、按钮、图标后取正文（裁到 5000 字）当提示词，只打开一个后台 imagefree 标签。
- 图标按钮的 `class` 复制自操作栏第一个按钮，尺寸、hover 与主题跟随站点。
- 只处理回答消息，用户消息的操作栏不加按钮；`decorateActions` 幂等，tracker 重复回调也只加一个。
- 无脚本管理器时回退 `window.open`，浏览器可能只放行第一个后台标签。
