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

## 从外站带入提示词

在脚本支持的其它站点（imagefree 自身除外）选中文字，选区右下会浮现「Imagefree 生成图片」按钮，点击后在后台新标签页打开生成器并自动填入这段文字。

- 入口在 `src/handlers/selectionToImagefree.js`：`selectionchange` 停顿 180ms 后按选区矩形定位按钮；点按钮以外的位置、滚动或窗口缩放都会收起。
- 后台标签用 `GM_openInTab(url, { active: false })`（`@grant GM_openInTab`）；没有脚本管理器环境时退回 `window.open`，此时由浏览器决定是否切到新标签。
- 选中文字最多带 5000 字（与站点分享提示词的上限一致），编码与链接格式由 `src/core/imagefreePrompt.js` 提供。
- 提示词放在 hash（`#nsfw_prompt=<base64url>`）而不是 query：不会发给服务器，长文本不受请求行长度限制，也不与站点自己的 `?prompts=<hash>` 分享链接冲突；base64url 比 percent-encoding 短，中文不会把 URL 撑得很大。
- imagefree 页面读取 hash 后等 `#prompt` 出现再写入，并派发 `input` 让提示词框随内容长高；站点已从分享链接回填时不覆盖；填完用 `history.replaceState` 去掉 hash，刷新不会重复填入。
