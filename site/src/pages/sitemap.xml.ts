import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

export const GET: APIRoute = async ({ site }) => {
  const base = (process.env.SITE_URL || site?.toString().replace(/\/$/, "") || "").replace(/\/$/, "");
  const cards = await getCollection("cards");
  const urls = [
    `${base}/`,
    ...cards.map((c) => `${base}/memories/${c.id}/`),
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${u}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
