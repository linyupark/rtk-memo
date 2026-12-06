import path from "node:path";
import { fileURLToPath } from "node:url";

// 仓库根（app/src/config.ts → 上两级），DATA_DIR 默认值不随进程 cwd 漂移
const repoRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

function env(name: string, fallback: string): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export const config = {
  dataDir: path.resolve(env("DATA_DIR", path.join(repoRoot, "data"))),
  port: Number(env("PORT", "8787")),
  writeToken: process.env.WRITE_TOKEN ?? "",
  readToken: process.env.READ_TOKEN ?? "",
  archiveCron: env("ARCHIVE_CRON", "0 3 * * *"),
  builderEnabled: env("BUILDER_ENABLED", "true") === "true",
  // IndexNow（Bing/Yandex/Seznam 即时提交）：8-128 位十六进制；非法值视为未启用
  indexnowKey: /^[a-zA-Z0-9-]{8,128}$/.test(process.env.INDEXNOW_KEY ?? "")
    ? (process.env.INDEXNOW_KEY as string)
    : "",
  llm: {
    provider: env("LLM_PROVIDER", ""),
    model: env("LLM_MODEL", ""),
    baseUrl: (process.env.LLM_BASE_URL ?? "").replace(/\/$/, ""),
    api: env("LLM_API", "openai-completions"),
    apiKey: process.env.LLM_API_KEY ?? "",
    contextWindow: Number(env("LLM_CONTEXT_WINDOW", "128000")),
    maxTokens: Number(env("LLM_MAX_TOKENS", "16384")),
  },
  site: {
    title: env("SITE_TITLE", "rtk-memo"),
    description: env(
      "SITE_DESCRIPTION",
      "Personal AI memory hub — distilled memory cards with full detail pages.",
    ),
    url: env("SITE_URL", "http://localhost:8787").replace(/\/$/, ""),
  },
};

/** 归档流水线需要的配置，缺一不可；调用时校验并给出可操作的报错。 */
export function assertLlmConfig(): void {
  const missing: string[] = [];
  if (!config.llm.provider) missing.push("LLM_PROVIDER");
  if (!config.llm.model) missing.push("LLM_MODEL");
  if (missing.length > 0) {
    throw new Error(`Archiver needs LLM config, missing env: ${missing.join(", ")}`);
  }
  if (config.llm.baseUrl && !config.llm.apiKey) {
    throw new Error("LLM_BASE_URL is set but LLM_API_KEY is empty");
  }
}
