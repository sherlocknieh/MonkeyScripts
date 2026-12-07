# 思畅 AI：回答中的多图排列

所属站点见 [sichang.md](./sichang.md)。

- 2026-12-08 需求：回答里多张 Markdown 图片优先水平排列；宽度不够时缩小图片，太窄时允许换行。
- Markdown 渲染器把每张图各放一个 `<p>`，`<img>` 是段落的唯一子元素。`add-bubble.js` 的 `markMediaRows()` 只在同一容器出现两张以上这样的段落时打标记：容器加 `data-sichang-media-row`，段落加 `data-sichang-media-cell`；单图不加标记，保持官方排版。
- `MEDIA_CSS` 对带标记的容器用 `display: flex; flex-wrap: wrap; column-gap: 8px`；图片段落 `flex: 1 1 0; min-width: 160px; max-width: 320px`，宽度够时等分当前行并随宽度缩小，单格窄于 160px 时换行；其它块用 `flex: 0 0 100%` 独占一行。
- 只写 `data-*` 属性，不移动官方节点；流式重绘后由已有的 MutationObserver → `scheduleEnsure()` 重新标记，旧容器的标记会被清掉。
- 官方附件图 `<a><img></a>`、图片与文字同段的情况不处理。
- 多图块的图片仍受 `max-height: 320px` 与 `object-fit: contain` 约束；单图仍是原来最多 320×320 的规则。
- 验证：打开含两张以上 Markdown 图片的回答，图片应在同一行等宽排开，总宽不超过气泡；只有一张图时排版不变。
