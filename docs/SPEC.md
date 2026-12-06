# rtk-memo 数据规范（SPEC）

rtk-memo 的一切状态都是文件。本规范定义目录布局、文件格式与发布层约定，是 API、归档引擎、站点渲染三方共同遵守的契约。

## 1. 目录布局

所有数据位于 `DATA_DIR`（默认 `/data`），单卷挂载，无数据库：

```
DATA_DIR/
├── inbox/                              # 原始素材（agent 写入）
│   └── <device>/                       # 按设备隔离，结构上永不冲突
│       └── YYYY-MM-DDTHH-mm-ss-<topic>.md
├── memory/                             # 摘要卡（归档产物，索引层）
│   └── YYYY-MM-DD-<slug>.md
├── details/                            # 详情文件（归档产物，全文层）
│   └── YYYY-MM-DD-<slug>.md
├── logs/                               # 归档日志（一行一条事件）
├── site/                               # Astro build 产物（公开，可被反代直接 serve）
└── .system/                            # 服务内部文件（models.json 等），勿动
```

- `slug` 规则：`[a-z0-9-]`，由归档引擎生成，全局唯一（日期前缀天然降噪）。
- `device` 规则：`[a-z0-9-]`，来自请求头 `X-Device-Id`，默认 `default`。
- 除 `inbox/` 外，其他目录一律由服务内部写入，外部请只读。

## 2. 收件箱素材（inbox）

agent 通过 `POST /api/v1/notes` 写入，服务端负责命名，agent 不感知路径。

文件名：`YYYY-MM-DDTHH-mm-ss-<topic>.md`（UTC 时间戳 + topic slug；topic 来自请求体，默认 `note`）。

文件内容为原始 Markdown，不强制 frontmatter，但允许携带：

```markdown
---
topic: bugfix-login
---

（正文：会话总结、决策、代码片段、踩坑记录……）
```

## 3. 摘要卡（memory/）

归档引擎产物。一张卡对应一个主题，当天多个主题会产出多张卡。**没有价值的素材不产卡**（宁缺毋滥）。

```markdown
---
type: memory-card
date: 2026-12-06
slug: 2026-12-06-ai-memory-architecture
title: AI 分层记忆架构
one_liner: 本地存摘要卡 + 详情双文件，网站发布脱敏版，URL 用本地相对引用
tags: [ai-memory, architecture]
devices: [workstation, laptop]
sources: [workstation/2026-12-06T14-32-00-project-x.md, laptop/2026-12-06T18-05-00-bugfix.md]
related: [2026-12-01-knowledge-publishing]
detail: 2026-12-06-ai-memory-architecture
---

**一句话**：本地存精炼摘要，详细内容放详情文件，发布层自动脱敏。

**关键决策**：
- 引用用本地相对 slug，不依赖域名
- 详情文件本地完整，发布时按 PRIVATE 标记脱敏

**详情**：[完整梳理](/memories/2026-12-06-ai-memory-architecture/)
```

字段约定：

| 字段 | 必填 | 说明 |
|---|---|---|
| `type` | ✅ | 固定 `memory-card` |
| `date` | ✅ | 归档日期 `YYYY-MM-DD` |
| `slug` | ✅ | 与文件名（去 `.md`）一致 |
| `title` | ✅ | 主题名，≤ 30 字 |
| `one_liner` | ✅ | 一句话摘要，≤ 60 字，进入 llms.txt |
| `tags` | ✅ | 1–5 个 |
| `devices` | ✅ | 产生素材的设备 id 列表 |
| `sources` | ✅ | 消耗的 inbox 素材引用列表，格式 `<device>/<file>` |
| `related` | ⬜ | 相关卡的 slug 列表（双链） |
| `detail` | ✅ | 对应详情文件 slug（去 `.md`，同 `details/` 目录） |

正文长度硬上限 **500 字**（归档提示词强制）；服务端对超限卡片记 `archive.card-too-long` 告警日志。

## 4. 详情文件（details/）

