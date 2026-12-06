---
audience: [developer, agent]
---

# 功能总览

按站点列出脚本当前能力；实现细节见各功能文档，文件职责见 [architecture.md](../architecture.md)。

## 通用

- 所有受支持站点上的 `<video>`：音量 50%、取消静音；浏览器拦下有生自动播放时先静音播放，首次可信手势再解除；站点在事件里重新静音时用微任务补回。机制见 [video-autoplay-unmute.md](../logic/video-autoplay-unmute.md)。
- 图库站点窄屏两列：按结构特征识别图库，不登记站点或容器；CreatePorn / CreateAIAsian 整体不接管；站点自己已排成两列或使用虚拟列表时交还。机制见 [photo-grid-virtual-list.md](../logic/photo-grid-virtual-list.md)。

## PornHub（`*.pornhub.com`）

- 跳过年龄验证、替换标签栏图标、显示原始标题、取消 GIF 静音、补 GIF 链接、Video/GIF 搜索页互跳、切后台不暂停播放。

## GreasyFork / SleazyFork

- 两个站点页面互链。

## Musedam（`musedam.cc`）

- 视频自动播放（通用 `<video>` 增强的一部分）。

## Tekjam（`www.tekjam.com/album/*`）

- 相册页恢复移动端视图切换；图片响应式多列瀑布流，Large photos 保持单列。

## Imagefree（`imagefree.org` 及子域）

- 提示词框随内容长高（82–320px）、预览按图片原比例完整显示、标签栏显示生成中/成功/失败状态、支持从外站链接带入提示词。详见 [imagefree.md](./imagefree.md)。

## CreatePorn / CreateAIAsian（`*.createporn.com`、`*.createaiasian.com`）

- 创建页的分类栏首次出现时自动折叠，按分类头结构识别，不依赖多语言文案。详见 [createporn.md](./createporn.md)。
- 图库窄屏两列在这两个域名下不接管，保留站点自身排版。

## Venice / Grok（`venice.ai`、`grok.com`）

- 回答操作栏加 Imagefree 按钮：该回答的全部代码块各开一个后台 Imagefree 标签，没有代码块时用回答正文。详见 [chat-imagefree.md](./chat-imagefree.md)。

## 思畅 AI（`sichang.xyz`）

- 接管官方「朗读」：按句分段请求、边下边播，官方播放器不出声；支持实时暂停/继续/跳转、已下载音频倍速、分段试听与单段/整条重生成。
- 输入区语音面板：读取官方输入框文字合成、记录最近结果、试听与下载 WAV、面板折叠。
- 会话增强：单条消息删除、会话克隆/合并、消息级 fork、手动添加提问/回答、在指定消息下方插入。
- 信息增强：生成图片的真实提示词、全部图片建议与分支模型、积分余额与模型消耗、官方 TTS 默认音色/语速。
- Imagefree：回答操作栏一键把代码块（没有代码时用回答正文）在后台打开到 Imagefree 生成器。
- 详情见 [sichang.md](./sichang.md)。

## Raindrop.io（`app.raindrop.io`）

- 触屏下把书签操作栏从右上角悬浮改为卡片内一行，标签删除叉常显；给侧栏收藏夹的 rbd 长按拖拽补抖动容错、虚拟列表触摸事件转发与拖拽时的滚动冻结。只在触屏/窄屏启用。详见 [raindrop.md](./raindrop.md)。

## 其余站点

- Elite Babes、Hot Naked Women、HD Porn Pictures、PornPics 等由通用图库增强处理（命中结构特征时）；NSFW.xxx、rule34、Anacams 帖子页等默认只走通用 `<video>` 增强。
