# CreatePorn 标签栏折叠

`src/handlers/createporn.js`，只处理 `createporn.com` 及子域的创建页（路径含 `create` 段）。

## 行为

创建页的标签分类栏默认全部展开，21 个分类把提示词区推得很长。脚本在分类栏首次出现时点击头部按钮将其折叠：

- 展开状态以箭头 SVG 的 `rotate-180` 类为准，已折叠的分类不再点击，避免反向展开；
- 只处理首次出现的分类栏；用户之后手动展开的分类不会被脚本再次折叠；
- 标签数据由页面异步加载，`ElementTracker` 负责捕获后插入的分类栏。
- 页面是 SSR 输出、React 水合后才绑定点击事件；点击后确认箭头状态，未折叠则每 200ms 重试，最多约 5 秒，避免在事件绑定前点空。

## 选择器

分类头没有稳定的 `data-*` 属性，按结构识别：

- 头部按钮：`button[class*="justify-between"]`；
- 直接子元素包含 `span.font-bold`（标题）、`div`（`[单选]` / `[多选]` 标记）和 `span > svg`（折叠箭头）。

不读 `[单选]` / `[多选]` 文案，切换语言后仍能命中。站点改版时若按钮 class 或层级变化，先检查 `TAG_HEADER_SELECTOR` 与 `isTagHeader()`。
