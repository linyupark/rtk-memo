import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";

/** 设备/主题等自由文本 → 安全 id（小写字母数字短横线）。 */
export function sanitizeId(raw: string, maxLen = 60): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
  return s || "default";
}

export const paths = {
  root: config.dataDir,
  inbox: (device: string) => path.join(config.dataDir, "inbox", sanitizeId(device)),
  memory: path.join(config.dataDir, "memory"),
  details: path.join(config.dataDir, "details"),
  logs: path.join(config.dataDir, "logs"),
  site: path.join(config.dataDir, "site"),
  system: path.join(config.dataDir, ".system"),
};

export function ensureDirs(): void {
  for (const dir of [paths.memory, paths.details, paths.logs, paths.site, paths.system]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
