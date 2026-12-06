import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { paths, sanitizeId } from "../store/paths.js";
import { serializeMarkdown } from "../store/frontmatter.js";
import { privateMarkersValid } from "../store/private.js";
import { listMemoryCards } from "../store/memories.js";
import { logEvent } from "../store/logs.js";
import type { InboxNote } from "../store/notes.js";
import { runPi } from "./pi.js";
import { buildArchiverPrompt, buildRetryPrompt } from "./prompts.js";

const ArchiveSchema = z.object({
  has_value: z.boolean(),
  reason: z.string(),
  // 元数据字段放宽接收（LLM 常数不准中文字数），落盘前 normalize 到 SPEC 上限
  cards: z.array(
    z.object({
      topic_slug: z.string(),
      title: z.string().min(1).max(80),
      one_liner: z.string().min(1).max(160),
      tags: z.array(z.string().min(1)).min(1).max(8),
      related: z.array(z.string()).default([]),
      sources: z.array(z.string()).default([]),
      card_body: z.string().min(1),
      detail_body: z.string().min(1),
    }),
  ),
});

/** 元数据规范到 SPEC 上限（title ≤30 / one_liner ≤60 / tags ≤5），超限部分截断并告警。 */
function normalizeCard(
  card: z.infer<typeof ArchiveSchema>["cards"][number],
  slug: string,
): z.infer<typeof ArchiveSchema>["cards"][number] {
  const cut = (s: string, max: number) =>
    [...s].length > max ? [...s].slice(0, max).join("") : s;
  const normalized = {
    ...card,
    title: cut(card.title, 30),
    one_liner: cut(card.one_liner, 60),
    tags: card.tags.slice(0, 5).map((t) => cut(t, 30)),
  };
  if (
    normalized.title !== card.title ||
    normalized.one_liner !== card.one_liner ||
    normalized.tags.length !== card.tags.length
  ) {
    logEvent("archive.meta-truncated", { slug: card.topic_slug, title: normalized.title });
  }
  return normalized;
}

export type ArchiveInput = z.infer<typeof ArchiveSchema>;

export interface ArchiveCard {
  slug: string;
  title: string;
  oneLiner: string;
  tags: string[];
  related: string[];
  devices: string[];
  sources: string[];
}

export interface ArchiverResult {
  skipped: boolean;
  reason: string;
  consumed: InboxNote[];
  cards: ArchiveCard[];
}

/**
 * 从模型输出中提取 JSON 对象。
 * 只认显式 ```json 围栏——card_body 正文里可能含无标记的 markdown 代码块，
 * 泛化的围栏匹配会把它们误当 JSON；随后回退首尾大括号（prompt 要求整体输出 JSON）。
 */
export function extractJson(text: string): unknown {
  const candidates: string[] = [];
  const fenced = /```json\s*([\s\S]*?)```/i.exec(text);
  if (fenced) candidates.push(fenced[1]);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) candidates.push(text.slice(start, end + 1));

  let lastErr: unknown = null;
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `no valid JSON object in output (${lastErr instanceof Error ? lastErr.message : "unknown"})`,
  );
}

function sourcesToNotes(sources: string[], notes: InboxNote[]): InboxNote[] {
  if (sources.length === 0) return notes;
  const matched = new Set<string>();
  const result: InboxNote[] = [];
  for (const ref of sources) {
    const idx = Number(/^N?(\d+)$/.exec(ref.trim())?.[1] ?? NaN);
    if (Number.isInteger(idx) && idx >= 1 && idx <= notes.length && !matched.has(ref)) {
      matched.add(ref);
      result.push(notes[idx - 1]);
    }
  }
  return result.length > 0 ? result : notes;
}

