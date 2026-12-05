---
audience: [developer, agent]
---

# 视频自动取消静音：站点重静音与浏览器自动播放策略

对应代码：[video.js](../../src/handlers/video.js)。这份文档记录通用视频处理为什么会在 CreatePorn 的 GIF 页看起来「没有取消静音」，以及现在的补解静音机制和它的边界。

## 现象

CreatePorn 的 GIF 详情页（如 `/gif/<id>`）加载后视频自动播放，但仍然是静音状态；脚本的 `video` handler 已经设置过 `volume = 0.5` 和 `muted = false`。

## 根因

两件事叠加：

1. **站点在视频加载后主动静音。** CreatePorn 的播放器在 React 挂载和 `onLoadedData` 里都会写 `video.muted = true`。实测覆盖 `HTMLMediaElement.prototype.muted` 的 setter，能拿到两次调用：

   ```text
   at HTMLVideoElement.set [as muted]
   at https://www.createporn.com/_next/static/chunks/1363-....js:1:60245   // React 挂载
   at onLoadedData (https://www.createporn.com/_next/static/chunks/1363-....js:1:62765)
   ```

   `ElementTracker.track('video', ...)` 每个视频只回调一次，所以脚本最初写的 `muted = false` 会被后来的 `onLoadedData` 覆盖。

2. **浏览器的有声自动播放策略。** 直接页面加载、没有用户手势时，把正在静音自动播放的视频改成有声，Chrome/Edge 会按「被拦下的自动播放」处理并暂停视频。因此不能简单地在 `loadeddata` 里再写一次 `muted = false`，否则视频会停住。

## 现在的做法

`video.js` 的流程：

- **初次接触视频**：`tryUnmute()` 设音量、取消静音。如果浏览器因为有声自动播放把视频暂停，退回静音并 `play()` 接回播放，避免画面停住。
- **监听媒体事件**：`loadeddata`、`canplay`、`playing` 在最外层 `document` 捕获阶段监听，等站点的处理器（通常在事件冒泡阶段）写完后，用 `queueMicrotask()` 再补一次 `enforceUnmuted()`。
- **限次**：每个视频最多自动补两次（`MAX_UNMUTE_ATTEMPTS = 2`），防止「取消静音 → 浏览器暂停 → 恢复静音 → 再播放」形成循环。CreatePorn 的两次事件（挂载 + `onLoadedData`）刚好覆盖。
- **首次用户手势**：`pointerdown` / `keydown` 捕获阶段把当前所有视频解除静音，然后移除这两个监听。浏览器只允许用户手势之后的有声播放，所以这是默认策略下唯一能真正听到声音的时机。
- **不抢站点静音按钮**：手势监听在捕获阶段先执行。用户点站点的静音按钮时，脚本看到的还是未静音状态，不会做任何事；随后站点把视频静音，监听已经移除，用户的静音选择会保留。

## 行为边界

- 默认浏览器策略下，直接打开页面、完全没有任何点击时，视频只能先静音播放；第一次点击/按键后会自动取消静音。这不是脚本失败，是浏览器禁止无手势的有声自动播放。
- 如果用户/浏览器已经允许该站点有声自动播放，`loadeddata` 后的补解静音会直接生效，不需要点击。
- 站点如果在 `playing` 之后还持续重静音，超过两次自动补解后脚本会停手，避免和站点循环打架；用户手势仍可解除静音。
- 静音状态最终仍由用户控制：用户点站点的静音按钮后，脚本不会在后续事件里抢回来。

## 验证

1. 打开 `https://www.createporn.com/gif/<id>`，确认视频自动播放。
2. 没有用户手势时：视频保持静音播放，不应停在第一帧。
3. 在页面任意位置点一下（不要点站点静音按钮）：视频应继续播放并取消静音。
4. 点站点自己的静音按钮：视频应保持静音，不被脚本再次解除。
5. 检查元素状态：`video.muted === false`、`video.volume === 0.5`（有手势或允许有声自动播放时）。
