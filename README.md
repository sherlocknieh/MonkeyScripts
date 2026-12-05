# NSFW Tools

增强各种 NSFW 网站浏览体验的油猴脚本。

源码用 Vite 构建（原生 ES modules，无框架），产物为 `dist/nsfw-tools.user.js`。

## 功能

- 通用：`<video>` 音量设为 50% 并取消静音（浏览器禁止有声自动播放时先静音播放，首次交互后自动取消静音）；图库站点窄屏自动两列（CreatePorn / CreateAIAsian 保留站点自身排版，不接管）。
- **PornHub**：跳过年龄验证、替换标签栏图标、显示原始标题、取消 GIF 静音、补 GIF 链接、Video/GIF 搜索页互跳、切后台不暂停播放。
- **Musedam**：视频自动播放。
- **GreasyFork / SleazyFork**：两个站点页面互链。
- **Tekjam**：相册页恢复移动端视图切换；图片响应式多列瀑布流，Large photos 保持单列。
- **Imagefree**：提示词框随内容长高（82–320px）、预览按图片原比例完整显示、标签栏显示生成中/成功/失败状态、支持从外站链接带入提示词。
- **CreatePorn**：创建页的标签分类栏自动折叠。
- **Venice**：在回答操作栏加「Imagefree」按钮，把该回答的全部代码块逐个在后台打开到 Imagefree 生成器；回答没有代码时改用回答正文。
- **思畅 AI（`sichang.xyz`）**：
  - 接管官方「朗读」：按句分段请求、边下边播，官方播放器不出声；支持实时暂停/继续/跳转、已下载音频倍速、分段试听与单段/整条重生成。
  - 输入区语音面板：读取官方输入框文字合成、记录最近结果、试听与下载 WAV、面板折叠。
  - 会话增强：单条消息删除、会话克隆/合并、消息级 fork、手动添加提问/回答、在指定消息下方插入。
  - 信息增强：生成图片的真实提示词、全部图片建议与分支模型、积分余额与模型消耗、官方 TTS 默认音色/语速。
  - Imagefree：回答操作栏一键把代码块（没有代码时用回答正文）在后台打开到 Imagefree 生成器。

## 支持站点

[src/core/sites.js](./src/core/sites.js) 的 `MATCH_PATTERNS` 是唯一真源，当前覆盖 GreasyFork、SleazyFork、PornHub 及子域、Musedam、NSFW.xxx、rule34、Anacams 帖子页、Tekjam 相册页、Imagefree 及子域、Venice、思畅 AI、CreatePorn 及子域、Elite Babes、Hot Naked Women、HD Porn Pictures、PornPics。

## 安装

https://github.com/sherlocknieh/NSFW/raw/main/dist/nsfw-tools.user.js

## 开发

见 [docs/development.md](./docs/development.md)，代码定位见 [AGENTS.md](./AGENTS.md)。