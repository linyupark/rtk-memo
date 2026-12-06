# rtk-memo

**自托管 AI 记忆中枢**：多设备 agent 把会话精华写进收件箱，服务每日定时归档为「摘要卡 + 详情」，并发布为 **AI 可抓取的公开站点**（llms.txt / raw markdown / JSON 索引，自动脱敏）。

一个容器、一条流水线、无数据库、无 Git 依赖：

```
设备A agent ──┐                        ┌─ /data/memory/  摘要卡（≤500字）
设备B agent ──┼─ HTTP API ─▶ rtk-memo ─┼─ /data/details/ 详情（含 PRIVATE 标记）
设备C agent ──┘   (Bearer Token)       └─ /data/site/   Astro 静态站（脱敏版）
                                            │
                              每日归档：pi agent 判定 → 产卡 → 增强 → build
```

- **写入**：各设备 agent 按设备 id 写 `inbox/<device>/`，结构上永不冲突
- **归档**：pi（`@earendil-works/pi-coding-agent`）一次调用完成价值判定 + 摘要卡 + 详情生成，JSON schema 校验，PRIVATE 标记闭合校验
- **增强**（可选）：Page Builder 多步 agent 交叉引用已有记忆、补全推导
- **发布**：Astro 静态构建，公开页自动把 `<!-- PRIVATE -->` 区块替换为占位符
- **召回**：其他 agent 读 `/llms.txt` → 摘要 → 按需抓 `/memories/<slug>.md`（公开脱敏版）或 `GET /api/v1/details/:slug`（token 完整版）

## 快速开始

```bash
cp .env.example .env       # 填 WRITE_TOKEN / READ_TOKEN / LLM 配置
docker compose up -d
curl http://localhost:8787/healthz
```

无需构建镜像：compose 直接使用官方 `node:24-slim`，整个仓库映射进容器，启动时在容器内完成 `npm ci`（依赖存放在具名卷，不污染宿主目录）。更新版本只需 `git pull && docker compose restart`。

写入第一条记忆：

```bash
curl -X POST http://localhost:8787/api/v1/notes \
  -H "Authorization: Bearer <WRITE_TOKEN>" \
  -H "X-Device-Id: workstation" \
  -H "Content-Type: application/json" \
  -d '{"topic":"hello","content":"# 试写\n这是第一条素材。"}'

curl -X POST http://localhost:8787/api/v1/archive/run \
  -H "Authorization: Bearer <WRITE_TOKEN>"
```

打开 `http://localhost:8787/` 即可看到归档后的站点。

## 配置（.env）

| 变量 | 默认 | 说明 |
|---|---|---|
| `DATA_DIR` | `./data` | 数据目录（容器内为 `/data`） |
| `PORT` | `8787` | 服务端口，反代唯一 upstream |
| `WRITE_TOKEN` / `READ_TOKEN` | — | 写 / 读 API 的 Bearer token |
| `ARCHIVE_CRON` | `0 3 * * *` | 归档定时（时区随 `TZ`） |
| `LLM_PROVIDER` / `LLM_MODEL` | — | 模型标识；`LLM_BASE_URL` 留空则用 pi 内置 provider 目录 |
| `LLM_BASE_URL` / `LLM_API` / `LLM_API_KEY` | — | 任意 OpenAI 兼容端点（`openai-completions` / `anthropic-messages` / `google-generative-ai`…），key 只走环境变量不落盘 |
| `BUILDER_ENABLED` | `true` | 是否启用 Page Builder 多步增强（额外 token 消耗） |
| `SITE_TITLE` / `SITE_DESCRIPTION` / `SITE_URL` | — | llms.txt / JSON Feed / sitemap 用 |

## Agent 接入

把 [`skill/rtk-memo/`](skill/rtk-memo/) 整个目录复制到各设备 agent 的技能目录（ZCode 的 `.zcode/skills/`、Claude Code 的 `.claude/skills/`，目录名与 SKILL.md frontmatter 里的 `name` 保持一致），配好 `RTK_MEMO_URL` 与两个 token 即可：agent 在会话结束时自动沉淀素材、在新任务前自动检索记忆。

## 隐私模型

| 层 | 内容 | 访问 |
|---|---|---|
| `details/` 本地文件 | 完整版（含 PRIVATE 段落） | 仅服务与持有 READ_TOKEN 的 agent |
| 公开站点 | 脱敏版（PRIVATE → `[已脱敏]` 占位符） | 任何人/任何爬虫 |
| `publish: false` 的详情 | 完全不进公开层 | 仅 token |

- 归档时 PRIVATE 标记不成对（含 close-only / 倒序 / 嵌套等畸形序列）→ 拒绝落盘
- Builder 若破坏 frontmatter 或 PRIVATE 标记 → 自动回滚
- 站点构建前整体清空 content 缓存，已删除的卡片/详情不会残留发布
- `DATA_DIR/.system/`（pi 配置与 Astro 缓存）含未脱敏正文数据，视为敏感内部目录，勿放入公开位置
- `secrets.yaml` 类密钥文件请勿放入 DATA_DIR

## 数据规范

见 [docs/SPEC.md](docs/SPEC.md)（目录布局、frontmatter 契约、llms.txt / memories.json 格式），API 细节见 [docs/API.md](docs/API.md)。

## SEO / 收录

- **IndexNow（Bing / Yandex / Seznam 共享通道）**：配好 `INDEXNOW_KEY` 后，key 文件随站点发布在 `/{key}.txt`，每次归档产生新卡自动 ping `api.indexnow.org`（首次提交返回 202 属正常，引擎验证 key 后即加速收录）
- **站长验证**：`BING_VERIFICATION`（msvalidate.01）/ `GOOGLE_VERIFICATION`（google-site-verification）填入后自动输出 meta，到对应站长平台提交站点即可
- **常规 SEO**：每页 canonical / Open Graph / Twitter Card / robots meta、首页 WebSite JSON-LD、卡片页 Article JSON-LD、sitemap.xml、robots.txt 语义化 HTML；Google 不支持 IndexNow 和 llms.txt，靠这层常规管线收录
- **视觉**：宣纸淡草绿护眼配色，衬线标题 + 暗色模式随系统；HTML 保持语义化，对人和爬虫都友好

## Roadmap

- [x] v0.1：API（notes/memories/details/search）+ 归档 + Builder + Astro 站点 + compose
- [ ] v0.2：MCP wrapper、全文搜索升级（ripgrep）、同主题更新旧卡而非新建
- [ ] v1.0：向量检索（sqlite-vec）、Web 管理面板、备份导出、多用户

## License

MIT
