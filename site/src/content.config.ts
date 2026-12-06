import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// site/src/ → 上两级是仓库根；与 astro.config.mjs 的 ../data（site/ 上一级）等价
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../../data");

// glob loader 内部做 new URL(base, root)：Windows 绝对路径必须以 file:// 形式传入
const memoryBase = pathToFileURL(path.join(dataDir, "memory")).href;
const detailsBase = pathToFileURL(path.join(dataDir, "details")).href;

// YAML 无引号日期（2026-12-06）会被解析为 Date，这里统一回 YYYY-MM-DD 字符串
const dateStr = z
  .union([z.string(), z.date()])
  .transform((v) => (typeof v === "string" ? v : v.toISOString().slice(0, 10)));

// 摘要卡（DATA_DIR/memory/*.md，文件名 = slug）
const cards = defineCollection({
  loader: glob({ pattern: "*.md", base: memoryBase }),
  schema: z.object({
    type: z.literal("memory-card"),
    date: dateStr,
    slug: z.string(),
    title: z.string(),
    one_liner: z.string(),
    tags: z.array(z.string()).default([]),
    devices: z.array(z.string()).default([]),
    sources: z.array(z.string()).default([]),
    related: z.array(z.string()).default([]),
    detail: z.string(),
  }),
});

// 详情（DATA_DIR/details/*.md；publish: false 的不出现在公开层）
const details = defineCollection({
  loader: glob({ pattern: "*.md", base: detailsBase }),
  schema: z.object({
    type: z.literal("memory-detail"),
    date: dateStr,
    slug: z.string(),
    title: z.string(),
    card: z.string(),
    publish: z.boolean().default(true),
    tags: z.array(z.string()).default([]),
  }),
});

export const collections = { cards, details };
