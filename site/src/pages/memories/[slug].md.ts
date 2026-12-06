import type { APIRoute } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";
import { sanitizeMarkdown, privateMarkersValid } from "../../lib/sanitize.js";

export async function getStaticPaths() {
  const cards = await getCollection("cards");
  const details = new Map((await getCollection("details")).map((d) => [d.id, d]));
  return cards.map((card) => ({
    params: { slug: card.id },
    props: { card, detail: details.get(card.id) ?? null },
  }));
}

interface Props {
  card: CollectionEntry<"cards">;
  detail: CollectionEntry<"details"> | null;
}

/** YAML 标量加引号，避免值内含冒号/特殊字符破坏 frontmatter。 */
function yq(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** raw markdown 端点（脱敏版）：AI 抓取优先路径，一次拿全"卡片 + 详情"。 */
export const GET: APIRoute = ({ props }) => {
  const { card, detail }: Props = props;

  const fm = [
    "---",
    `title: ${yq(card.data.title)}`,
    `date: ${card.data.date}`,
    `slug: ${card.id}`,
    `one_liner: ${yq(card.data.one_liner)}`,
    `tags: [${card.data.tags.map(yq).join(", ")}]`,
    card.data.related.length > 0
      ? `related: [${card.data.related.map(yq).join(", ")}]`
      : null,
    "---",
    "",
    sanitizeMarkdown(card.body ?? ""),
  ]
    .filter((line) => line !== null)
    .join("\n");

  const detailOk =
    detail !== null &&
    detail.data.publish !== false &&
    privateMarkersValid(detail.body ?? "");

  const detailSection = detailOk
    ? ["", "---", "", "# 详情", "", sanitizeMarkdown(detail!.body ?? "")].join("\n")
    : "";

  return new Response(fm + detailSection, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
