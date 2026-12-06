import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths.js";

/** 归档/构建事件写入 DATA_DIR/logs/archive-YYYY-MM-DD.jsonl。 */
export function logEvent(event: string, data: Record<string, unknown> = {}): void {
  const day = new Date().toISOString().slice(0, 10);
  const line =
    JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + "\n";
  try {
    fs.mkdirSync(paths.logs, { recursive: true });
    fs.appendFileSync(path.join(paths.logs, `archive-${day}.jsonl`), line, "utf-8");
  } catch (err) {
    console.error("[log] failed to append log:", err);
  }
}
