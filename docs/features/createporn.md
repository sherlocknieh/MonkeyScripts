# CreatePorn 标签栏折叠

`src/handlers/createporn.js`，只处理 `createporn.com` 及子域的创建页（路径含 `create` 段）。

## 行为
访问
https://www.createporn.com/zh/cn/create?type=image
时，创建页的标签分类栏默认全部展开，21 个分类把提示词区推得很长。脚本在分类头插入时点击一次将其折叠：

- 分类头先以骨架出现，标题位置是 `div` 占位；`ElementTracker` 每个按钮只回调一次，所以识别只看直系 `div` + 末位 `span > svg`，不等 `span.font-bold`。
- 展开状态以箭头 SVG 的 `rotate-180` 类为准；折叠后不再处理，用户之后手动展开的分类也不会被脚本再折。
- 分类头在 React 水合后由客户端插入，点击立即生效，不需要轮询重试。
- 站点用 Next.js 客户端路由：从首页点「创建」不会重新加载页面，脚本只在首次加载时跑一次初始化。因此路径判断放在分类栏回调里（`isCreatePage()`），不能只在初始化时判断。

## 选择器

分类头没有稳定的 `data-*` 属性，按结构识别：

- 头部按钮：`button[class*="justify-between"]`；
- 直接子元素包含 `div`（骨架占位或 `[单选]` / `[多选]` 标记）和末位 `span > svg`（折叠箭头）。

标题 `span.font-bold` 在数据到位后才出现，不参与识别；不读 `[单选]` / `[多选]` 文案，切换语言后仍能命中。站点改版时若按钮 class 或层级变化，先检查 `TAG_HEADER_SELECTOR` 与 `isTagHeader()`。