/** 生成唯一 slug：日期前缀 + topic；topic 自带日期前缀时先剥掉，避免双日期。 */
function uniqueSlug(date: string, topic: string): string {
  const cleaned = sanitizeId(topic).replace(
    /^\d{4}-\d{2}-\d{2}-?/,
    "",
  );
  const base = `${date}-${cleaned || "note"}`;
  let slug = base;
  for (let i = 2; fs.existsSync(path.join(paths.memory, `${slug}.md`)); i++) {
    slug = `${base}-${i}`;
  }
  return slug;
}

/**
 * 归档流水线第一步：素材 → 价值判定 + 摘要卡/详情草稿 → 落盘。
 * 一次 LLM 调用完成判定与生成；JSON 校验失败带错误重试一次。
 */
export async function runArchiver(notes: InboxNote[]): Promise<ArchiverResult> {
  const date = new Date().toISOString().slice(0, 10);
  const existing = listMemoryCards().map((c) => ({
    slug: c.slug,
    title: c.title,
    oneLiner: c.oneLiner,
    tags: c.tags,
  }));

  const prompt = buildArchiverPrompt(date, notes, existing);
  let lastError = "";
  let lastOutput = "";
  let parsed: ArchiveInput | null = null;

  for (let attempt = 1; attempt <= 2 && parsed === null; attempt++) {
    const text = await runPi({
      prompt: attempt === 1 ? prompt : buildRetryPrompt(prompt, lastOutput, lastError),
      tools: null,
      thinkingLevel: "low",
    });
    lastOutput = text;
    try {
      parsed = ArchiveSchema.parse(extractJson(text));
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      // 原始输出截断入日志，reasoning 模型的思考混排/格式漂移靠它诊断
      logEvent("archive.parse-error", { attempt, error: lastError, output: text.slice(0, 1200) });
    }
  }
  if (parsed === null) {
    throw new Error(`archiver output failed schema validation after 2 attempts: ${lastError}`);
  }

  if (!parsed.has_value || parsed.cards.length === 0) {
    logEvent("archive.skip", { reason: parsed.reason });
    return { skipped: true, reason: parsed.reason, consumed: notes, cards: [] };
  }

  const cards: ArchiveCard[] = [];
  for (const rawCard of parsed.cards) {
    // PRIVATE 标记按顺序严格校验：close-only / 倒序 / 嵌套一律拒绝落盘
    for (const [label, body] of [
      ["card_body", rawCard.card_body],
      ["detail_body", rawCard.detail_body],
    ] as const) {
      if (!privateMarkersValid(body)) {
        throw new Error(
          `malformed PRIVATE markers in ${label} for "${rawCard.title}" — refusing to persist`,
        );
      }
    }
    const card = normalizeCard(rawCard, rawCard.topic_slug);
    const slug = uniqueSlug(date, card.topic_slug);
    const charLen = [...card.card_body].length;
    if (charLen > 500) {
      logEvent("archive.card-too-long", { slug, len: charLen });
    }
    const usedNotes = sourcesToNotes(card.sources, notes);
    const devices = [...new Set(usedNotes.map((n) => n.device))];
    const sourceRefs = usedNotes.map((n) => `${n.device}/${n.file}`);

    fs.writeFileSync(
      path.join(paths.memory, `${slug}.md`),
      serializeMarkdown(
        {
          type: "memory-card",
          date,
          slug,
          title: card.title,
          one_liner: card.one_liner,
          tags: card.tags,
          devices,
          sources: sourceRefs,
          related: card.related,
          detail: slug,
        },
        card.card_body,
      ),
      "utf-8",
    );
    fs.writeFileSync(
      path.join(paths.details, `${slug}.md`),
      serializeMarkdown(
        {
          type: "memory-detail",
          date,
          slug,
          title: card.title,
          card: slug,
          publish: true,
          tags: card.tags,
        },
        card.detail_body,
      ),
      "utf-8",
    );
    cards.push({
      slug,
      title: card.title,
      oneLiner: card.one_liner,
      tags: card.tags,
      related: card.related,
      devices,
      sources: sourceRefs,
    });
    logEvent("archive.card", { slug, title: card.title });
  }

  return { skipped: false, reason: "", consumed: notes, cards };
}
