# 0001 更名为 MonkeyScripts

## 背景

仓库原先只服务 NSFW 站点，现在已按「任何网站需要修补都优先在这里实现」的定位扩展到 GreasyFork、Venice、Grok、思畅 AI、Raindrop 等站点。名字和描述与事实不符，而且把「NSFW」放在首位，在非成人站点上看着别扭。

## 选项

- 保留 `NSFW Tools`、只改描述：零成本，但「综合工具」这个定位在名字上看不出来。
- `webpatch` / `Web Patch`：语义最准，但要连图标一起重做。
- `site-patches` / `Site Patches`：强调「站点补丁合集」，比 `Tools` 具体，只是在脚本管理器列表里更占宽。
- `sherlock-tools`：以账号命名，以后收什么都不用再改，但对陌生人没有描述性。
- **`MonkeyScripts`（选中）**：`Monkey` 直接对应油猴，一眼就知道是油猴脚本集；不绑定站点类型，和「什么都收」的定位一致。

## 结论

- 脚本清单名为 `MonkeyScripts`，描述为「为各类网站修补浏览体验的油猴脚本集」，包名 `monkeyscripts`。
- 图标从黑底橙环 `18+` 换成同配色的猴子脸，全部用 SVG 图元拼成，不依赖字体。
- 分两步迁移。第一步只改用户可见的身份（`@name`、`@description`、包名、README、AGENTS.md、图标），**保持 `dist/nsfw-tools.user.js`、`@downloadURL` / `@updateURL` 与仓库地址不变**，已安装用户靠原 updateURL 静默改名，不会多出一个重复脚本。第二步再迁产物与仓库地址；旧 raw 地址已实测可用（`twitter/bootstrap` 改名 `twbs/bootstrap` 后，改名前的 raw 路径仍返回 200），因此改仓库名不会弄断旧 updateURL。
- `#nsfw_prompt` 保留：它已经是 Venice / Grok 与 imagefree 之间的跨站链接约定，改 key 会让已生成、已收藏的链接失效。
- `NSFW_DEV_BUNDLE`、`NSFW_DEV_PORT`、`nsfwRd*`、`nsfw-imagefree-open-all` 等内部标识暂不改，留到第二步随产物名一起统一。（补：0002 已把调试用的环境变量改成 `US_DEV_BUNDLE` / `US_DEV_PORT` / `US_NO_BUMP`。）

## 影响

- 用户：脚本管理器里显示为新名字和描述，安装项不新增。
- 安装链接与产物路径仍是 `dist/nsfw-tools.user.js`，文档无需给用户换装说明。
- 项目定位写进 `AGENTS.md` 的「项目基本认知」，新增站点照旧只改 `MATCH_PATTERNS`。
