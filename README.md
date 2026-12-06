# MonkeyScripts

给各类网站打补丁的油猴脚本集：浏览体验哪里别扭就修哪里，不限于成人站点。

源码用 Vite 构建（原生 ES modules，无框架），产物为 `dist/nsfw-tools.user.js`。

## 功能

按站点与通用能力整理的功能总览见 [docs/features/index.md](./docs/features/index.md)。

## 支持站点

[src/core/sites.js](./src/core/sites.js) 的 `MATCH_PATTERNS` 是唯一真源，当前覆盖 GreasyFork、SleazyFork、PornHub 及子域、Musedam、NSFW.xxx、rule34、Anacams 帖子页、Tekjam 相册页、Imagefree 及子域、Venice、Grok、思畅 AI、Raindrop.io 网页版、CreatePorn 及子域、CreateAIAsian、Elite Babes、Hot Naked Women、HD Porn Pictures、PornPics。

站点不分类型：新站点只要需要修补，同样在这里实现，`MATCH_PATTERNS` 加一行即可。

## 安装

https://github.com/sherlocknieh/NSFW/raw/main/dist/nsfw-tools.user.js

## 开发

见 [docs/development.md](./docs/development.md)，代码定位见 [AGENTS.md](./AGENTS.md)。

某个站点成熟后可以拆成独立脚本：`npm run split tekjam ../tekjam-tools "Tekjam Tools"`。