归档引擎产物（草稿）+ Builder 增强后的最终版。完整、可含隐私，**永远不出现在公开层**——公开层只见脱敏版。

```markdown
---
type: memory-detail
date: 2026-12-06
slug: 2026-12-06-ai-memory-architecture
title: AI 分层记忆架构
card: 2026-12-06-ai-memory-architecture
publish: true
tags: [ai-memory, architecture]
---

# AI 分层记忆架构

## 背景

……

<!-- PRIVATE -->
客户内部系统名与测试机地址……
<!-- /PRIVATE -->

## 方案

核心思路……
```

字段约定：

| 字段 | 必填 | 说明 |
|---|---|---|
| `type` | ✅ | 固定 `memory-detail` |
| `date` / `slug` / `title` / `tags` | ✅ | 同摘要卡语义 |
| `card` | ✅ | 对应摘要卡 slug |
| `publish` | ✅ | `true` 才会进入公开站点；`false` 仅存本地 |

### 隐私标记

```markdown
<!-- PRIVATE -->
敏感内容……
<!-- /PRIVATE -->
```

- 成对出现，**必须闭合**；服务端归档时校验，不闭合则中止落盘并告警。
- 发布层（站点构建）将其替换为占位符：

```markdown
> [已脱敏] 此段包含私密信息，仅保留在本地。
```

## 5. 归档日志（logs/）

`archive-YYYY-MM-DD.jsonl`，一行一个 JSON 事件，供调试与阈值调优：

```json
{"ts":"2026-12-06T19:00:01Z","event":"archive.start","notes":3}
{"ts":"2026-12-06T19:00:42Z","event":"archive.skip","reason":"闲聊素材，无沉淀价值"}
{"ts":"2026-12-06T19:05:10Z","event":"archive.done","cards":["2026-12-06-ai-memory-architecture"],"buildMs":8213}
```

## 6. 发布层（公开站点约定）

Astro 静态构建，产物在 `DATA_DIR/site/`。URL 结构（`SITE_URL` 为对外根地址）：

| 路径 | 内容 |
|---|---|
| `/` | 首页：卡片时间线 |
| `/memories/<slug>/` | 卡片页：摘要卡 + 脱敏详情 + JSON-LD |
| `/memories/<slug>.md` | raw Markdown（脱敏版），AI 抓取优先用这个 |
| `/llms.txt` | 机器可读站点声明 + 全部卡片索引 |
| `/memories.json` | 机器可读 JSON Feed 风格全量索引 |
| `/robots.txt` | 明确允许 GPTBot / ClaudeBot / Claude-Web / PerplexityBot 等 |
| `/sitemap.xml` | 常规 sitemap |

### llms.txt 格式

```
# <SITE_TITLE>

> <SITE_DESCRIPTION>

## Memory Cards

- [标题](SITE_URL/memories/<slug>/): one_liner（YYYY-MM-DD, tags: a, b）

## Machine Index

- JSON index: SITE_URL/memories.json
- Raw markdown per card: SITE_URL/memories/<slug>.md
- Notes: raw markdown endpoints are sanitized; private sections replaced by placeholders
```

### memories.json（JSON Feed 1.1 风格）

```json
{
  "version": "https://jsonfeed.org/version/1.1",
  "title": "<SITE_TITLE>",
  "home_page_url": "<SITE_URL>",
  "items": [
    {
      "id": "<slug>",
      "url": "<SITE_URL>/memories/<slug>/",
      "content_md": "<SITE_URL>/memories/<slug>.md",
      "title": "AI 分层记忆架构",
      "summary": "one_liner",
      "tags": ["ai-memory"],
      "date_published": "2026-12-06T00:00:00Z"
    }
  ]
}
```

## 7. Agent 召回协议

其他 AI 消费这套记忆的标准路径：

1. 读 `GET /llms.txt`（或 `memories.json`）获得卡片索引；
2. 摘要够用 → 直接回答；
3. 需要细节 → `GET /api/v1/details/<slug>`（持 READ_TOKEN，拿完整版含 PRIVATE）或抓 `/memories/<slug>.md`（公开，脱敏版）。
