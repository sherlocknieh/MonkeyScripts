# 开发环境与发布

源码入口 `src/main.js`，用 [vite-plugin-monkey](https://vite-plugin-monkey.pages.dev/) 调试和构建；原生 ES module + 单引号，不引入前端框架。

## 开发环境

- [Node.js](https://nodejs.org/) 与 npm
- 依赖只有 `vite` 与 `vite-plugin-monkey`，由 `npm install` 安装

```shell
npm install
npm run hooks   # 指向 .dev/githooks，启用提交前自动升版本 + 构建
npm run dev
```

把终端输出的 `http://localhost:5173/__vite-plugin-monkey.install.user.js` 装进脚本管理器，打开目标站点（如 `sichang.xyz`），改源码保存即热更新。

严格 CSP 的站点会拦掉 localhost 注入，这时把 userscript-dev 技能里的 `dev-kit.mjs` 拷到 `.dev/`，用它拉取构建产物再注入：

```shell
node .dev/dev-kit.mjs --bundle .dev/build/nsfw-tools.user.js --build "vite build --watch --outDir .dev/build"
```

`dev-kit.mjs` 是按需拷贝的调试工具，不属于本仓库源码；调试产物写进 `.dev/build/`（已在 `.gitignore` 里），不覆盖要提交的 `dist/`。

## 注入验证

已有共享的目标页面（如 `sichang.xyz`）时，`npm run build` 后直接把 `dist/nsfw-tools.user.js` 注入页面，不新开浏览器：

```js
await page.addScriptTag({ path: 'dist/nsfw-tools.user.js' });
```

- `main.js` 会先调用 `window.__USERSCRIPT_TEARDOWN__` 拆掉上一实例，可重复注入。
- 注入只对当前页面生效，刷新后回到脚本管理器安装的版本。
- 只做只读检查（按钮、菜单、控制台）；插入/删除/发送等会写会话的操作先征得用户同意。

## 版本号与发布

版本号在 `vite.config.js` 的 `userscript.version`，由 `.dev/build.mjs` 在构建时按本地时间生成 `YYYY.MM.DD.HHmm`，不要手改，也不要手改 `dist`。

- `npm run build`：升版本 → 构建 → 核对产物 `@version`，失败还原配置；日常构建默认就走这条
- `npm run build -- --no-bump`：不改版本号，按现有版本构建（只验证改动、不想留版本 diff 时用）
- `npm run build -- --dry-run`：只打印将要使用的版本号
- 提交前钩子 `.dev/githooks/pre-commit` → `.dev/build.mjs`：升版本 → 构建，失败中断提交
- `npm run release "feat: …"`：升版本 → 构建 → commit → tag → push；`npm run release "feat: …" -- --no-push` 只做本地提交与标签（`--` 让 npm 把参数透传给脚本），`--dry-run` 只预览版本号
- 热更新与调试用的 `vite` / `vite build --watch` 直接调 vite，不经过升版本，避免每次重编译都改版本号

源码、版本号与 `dist/nsfw-tools.user.js` 永远在同一个提交里。

## 相关文档

- 目录与文件职责、受支持站点：`architecture.md`
- 编码约定：`conventions.md`
- 站点改版与调试坑：`known-issues.md`
- 思畅 AI 的按钮/类名/文案反查：`anchors/sichang.md`
