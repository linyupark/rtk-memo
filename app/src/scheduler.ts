import cron from "node-cron";
import { config } from "./config.js";
import { runPipeline } from "./pipeline.js";
import { logEvent } from "./store/logs.js";

/** 按 ARCHIVE_CRON 定时跑归档流水线；触发失败记日志，不影响下次。 */
export function startScheduler(): void {
  if (!cron.validate(config.archiveCron)) {
    throw new Error(`invalid ARCHIVE_CRON expression: "${config.archiveCron}"`);
  }
  cron.schedule(config.archiveCron, () => {
    runPipeline("cron").catch((err) => {
      logEvent("archive.error", { trigger: "cron", error: String(err) });
      console.error("[pipeline] scheduled run failed:", err);
    });
  });
  console.log(`[scheduler] archive cron: "${config.archiveCron}"`);
}
