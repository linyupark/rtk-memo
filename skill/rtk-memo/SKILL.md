---
name: rtk-memo
description: 记忆中枢的读写规范。会话中出现关键决策、踩坑、新方法、可复用方案时写入记忆；处理新任务前按需检索记忆。所有交互通过 rtk-memo HTTP API（token 认证）。
---

# rtk-memo 记忆中枢

自托管 AI 记忆库：多设备 agent 共享，每日自动归档为"摘要卡 + 详情"，并发布为 AI 可抓取的公开站点（脱敏版）。

## 何时写入记忆

一次会话中出现以下内容时，**在会话结束前**把要点写入（宁缺毋滥，闲聊不写）：

- 关键决策及其理由
- 新学到的工具、方法、事实
- 踩坑与解决方案
- 可复用的方案、代码片段、配置

## 如何写入

```bash
curl -X POST "$RTK_MEMO_URL/api/v1/notes" \
  -H "Authorization: Bearer $RTK_MEMO_WRITE_TOKEN" \
  -H "X-Device-Id: <本机设备名，如 workstation>" \
  -H "Content-Type: application/json" \
  -d '{"topic": "<英文短横线主题>", "content": "<markdown 正文：决策/步骤/代码/踩坑>"}'
```

- `content` 是原始素材，不用精雕细琢，但结构（小标题/列表/代码块）越清晰，归档质量越高
- 敏感信息（密码、内网 IP、客户名）直接写没关系——归档时会被 PRIVATE 标记保护，只在本地可读
- 服务端每日定时（默认凌晨 3 点）归档；等不及可手动触发：

```bash
curl -X POST "$RTK_MEMO_URL/api/v1/archive/run" -H "Authorization: Bearer $RTK_MEMO_WRITE_TOKEN"
```

## 如何检索记忆

**新会话处理复杂任务前**，先查是否有相关记忆，避免重复踩坑或重复造轮子：

```bash
# 关键词全文检索（搜摘要卡 + 详情）
curl -H "Authorization: Bearer $RTK_MEMO_READ_TOKEN" \
  "$RTK_MEMO_URL/api/v1/search?q=<关键词>"

# 按标签/日期浏览摘要卡列表
curl -H "Authorization: Bearer $RTK_MEMO_READ_TOKEN" \
  "$RTK_MEMO_URL/api/v1/memories?tag=<tag>&limit=20"

# 读单张摘要卡
curl -H "Authorization: Bearer $RTK_MEMO_READ_TOKEN" \
  "$RTK_MEMO_URL/api/v1/memories/<slug>"

# 读完整详情（含 PRIVATE 段落，仅本地可读）
curl -H "Authorization: Bearer $RTK_MEMO_READ_TOKEN" \
  "$RTK_MEMO_URL/api/v1/details/<slug>"
```

召回策略：先读摘要卡，够用就停；需要"具体怎么做的"再读详情。

## 公开站点（无需 token，脱敏版）

- `/llms.txt` — 站点声明 + 全部卡片索引
- `/memories.json` — JSON Feed 机器索引
- `/memories/<slug>.md` — raw markdown（PRIVATE 段落已替换为占位符）

## 环境变量约定

- `RTK_MEMO_URL`：服务地址（如 `https://mem.example.com`）
- `RTK_MEMO_WRITE_TOKEN` / `RTK_MEMO_READ_TOKEN`：由服务管理员发放
