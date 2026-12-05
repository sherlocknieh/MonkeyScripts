---
audience: [developer, agent]
---

# CreatePorn 标签栏折叠

`src/handlers/createporn.js`，只处理 `createporn.com` / `createaiasian.com` 及其子域的创建页（路径含 `create` 段）。创建页分类栏默认全部展开，21 个分类把提示词区推得很长；脚本在分类头插入时点击一次将其折叠。

## 代码导航

以下符号都在 [createporn.js](../../src/handlers/createporn.js)：

| 符号 | 职责 |
| --- | --- |
| `initCreatepornHandler()` | 域名判断（`SUPPORTED_HOSTS`）后挂载 `ElementTracker`，由 [main.js](../../src/main.js) 调用 |
| `TAG_HEADER_SELECTOR` | 分类头按钮选择器 |
| `isCreatePage()` | 路径含 `create` 段才处理 |
| `isTagHeader()` | 按直系 `div` 与末位 `span > svg` 识别分类头 |
| `isExpanded()` | 箭头 SVG 带 `rotate-180` 视为展开 |

## 行为

- 分类头先以骨架出现，标题位置是 `div` 占位。
- `ElementTracker` 每个按钮只回调一次，识别只看上述结构，不等 `span.font-bold`。
- 展开状态以箭头 SVG 的 `rotate-180` 类为准；折叠后不再处理，用户之后手动展开的分类也不会被脚本再折。
- 分类头在 React 水合后由客户端插入，点击立即生效，不需要轮询重试。
- 站点用 Next.js 客户端路由：从首页点「创建」不会重新加载页面，脚本只在首次加载时初始化一次，因此路径判断放在分类栏回调里，不能只在初始化时判断。
- 初始化只注册 `ElementTracker` 回调，没有自有监听或定时器，所以不返回清理函数；释放由入口统一调用 `ElementTracker.disposeInstance()`。

## 选择器

分类头没有稳定的 `data-*` 属性，按结构识别：

- 头部按钮：`button[class*="justify-between"]`。
- 直系子元素：包含一个 `div`（骨架占位或 `[单选]` / `[多选]` 标记）。
- 末位箭头：`span:last-child > svg`。

标题 `span.font-bold` 在数据到位后才出现，不参与识别；`[单选]` / `[多选]` 文案也不读取，切换语言后仍能命中。站点改版时先核对 `TAG_HEADER_SELECTOR` 与 `isTagHeader()`；`rotate-180` 变化会让 `isExpanded()` 失效，表现为不再折叠或重复点击。

## 站点自主布局

CreatePorn / CreateAIAsian 的图库排版由站点自己维护，尤其是首页图库为虚拟列表，滚动时会回收并重插节点；用户还能用「卡片大小」滑块切换单列/双列。脚本的通用图库排版（`photoGrid.js`）把这两个域名写进 `LAYOUT_EXCLUDED_HOSTS`，在这些域名下完全不初始化：不注入窄屏样式、不写 `data-photo-grid`、不改列数。创建页的分类栏折叠与图库排版无关，仍然保留。机制与实测数据见 [图库虚拟列表与一次性装箱的冲突](../logic/photo-grid-virtual-list.md)，现象见 [已知坑](../known-issues.md#createporn-首页窄屏滚动时图片顺序跳动)。

## 验证

打开 https://www.createporn.com/zh/cn/create?type=image ，分类栏应自动折叠；从首页点「创建」进入（客户端路由）也应折叠。手动展开某个分类后，脚本不应把它再次折起。窄屏打开 `createporn.com` / `createaiasian.com` 首页，图库应保持站点原始排版，元素上没有 `data-photo-grid` 与 `--pg-*` 变量。
