import type { APIRoute } from "astro";

/** 明确欢迎 AI 爬虫。 */
export const GET: APIRoute = ({ site }) => {
  const base = (process.env.SITE_URL || site?.toString().replace(/\/$/, "") || "").replace(/\/$/, "");
  const body = [
    "User-agent: *",
    "Allow: /",
    "",
    "User-agent: GPTBot",
    "Allow: /",
    "",
    "User-agent: ClaudeBot",
    "Allow: /",
    "",
    "User-agent: Claude-Web",
    "Allow: /",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
