import { config } from "./config.js";
import { listInboxNotes, removeNotes, type InboxNote } from "./store/notes.js";
import { runArchiver, type ArchiveCard } from "./agent/archiver.js";
import { runBuilder } from "./agent/builder.js";
import { buildSite, siteBuilt } from "./site.js";
import { logEvent } from "./store/logs.js";

export interface PipelineResult {
  skipped: boolean;
  reason?: string;
  cards: ArchiveCard[];
  builderRan: boolean;
  buildMs: number;
  totalMs: number;
}

export class PipelineBusyError extends Error {
  constructor() {
    super("archive pipeline is already running");
  }
}

/**
 * IndexNow 即时提交（Bing/Yandex/Seznam 共享通道）：归档产生新卡后，
 * 把卡片页与 raw md 端点推给 api.indexnow.org。key 文件已随构建写入站点根。
 * 提交失败只记日志，不影响流水线；首次提交返回 202 属正常（key 验证待定）。
 */
async function submitIndexNow(cards: ArchiveCard[]): Promise<void> {
  const key = config.indexnowKey;
  if (!key || cards.length === 0) return;
  const origin = config.site.url;
  const host = new URL(origin).host;
  const urlList = cards.flatMap((c) => [
    `${origin}/memories/${c.slug}/`,
    `${origin}/memories/${c.slug}.md`,
  ]);
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList }),
      signal: AbortSignal.timeout(15_000),
    });
    logEvent("indexnow.submit", { status: res.status, urls: urlList.length });
  } catch (err) {
    logEvent("indexnow.error", { error: String(err) });
  }
}

let running = false;

export function isPipelineRunning(): boolean {
  return running;
}

/**
 * 完整归档流水线：收件箱 → 归档（价值判定 + 产卡）→（可选）Builder 增强 → 站点构建。
 * 无素材或无价值时跳过构建，零 LLM 消耗（宁缺毋滥）。
 */
export async function runPipeline(trigger: "cron" | "manual"): Promise<PipelineResult> {
  if (running) throw new PipelineBusyError();
  running = true;
  const startedAt = Date.now();
  try {
    const notes = listInboxNotes();
    logEvent("archive.start", { trigger, notes: notes.length });

    if (notes.length === 0) {
      // 自愈：上次构建失败会让站点停留在旧产物/缺产物，此时即使无新素材也补一次构建
      if (!siteBuilt()) {
        const buildMs = await buildSite();
        logEvent("archive.skip", { reason: "inbox empty", selfHealBuildMs: buildMs });
        return {
          skipped: true,
          reason: "inbox empty (self-heal build ran)",
          cards: [],
          builderRan: false,
          buildMs,
          totalMs: Date.now() - startedAt,
        };
      }
      logEvent("archive.skip", { reason: "inbox empty" });
      return {
        skipped: true,
        reason: "inbox empty",
        cards: [],
        builderRan: false,
        buildMs: 0,
        totalMs: Date.now() - startedAt,
      };
    }

    const archived = await runArchiver(notes);
    removeNotes(archived.consumed);

    if (archived.skipped) {
      return {
        skipped: true,
        reason: archived.reason,
        cards: [],
        builderRan: false,
        buildMs: 0,
        totalMs: Date.now() - startedAt,
      };
    }

    let builderRan = false;
    if (config.builderEnabled) {
      for (const card of archived.cards) {
        try {
          await runBuilder(card.slug);
          builderRan = true;
        } catch (err) {
          // Builder 失败不阻断发布：详情草稿已落盘，可下次重试
          logEvent("builder.error", { slug: card.slug, error: String(err) });
          console.error(`[builder] ${card.slug} failed:`, err);
        }
      }
    }

    const buildMs = await buildSite();
    await submitIndexNow(archived.cards);
    const totalMs = Date.now() - startedAt;
    logEvent("archive.done", {
      cards: archived.cards.map((c) => c.slug),
      builderRan,
      buildMs,
      totalMs,
    });
    return {
      skipped: false,
      cards: archived.cards,
      builderRan,
      buildMs,
      totalMs,
    };
  } finally {
    running = false;
  }
}
