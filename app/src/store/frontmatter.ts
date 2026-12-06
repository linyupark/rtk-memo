import YAML from "yaml";

export interface ParsedMarkdown {
  frontmatter: Record<string, unknown>;
  body: string;
}

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseMarkdown(raw: string): ParsedMarkdown {
  const m = FM_RE.exec(raw);
  if (!m) return { frontmatter: {}, body: raw };
  try {
    const fm = (YAML.parse(m[1]) as Record<string, unknown> | null) ?? {};
    return { frontmatter: fm, body: raw.slice(m[0].length) };
  } catch {
    return { frontmatter: {}, body: raw };
  }
}

export function serializeMarkdown(frontmatter: Record<string, unknown>, body: string): string {
  return `---\n${YAML.stringify(frontmatter)}---\n${body.replace(/^\r?\n/, "")}\n`;
}

export function stringVal(frontmatter: Record<string, unknown>, key: string): string {
  const v = frontmatter[key];
  if (typeof v === "string") return v;
  // YAML 无引号日期（2026-12-06）会被解析为 Date，统一回 YYYY-MM-DD
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return "";
}

export function stringArrayVal(frontmatter: Record<string, unknown>, key: string): string[] {
  const v = frontmatter[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
