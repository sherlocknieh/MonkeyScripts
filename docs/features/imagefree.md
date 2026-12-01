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
