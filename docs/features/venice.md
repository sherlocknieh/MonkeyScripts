# Venice 代码块增强

`src/handlers/venice.js`，只处理 `venice.ai` 及子域（当前 `@match` 为 `https://venice.ai/*`）。

## 代码块加「Imagefree」按钮

Venice 回复里的代码块结构是 `div.codeblock > .code-block-header > [role="group"] > button`，头部自带 Copy code 和下载按钮。脚本在同一个按钮组末尾追加「Imagefree」按钮：

- 按钮的 `class` 复制自同组第一个带文字（Copy code）的按钮，跟随站点的按钮尺寸、hover 和暗色主题；站点改版导致结构变化时只需调整 `CODEBLOCK_SELECTOR` / `HEADER_SELECTOR`。
- 点击时取 `pre code` 的 `textContent`（没有则取 `pre`），裁到 5000 字，用 `src/core/openInBackground.js` 在后台标签打开 `https://imagefree.org/zh/#nsfw_prompt=<base64url>`。
- 代码块与头部可能分两次插入，`decorate` 对同一个代码块幂等，两处 tracker 回调重复触发也只会加一个按钮。
- 清理时移除按钮与点击监听。

## 与选区入口的关系

同一页面上仍可用「选中文字 → Imagefree」；代码块按钮解决整段生成好的提示词一键带走，不需要先手动全选。
