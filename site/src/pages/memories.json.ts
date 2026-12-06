import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

/** JSON Feed 1.1 风格机器可读全量索引。 */
export const GET: APIRoute = async ({ site }) => {
  const cards = (await getCollection("cards")).sort((a, b) => b.id.localeCompare(a.id));
  const title = process.env.SITE_TITLE || "rtk-memo";
  const base = (process.env.SITE_URL || site?.toString().replace(/\/$/, "") || "").replace(/\/$/, "");

  const feed = {
    version: "https://jsonfeed.org/version/1.1",
    title,
    home_page_url: base,
    description: process.env.SITE_DESCRIPTION || "",
    items: cards.map((c) => ({
      id: c.id,
      url: `${base}/memories/${c.id}/`,
      content_md: `${base}/memories/${c.id}.md`,
      title: c.data.title,
      summary: c.data.one_liner,
      tags: c.data.tags,
      date_published: `${c.data.date}T00:00:00Z`,
    })),
  };

  return new Response(JSON.stringify(feed, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
