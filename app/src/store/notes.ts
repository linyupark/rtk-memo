import fs from "node:fs";
import path from "node:path";
import { sanitizeId, paths } from "./paths.js";

export interface InboxNote {
  device: string;
  file: string;
  content: string;
}

export function saveNote(
  deviceRaw: string,
  topicRaw: string | undefined,
  content: string,
): { device: string; file: string } {
  const device = sanitizeId(deviceRaw);
  const topic = topicRaw ? sanitizeId(topicRaw) : "note";
  // UTC 时间戳，保证跨时区单调且无冒号（Windows/容器路径安全）
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  const file = `${stamp}-${topic}.md`;
  const dir = paths.inbox(device);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), content, "utf-8");
  return { device, file };
}

/** 扫描全部设备目录下的积压素材。 */
export function listInboxNotes(): InboxNote[] {
  const inboxRoot = path.join(paths.root, "inbox");
  if (!fs.existsSync(inboxRoot)) return [];
  const notes: InboxNote[] = [];
  for (const device of fs.readdirSync(inboxRoot)) {
    const deviceDir = path.join(inboxRoot, device);
    if (!fs.statSync(deviceDir).isDirectory()) continue;
    for (const file of fs.readdirSync(deviceDir)) {
      if (!file.endsWith(".md")) continue;
      notes.push({
        device,
        file,
        content: fs.readFileSync(path.join(deviceDir, file), "utf-8"),
      });
    }
  }
  return notes;
}

/** 归档完成后清空已消费素材。 */
export function removeNotes(notes: InboxNote[]): void {
  for (const note of notes) {
    const p = path.join(paths.inbox(note.device), note.file);
    try {
      fs.rmSync(p, { force: true });
    } catch {
      // 清理失败不阻断流水线，下次归档会重新处理该素材
    }
  }
}
