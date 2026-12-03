# 聊天回答打开 Imagefree

`src/handlers/chatImagefree.js`，Venice 与 Grok 共用同一套实现，按域名选站点契约（`SITE_CONFIGS`）。当前覆盖 `venice.ai`、`grok.com` 及子域。

## 行为

每条回答底部的官方操作栏末尾追加一个外链图标按钮：

- 点击时从按钮所在回答里收集所有代码块，逐个取代码文本（各裁到 5000 字），每个代码块调用一次 `openInBackground()`，即一次性打开多条后台 imagefree 标签。
- 回答里没有代码块时，克隆回答容器并剔除操作栏、按钮、图标后取正文（裁到 5000 字）当提示词，只打开一个后台 imagefree 标签。
- 图标按钮的 `class` 复制自操作栏第一个按钮，尺寸、hover 与主题跟随站点；Grok 还会复制 `data-icon-button`，让按钮走站点的图标按钮样式。
- 只处理回答消息：用户消息的操作栏找不到对应的回答容器，不会加按钮。
- 幂等以 DOM 上是否已有按钮为准（不是记录元素），站点重绘把按钮删掉后，下一次 tracker 回调会补回。
- 回答内容在点击时才按当前 DOM 读取；Grok 的虚拟列表会复用行节点，缓存内容会把旧回答发出去。
- 无脚本管理器时回退 `window.open`，浏览器可能只放行第一个后台标签。

## 站点契约

| 项 | Venice | Grok |
| --- | --- | --- |
| 操作栏 `actions` | `.minds-chat-message-actions` | `[data-testid="response-footer-actions"]` |
| 回答容器 `message` | `.assistant` | `[id^="response-"]`（操作栏的父层，`id="response-<uuid>"`） |
| 按钮插入容器 `bar` | 操作栏本身 | 操作栏内的 `[role="toolbar"]` |
| 代码块 `codeblocks` | `div.codeblock` | `[data-markdown-code]` |
| 代码文本 `code` | `pre code, pre` | `pre code, pre` |

Grok 的 class 是带哈希的原子类（`grok-xxxxxx`），每次发版都会变，因此选择器只认 `data-testid`、`role` 和 `id` 前缀，不写 class。

## 已知限制

- Grok 的操作栏在回答生成完成后才出现；生成中的回答没有按钮，属预期。
- 代码卡片本身带语言标签和「复制代码」按钮，取文本只读 `pre`，不会把标签文字算进提示词。
