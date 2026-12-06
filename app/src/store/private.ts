/**
 * PRIVATE 标记的严格校验（状态机）。
 * 合法：标记序列中深度只在 0/1 间波动——open 必须先于 close，
 * 不允许 close-only、倒序、嵌套；没有标记也是合法的。
 * 数量相等不代表安全（如 close-only + open 倒序），必须按顺序验证。
 */
const TOKEN_RE = /<!--\s*(\/?)\s*PRIVATE\s*-->/g;

export function privateMarkersValid(body: string): boolean {
  let depth = 0;
  for (const match of body.matchAll(TOKEN_RE)) {
    if (match[1] === "/") {
      depth--;
      if (depth < 0) return false; // close 无对应 open
    } else {
      depth++;
      if (depth > 1) return false; // 嵌套
    }
  }
  return depth === 0;
}
