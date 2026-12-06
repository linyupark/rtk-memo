import crypto from "node:crypto";
import type { Context, Next } from "hono";
import { config } from "./config.js";

/** 常数时间字符串比较，避免 token 逐字节时序侧信道。 */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf-8");
  const bb = Buffer.from(b, "utf-8");
  if (ab.length !== bb.length) {
    crypto.timingSafeEqual(ab, ab); // 抹平长度差异分支的时序
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

function bearer(header: string | undefined): string {
  if (!header?.startsWith("Bearer ")) return "";
  return header.slice("Bearer ".length).trim();
}

export function requireWriteToken() {
  return async (c: Context, next: Next) => {
    if (!config.writeToken) {
      return c.json({ ok: false, error: "forbidden", message: "WRITE_TOKEN not configured" }, 403);
    }
    if (!safeEqual(bearer(c.req.header("Authorization")), config.writeToken)) {
      return c.json({ ok: false, error: "unauthorized", message: "invalid write token" }, 401);
    }
    await next();
  };
}

export function requireReadToken() {
  return async (c: Context, next: Next) => {
    if (!config.readToken) {
      return c.json({ ok: false, error: "forbidden", message: "READ_TOKEN not configured" }, 403);
    }
    if (!safeEqual(bearer(c.req.header("Authorization")), config.readToken)) {
      return c.json({ ok: false, error: "unauthorized", message: "invalid read token" }, 401);
    }
    await next();
  };
}
