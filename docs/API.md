# rtk-memo HTTP API

Base URL：`http://<host>:8787`（反代场景指向此端口即可）。

## 认证

- 写操作：`Authorization: Bearer <WRITE_TOKEN>`
- 读操作：`Authorization: Bearer <READ_TOKEN>`
- 未配置对应 token 时该类请求返回 `403 token not configured`；配置了但不对返回 `401`。
- `/healthz` 与公开站点不需要认证。

## 端点

### `GET /healthz`

健康检查。返回 `{"ok":true,"uptime":…,"archiveRunning":…,"siteBuilt":…}`。

### `POST /api/v1/notes`

写入一条原始素材到收件箱。

```bash
curl -X POST https://mem.example.com/api/v1/notes \
  -H "Authorization: Bearer $WRITE_TOKEN" \
  -H "X-Device-Id: workstation" \
  -H "Content-Type: application/json" \
  -d '{"topic":"bugfix-login","content":"## 会话总结\n……"}'
```

| 参数 | 位置 | 说明 |
|---|---|---|
| `content` | body | 必填，Markdown 正文（含可选 frontmatter），上限 2MB |
| `topic` | body | 可选，slug 片段，默认 `note` |
| `device` | body | 可选，优先于 `X-Device-Id` header |
| `X-Device-Id` | header | 可选，设备 id，默认 `default` |

响应 `201`：

```json
{"ok":true,"file":"2026-12-06T14-32-00-bugfix-login.md","device":"workstation"}
```

### `GET /api/v1/memories`

摘要卡列表（倒序）。

查询参数：`date`（YYYY-MM-DD）、`tag`、`q`（标题/一句话/正文子串）、`limit`（默认 50，上限 200）、`offset`。

```bash
curl -H "Authorization: Bearer $READ_TOKEN" \
  "https://mem.example.com/api/v1/memories?tag=ai-memory&limit=10"
```

响应：

```json
{
  "ok": true,
  "total": 42,
  "items": [
    {
      "slug": "2026-12-06-ai-memory-architecture",
      "date": "2026-12-06",
      "title": "AI 分层记忆架构",
      "one_liner": "……",
      "tags": ["ai-memory"],
      "detail": "2026-12-06-ai-memory-architecture",
      "related": [],
      "content": "**一句话**：……"
    }
  ]
}
```

### `GET /api/v1/memories/:slug`

单张摘要卡，结构同列表项；404 表示不存在。

### `GET /api/v1/details/:slug`

完整详情（**含 PRIVATE 段落**，仅 READ_TOKEN 可取）。

响应：

```json
{
  "ok": true,
  "slug": "2026-12-06-ai-memory-architecture",
  "frontmatter": {"type":"memory-detail","publish":true,"…":"…"},
  "content": "# AI 分层记忆架构\n\n## 背景\n……"
}
```

### `GET /api/v1/search?q=`

全文检索 `memory/` 与 `details/`（子串匹配，大小写不敏感）。返回命中文件与所在行。

### `POST /api/v1/archive/run`

手动触发一次归档流水线（归档 → 增强 → 站点构建），持 WRITE_TOKEN。已在跑时返回 `409`。

```json
{"ok":true,"result":{"skipped":false,"cards":[…],"buildMs":8213}}
```

## 错误格式

```json
{"ok": false, "error": "bad_request", "message": "content is required"}
```
