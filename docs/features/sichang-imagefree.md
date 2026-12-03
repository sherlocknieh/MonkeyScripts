# 思畅 AI：回答操作栏打开 Imagefree

所属站点见 [sichang.md](./sichang.md)。

每条回答操作栏（以官方「复制消息」按钮为锚点定位消息）最末尾追加一个外链图标按钮（排在「生成图片」之后），把回答送到 imagefree 生成器：

- 正文从消息组元素的 React fiber 上取 `message.content`（Markdown 源文本），按钮本身没有 message props；用户消息不加按钮。
- 正文里有围栏代码块（` ``` `）时，逐个代码块各打开一个后台 imagefree 标签；没有代码块时只把正文当提示词。
- 每个提示词裁到 5000 字，用 `src/core/imagefreePrompt.js` 编码进 URL hash，经 `openInBackground()` 在后台标签打开。
- 按钮外壳复制官方「复制消息」按钮，尺寸、hover 与主题跟随站点；`ensureButtons` 幂等，React 重绘后自动补回。
