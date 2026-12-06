import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths.js";
import {
  parseMarkdown,
  stringArrayVal,
  stringVal,
  type ParsedMarkdown,
} from "./frontmatter.js";

export interface MemoryCard extends ParsedMarkdown {
  slug: string;
  date: string;
  title: string;
  oneLiner: string;
  tags: string[];
  devices: string[];
  sources: string[];
  related: string[];
  detail: string;
}

export interface DetailFile extends ParsedMarkdown {
  slug: string;
  date: string;
  title: string;
  card: string;
  publish: boolean;
}

function listMdFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().reverse();
}

/** frontmatter 剥离后去掉开头多余空行。 */
function tidyBody(body: string): string {
  return body.replace(/^\r?\n/, "");
}

/**
 * 文件名必须留在目标目录内：拒绝分隔符与 ..，并做 resolve 后的目录前缀校验
 * （路由参数会被 hono 解码，"%2F"/"%5C" 可变成 / 和 \，必须双保险）。
 */
function safeJoin(dir: string, name: string): string | null {
  if (
    name.includes("/") ||
    name.includes("\\") ||
    name.includes("..") ||
    name.startsWith(".") ||
    name.length === 0 ||
    name.length > 200
  ) {
    return null;
  }
  const resolved = path.resolve(dir, name);
  return resolved.startsWith(path.resolve(dir) + path.sep) ? resolved : null;
}

export function listMemoryCards(): MemoryCard[] {
  return listMdFiles(paths.memory)
    .map(loadMemoryCard)
    .filter((c): c is MemoryCard => c !== null);
}

export function loadMemoryCard(file: string): MemoryCard | null {
  const slug = file.replace(/\.md$/, "");
  const p = safeJoin(paths.memory, `${slug}.md`);
  if (!p || !fs.existsSync(p)) return null;
  const { frontmatter, body } = parseMarkdown(fs.readFileSync(p, "utf-8"));
  return {
    slug,
    date: stringVal(frontmatter, "date"),
    title: stringVal(frontmatter, "title"),
    oneLiner: stringVal(frontmatter, "one_liner"),
    tags: stringArrayVal(frontmatter, "tags"),
    devices: stringArrayVal(frontmatter, "devices"),
    sources: stringArrayVal(frontmatter, "sources"),
    related: stringArrayVal(frontmatter, "related"),
    detail: stringVal(frontmatter, "detail"),
    frontmatter,
    body: tidyBody(body),
  };
}

export function listDetails(): DetailFile[] {
  return listMdFiles(paths.details)
    .map(loadDetail)
    .filter((d): d is DetailFile => d !== null);
}

export function loadDetail(fileOrSlug: string): DetailFile | null {
  const file = fileOrSlug.endsWith(".md") ? fileOrSlug : `${fileOrSlug}.md`;
  const p = safeJoin(paths.details, file);
  if (!p || !fs.existsSync(p)) return null;
  const { frontmatter, body } = parseMarkdown(fs.readFileSync(p, "utf-8"));
  return {
    slug: file.replace(/\.md$/, ""),
    date: stringVal(frontmatter, "date"),
    title: stringVal(frontmatter, "title"),
    card: stringVal(frontmatter, "card"),
    publish: frontmatter["publish"] !== false,
    frontmatter,
    body: tidyBody(body),
  };
}

export interface SearchHit {
  file: string;
  line: number;
  text: string;
}

/** memory/ + details/ 全文子串检索（大小写不敏感）。 */
export function searchAll(query: string, limit = 50): SearchHit[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const dir of [paths.memory, paths.details]) {
    for (const file of listMdFiles(dir)) {
      const lines = fs.readFileSync(path.join(dir, file), "utf-8").split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          hits.push({ file: `${path.basename(dir)}/${file}`, line: i + 1, text: lines[i].trim().slice(0, 200) });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}
