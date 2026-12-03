---
audience: [developer, agent]
---

# 两个会话合并：实现与接口

对应代码：`src/handlers/sichang/merge-conversation.js`，会话列表在 `src/handlers/sichang/conversation-api.js` 的 `listConversations()`，正文占位与媒体链接复用 `src/handlers/sichang/conversation-copy.js`。这份文档记录入口、接口组合、写入顺序、回滚和限制。

## 结论

官方 `import` 只能往会话末尾追加，不能插到开头。合并因此固定为：

1. 弹出云端会话列表，选一条作为**目标会话**；
2. 读取当前会话和目标会话的全部消息；
3. 把当前会话的消息按原顺序追加到目标会话末尾，顺序为「目标 → 当前」；
4. 写后校验，成功后整页进入目标会话；当前会话全程只读。

目标会话会被修改，所以选完会话后还要在弹窗里点「开始合并」确认。

## 入口与弹窗

- 顶栏「合并会话」按钮注入在「克隆会话」左侧；克隆按钮稍后出现时自动归位。
- 弹窗列出 `GET /api/conversations` 的 general 与 character 两类会话，支持按标题搜索，排除当前会话。
- 按钮、弹窗和列表项的选择器与文案集中在 `constants.js`：`MERGE_BUTTON_SELECTOR`、`MERGE_BUTTON_LABEL`。
- 弹窗是脚本自己的固定定位节点，`Escape`、点遮罩或点关闭都会关掉；合并期间禁止关闭。
- 按钮和弹窗随官方顶栏重绘补回，机制与克隆一致（`MutationObserver` + `onSettled`）。

## 接口组合

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/conversations?scope=general\|character&limit=100&cursor=` | 分页列出云端会话 |
| `GET` | `/api/conversations/{id}` | 读目标会话元数据 |
| `GET` | `/api/conversations/{id}/messages?limit=500&before=` | 读源/目标全部消息 |
| `POST` | `/api/conversations/import` | 向目标会话追加消息 |
| `DELETE` | `/api/conversations/{id}/messages/{messageId}` | 失败时截断追加的尾部 |

列表接口按 `nextCursor` 翻页，两类合并后按 `updatedAt` 从新到旧排序；官方前端同样用 100 条一页。

## 写入规则

- 追加消息使用目标会话的 owner 生成新 ID：`msg__<targetOwner>__<newId()>`。
- `seq` 从目标最后一条消息的 `seq` 之后连续编号。
- `createdAt` 整体晚于目标最后一条消息，避免官方按时间排序时把追加内容放到目标消息前面。
- 正文复用 `copyMessageText()`：空正文用零宽空格占位，图片/附件地址以 Markdown 追加。
- 源会话消息超过 `CONVERSATION_IMPORT_MAX_MESSAGES`（500）或单条超过 `CONVERSATION_IMPORT_MAX_CHARS`（20000）时拒绝。
- `import` 按 `CONVERSATION_IMPORT_BATCH`（400）分批；目标原有的变体、思考、网页来源和附件结构不会被改写。

## 校验与回滚

写后重新读取目标会话，要求消息数等于原目标 + 追加数，并逐条比对 ID、正文和角色；不一致视为失败。

失败时从第一条新消息（`seq >= baseSeq`）调用官方 `DELETE` 截断，再读回确认目标会话与合并前一致。回滚也失败时自动下载 `sichang-merge-backup-*.json`，控制台提示手动检查；源会话不受影响。

## 限制

- 只能合并登录后的云端会话；当前会话是纯本地匿名对话时，读取消息会失败。
- 目标会话必须由用户明确选择并确认；没有撤销入口，只能依靠回滚或备份。
- 目标会话在写入前已被其他窗口改动、或追加后超过官方总量限制时，校验或回滚可能失败。
- 一次最多追加 500 条消息；追加内容不保留分支变体、思考内容、网页来源和官方附件结构。
- 依赖官方列表接口、`import` 追加语义和消息 `DELETE` 截断语义；任一项改版都会表现为列表为空、合并失败或回滚失败。
