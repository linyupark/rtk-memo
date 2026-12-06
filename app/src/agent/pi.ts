import path from "node:path";
import fs from "node:fs";
import {
  createAgentSession,
  ModelRuntime,
  SessionManager,
} from "@earendil-works/pi-coding-agent";
import { config, assertLlmConfig } from "../config.js";
import { paths } from "../store/paths.js";

const PROVIDER_ID_PREFIX = "rtk";

/**
 * 初始化 pi 模型运行时。
 *
 * - 配了 LLM_BASE_URL：把自定义 provider 写进 .system/models.json（apiKey 走
 *   "$LLM_API_KEY" 环境变量插值，密钥不落盘），指向任意 OpenAI 兼容端点。
 * - 未配 LLM_BASE_URL：使用 pi 内置 provider 目录（anthropic/openai/…），
 *   若有 LLM_API_KEY 则通过 setRuntimeApiKey 注入。
 */
async function initRuntime() {
  assertLlmConfig();
  let modelsPath: string | null = null;
  if (config.llm.baseUrl) {
    modelsPath = path.join(paths.system, "models.json");
    fs.writeFileSync(
      modelsPath,
      JSON.stringify(
        {
          $schema: "https://pi.dev/schemas/models.schema.json",
          providers: {
            [`${PROVIDER_ID_PREFIX}-llm`]: {
              name: "rtk-memo LLM",
              baseUrl: config.llm.baseUrl,
              api: config.llm.api,
              apiKey: "$LLM_API_KEY",
              models: [
                {
                  id: config.llm.model,
                  name: config.llm.model,
                  contextWindow: config.llm.contextWindow,
                  maxTokens: config.llm.maxTokens,
                  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
                },
              ],
            },
          },
        },
        null,
        2,
      ),
      "utf-8",
    );
  }

  const providerId = modelsPath ? `${PROVIDER_ID_PREFIX}-llm` : config.llm.provider;
  const runtime = await ModelRuntime.create({
    modelsPath,
    // 隔离 pi 的全局目录，容器/宿主互不污染
    authPath: path.join(paths.system, "auth.json"),
  });
  if (!modelsPath && config.llm.apiKey) {
    await runtime.setRuntimeApiKey(config.llm.provider, config.llm.apiKey);
  }
  const model = runtime.getModel(providerId, config.llm.model);
  if (!model) {
    throw new Error(
      `Model not found: ${providerId}/${config.llm.model} — check LLM_PROVIDER/LLM_MODEL/LLM_BASE_URL`,
    );
  }
  return { runtime, model };
}

let runtimePromise: ReturnType<typeof initRuntime> | null = null;

export function getPiRuntime(): ReturnType<typeof initRuntime> {
  runtimePromise ??= initRuntime().catch((err) => {
    runtimePromise = null;
    throw err;
  });
  return runtimePromise;
}

export interface PiRunOptions {
  prompt: string;
  /** allowlist of built-in tools；null = noTools: "all"（纯文本生成） */
  tools: string[] | null;
  cwd?: string;
  thinkingLevel?: "off" | "low" | "medium" | "high";
}

/**
 * 剥离兼容端点混进正文的思考文本：<think>...</think> 闭合标签整体移除；
 * 只有不闭合的 <think> 时取其后内容（部分代理不输出闭合标签）。
 */
function stripThinking(text: string): string {
  const stripped = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const openIdx = stripped.toLowerCase().lastIndexOf("<think>");
  if (openIdx !== -1) return stripped.slice(openIdx + "<think>".length);
  return stripped;
}

/**
 * 跑一次 pi 会话（内存会话，不落盘），返回最终助手文本。
 * 指令全部放在 prompt 内（pi 未暴露系统提示词注入点，单 prompt 可控性最强）。
 */
export async function runPi(opts: PiRunOptions): Promise<string> {
  const { runtime, model } = await getPiRuntime();
  const { session } = await createAgentSession({
    model,
    modelRuntime: runtime,
    thinkingLevel: opts.thinkingLevel ?? "low",
    sessionManager: SessionManager.inMemory(opts.cwd),
    cwd: opts.cwd,
    agentDir: path.join(paths.system, "pi-agent"),
    ...(opts.tools === null ? { noTools: "all" as const } : { tools: opts.tools }),
  });
  try {
    await session.prompt(opts.prompt);
    return stripThinking(session.getLastAssistantText() ?? "").trim();
  } finally {
    session.dispose();
  }
}
