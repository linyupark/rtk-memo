import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { paths } from "../store/paths.js";
import { parseMarkdown, stringVal } from "../store/frontmatter.js";
import { privateMarkersValid } from "../store/private.js";
import { loadMemoryCard } from "../store/memories.js";
import { logEvent } from "../store/logs.js";
import { runPi } from "./pi.js";
import { buildBuilderPrompt } from "./prompts.js";

/** Builder 允许使用的工具：文件读取与搜索，不给 bash/写外的能力。 */
const BUILDER_TOOLS = ["read", "write", "edit", "grep", "find", "ls"];

function detailIntact(updated: string, original: string): boolean {
  const before = parseMarkdown(original).frontmatter;
  const after = parseMarkdown(updated).frontmatter;
  for (const key of ["type", "date", "slug", "title", "card", "publish"]) {
    if (stringVal(after, key) !== stringVal(before, key) && key !== "publish") return false;
  }
  if (after["publish"] !== before["publish"]) return false;
  if (!privateMarkersValid(parseMarkdown(updated).body)) return false;
  return true;
}

/**
 * 流水线第二步：让 pi agent（多步、带本地工具）增强详情正文。
 * 增强前备份 .bak；frontmatter 被破坏或 PRIVATE 标记不成对时回滚。
 */
export async function runBuilder(slug: string): Promise<void> {
  const detailPath = path.join(paths.details, `${slug}.md`);
  const original = fs.readFileSync(detailPath, "utf-8");
  const card = loadMemoryCard(`${slug}.md`);

  fs.writeFileSync(`${detailPath}.bak`, original, "utf-8");
  try {
    await runPi({
      prompt: buildBuilderPrompt(slug, card?.title ?? slug),
      tools: BUILDER_TOOLS,
      cwd: paths.root,
      thinkingLevel: "low",
    });

    if (!fs.existsSync(detailPath)) {
      fs.writeFileSync(detailPath, original, "utf-8");
      throw new Error("builder deleted the detail file — original restored from backup");
    }
    const updated = fs.readFileSync(detailPath, "utf-8");
    if (!detailIntact(updated, original)) {
      fs.writeFileSync(detailPath, original, "utf-8");
      throw new Error("builder broke frontmatter or PRIVATE markers — original restored");
    }
    logEvent("builder.done", { slug });
  } finally {
    fs.rmSync(`${detailPath}.bak`, { force: true });
  }
}
