import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

/** AEO 入口：/llms.txt — 让外部 agent 一眼看到本站有什么、怎么抓。 */
export const GET: APIRoute = async ({ site }) => {
  const cards = (await getCollection("cards")).sort((a, b) => b.id.localeCompare(a.id));
  const title = process.env.SITE_TITLE || "rtk-memo";
  const desc = process.env.SITE_DESCRIPTION || "Personal AI memory hub";
  const base = (process.env.SITE_URL || site?.toString().replace(/\/$/, "") || "").replace(/\/$/, "");

  const lines = [
    `# ${title}`,
    "",
    `> ${desc}`,
    "",
    "## Memory Cards",
    "",
    ...cards.flatMap((c) => [
      `- [${c.data.title}](${base}/memories/${c.id}/): ${c.data.one_liner}（${c.data.date}, tags: ${c.data.tags.join(", ")}）`,
    ]),
    "",
    "## Machine Index",
    "",
    `- JSON index: ${base}/memories.json`,
    "- Raw markdown per card: " + `${base}/memories/<slug>.md`,
    "- Notes: raw markdown endpoints are sanitized; private sections replaced by placeholders",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
