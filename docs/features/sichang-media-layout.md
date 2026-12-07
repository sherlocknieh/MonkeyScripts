# 思畅 AI：回答中的多图排列

所属站点见 [sichang.md](./sichang.md)。

- 2026-12-08 需求：回答里多张 Markdown 图片优先水平排列；宽度不够时缩小图片保持一行（用户选择「不换行」）。
- Markdown 渲染器把每张图各放一个 `<p>`，`<img>` 是段落的唯一子元素；同块内出现两个以上这样的段落时才算多图。
- 实现在 `add-bubble.js` 的 `MEDIA_CSS`：给多图所在块加 `display: flex; flex-wrap: wrap; column-gap: 8px`；图片段落 `flex: 1 1 0; max-width: 320px` 等分当前行并随宽度缩小；其它块用 `flex: 0 0 100%` 独占一行，所以 `wrap` 只发生在块之间，图片本身不换行。
- 选择器写成 `:is(.chat-message-markdown, .chat-message-markdown *)`，段落直接挂在根上或包在内层容器里都能命中。
- 单图、官方附件图 `<a><img></a>`、图片与文字同段的情况不处理，保持原有排版。
- 多图块的图片仍受 `max-height: 320px` 与 `object-fit: contain` 约束，与单图上限一致；单图仍是原来最多 320×320 的规则。
- 验证：打开含两张以上 Markdown 图片的回答，图片应在同一行等宽排开，总宽不超过气泡；只有一张图时排版不变。
