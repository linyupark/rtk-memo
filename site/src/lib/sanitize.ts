/**
 * 发布层脱敏。PRIVATE 校验逻辑与 app/src/store/private.ts 保持一致：
 * 状态机顺序校验，close-only / 倒序 / 嵌套一律拒绝——宁可构建失败，
 * 绝不静默把私密内容发到公开层。
 */
const TOKEN_RE = /<!--\s*(\/?)\s*PRIVATE\s*-->/g;
const PAIR_RE = /<!--\s*PRIVATE\s*-->[\s\S]*?<!--\s*\/PRIVATE\s*-->/g;

const PLACEHOLDER = "\n> [已脱敏] 此段包含私密信息，仅保留在本地。\n";

export function privateMarkersValid(md: string): boolean {
  let depth = 0;
  for (const match of md.matchAll(TOKEN_RE)) {
    if (match[1] === "/") {
      depth--;
      if (depth < 0) return false;
    } else {
      depth++;
      if (depth > 1) return false;
    }
  }
  return depth === 0;
}

/**
 * PRIVATE 区块替换为占位符（保留文章结构，模糊细节）。
 * 调用方应先用 privateMarkersValid 校验；此处仍做防御——非法序列直接抛错而不是输出不可预测的结果。
 */
export function sanitizeMarkdown(md: string): string {
  if (!privateMarkersValid(md)) {
    throw new Error("malformed PRIVATE markers — refusing to publish");
  }
  // 合法序列（深度只在 0/1 波动）下，非贪婪配对恰好逐段正确
  return md.replace(PAIR_RE, PLACEHOLDER);
}
