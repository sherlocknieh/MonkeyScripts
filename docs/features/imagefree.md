# Imagefree 生成器增强

`src/handlers/imagefree.js`，只处理 `imagefree.org` 及子域。

## 提示词输入框随内容长高

站点把 `#prompt` 的初始高度写成内联 `height: 82px`，长提示词只能在框内滚动。脚本在 `input`/`change` 时按 `scrollHeight` 重算高度：

- 最小 82px，保持站点原样；
- 最大 320px，超过后改为框内滚动，避免把生成按钮推出屏幕；
- 先设 `height: auto` 再测量，内容删短时高度能缩回去；
- 分享链接回填提示词时页面直接改 `value`、不触发 `input`，绑定时额外量一次。

## 预览框按图片比例撑开

站点预览容器 `#preview-container` 固定 `aspect-square`，图片 `#generated-image` 用 `object-cover`，非方形结果会被裁掉边缘。脚本在图片 `load` 后：

- 用 `naturalWidth / naturalHeight` 写容器的内联 `aspect-ratio`（内联样式覆盖 Tailwind 的 `aspect-square`）；
- 图片改 `object-fit: contain`、`height: auto`，完整显示且与容器高度一致。

脚本注入时图片可能已加载完成，因此 `img.complete` 时立即应用一次。

## 清理

- 元素到清理函数的映射在 handler 模块内维护，`ElementTracker` 的回调重复触发也只绑一次。
- 清理时移除监听并还原输入框、容器、图片被改过的内联样式。

## 从 Venice 代码块带入提示词

Venice 代码块上的「Imagefree」/「一键打开全部代码」按钮会在后台标签打开 `imagefree.org/zh/#nsfw_prompt=<base64url>`（入口见 `docs/features/venice.md`）。本页只负责接收：

- 编码与链接格式由 `src/core/imagefreePrompt.js` 提供：hash 值支持 base64url（脚本生成的链接，更短）和纯文本（如 `#nsfw_prompt=你好`，浏览器会把中文/空格 percent-encode）。读取时先按 base64url 解，解不出可读文本再 `decodeURIComponent`；因此形如 `TWFu` 的纯文本会被当作 base64 解成 `Man`。
- 提示词放在 hash 而不是 query，不会发给服务器，长文本不受请求行长度限制，也不与站点自己的 `?prompts=<hash>` 分享链接冲突；base64url 比 percent-encoding 短，中文不会把 URL 撑得很大。
- imagefree 页面读取 hash 后等 `#prompt` 出现再写入，并派发 `input` 让提示词框随内容长高；站点已从分享链接回填时不覆盖。hash 保留在地址栏，刷新或重新打开链接都会重新带入。
- 带提示词打开时会把图片预览区 `#preview-container` 用 `scrollIntoView({ behavior: 'smooth', block: 'center' })` 滚到视野中央；预览区缺失时退回 `#generate-btn`，目标比输入框晚出现时等它出现再滚。直接访问不带 hash 的页面不受影响。
