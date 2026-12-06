import { Hono } from "hono";
import { requireReadToken, requireWriteToken } from "../auth.js";
import { config } from "../config.js";
import { sanitizeId } from "../store/paths.js";
import { saveNote } from "../store/notes.js";
import {
  listMemoryCards,
  loadMemoryCard,
  loadDetail,
  searchAll,
} from "../store/memories.js";
import { runPipeline, isPipelineRunning, PipelineBusyError } from "../pipeline.js";
import { logEvent } from "../store/logs.js";

export const apiRoutes = new Hono();

// ── 写入 ────────────────────────────────────────────────

apiRoutes.post("/notes", requireWriteToken(), async (c) => {
  let body: { content?: unknown; topic?: unknown; device?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: "bad_request", message: "body must be JSON" }, 400);
  }
  if (typeof body.content !== "string" || body.content.trim() === "") {
    return c.json({ ok: false, error: "bad_request", message: "content is required" }, 400);
  }
  if (body.content.length > 2_000_000) {
    return c.json({ ok: false, error: "bad_request", message: "content too large (>2MB)" }, 400);
  }
  const device = typeof body.device === "string" && body.device
    ? body.device
    : (c.req.header("X-Device-Id") ?? "default");
  const topic = typeof body.topic === "string" ? body.topic : undefined;
  const saved = saveNote(device, topic, body.content);
  return c.json({ ok: true, device: sanitizeId(device), file: saved.file }, 201);
});

apiRoutes.post("/archive/run", requireWriteToken(), async (c) => {
  if (isPipelineRunning()) {
    return c.json({ ok: false, error: "conflict", message: "archive pipeline is already running" }, 409);
  }
  try {
    const result = await runPipeline("manual");
    return c.json({ ok: true, result });
  } catch (err) {
    if (err instanceof PipelineBusyError) {
      return c.json({ ok: false, error: "conflict", message: err.message }, 409);
    }
    logEvent("archive.error", { error: String(err) });
    return c.json({ ok: false, error: "archive_failed", message: String(err) }, 500);
  }
});

// ── 读取 ────────────────────────────────────────────────

apiRoutes.get("/memories", requireReadToken(), (c) => {
  const date = c.req.query("date");
  const tag = c.req.query("tag");
  const q = c.req.query("q")?.toLowerCase();
  const limit = Math.min(Number(c.req.query("limit") ?? 50) || 50, 200);
  const offset = Number(c.req.query("offset") ?? 0) || 0;

  let cards = listMemoryCards();
  if (date) cards = cards.filter((x) => x.date === date);
  if (tag) cards = cards.filter((x) => x.tags.includes(tag));
  if (q) {
    cards = cards.filter(
      (x) =>
        x.title.toLowerCase().includes(q) ||
        x.oneLiner.toLowerCase().includes(q) ||
        x.body.toLowerCase().includes(q),
    );
  }
  const items = cards.slice(offset, offset + limit).map((x) => ({
    slug: x.slug,
    date: x.date,
    title: x.title,
    one_liner: x.oneLiner,
    tags: x.tags,
    detail: x.detail,
    related: x.related,
    content: x.body,
  }));
  return c.json({ ok: true, total: cards.length, items });
});

apiRoutes.get("/memories/:slug", requireReadToken(), (c) => {
  const slug = (c.req.param("slug") ?? "").replace(/\.md$/, "");
  const card = loadMemoryCard(`${slug.replace(/\.md$/, "")}.md`);
  if (!card) return c.json({ ok: false, error: "not_found", message: "memory card not found" }, 404);
  return c.json({
    ok: true,
    slug: card.slug,
    date: card.date,
    title: card.title,
    one_liner: card.oneLiner,
    tags: card.tags,
    detail: card.detail,
    related: card.related,
    content: card.body,
  });
});

apiRoutes.get("/details/:slug", requireReadToken(), (c) => {
  const detail = loadDetail(c.req.param("slug") ?? "");
  if (!detail) return c.json({ ok: false, error: "not_found", message: "detail not found" }, 404);
  return c.json({
    ok: true,
    slug: detail.slug,
    frontmatter: detail.frontmatter,
    content: detail.body,
  });
});

apiRoutes.get("/search", requireReadToken(), (c) => {
  const q = c.req.query("q") ?? "";
  if (!q.trim()) return c.json({ ok: false, error: "bad_request", message: "q is required" }, 400);
  return c.json({ ok: true, query: q, hits: searchAll(q) });
});
