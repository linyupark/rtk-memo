import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Hono } from "hono";
import { config } from "./config.js";
import { paths } from "./store/paths.js";

const require = createRequire(import.meta.url);

function siteRoot(): string {
  // monorepo 布局：app/src/site.ts → 仓库根/site
  return path.resolve(fileURLToPath(new URL("../../site", import.meta.url)));
}

function astroEntry(): string {
  // astro 5.x 的 exports 表不暴露 ./bin/astro.js，经 package.json 定位入口
  const pkgDir = path.dirname(require.resolve("astro/package.json"));
  const entry = path.join(pkgDir, "astro.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`astro CLI entry not found at ${entry}`);
  }
  return entry;
}

// 全局构建串行化：启动初始构建、归档触发、手动触发共用一把隐式锁，
// 避免并发 astro build 写同一产物目录
let buildChain: Promise<unknown> = Promise.resolve();

/** 运行 astro build，产物输出到 DATA_DIR/site。返回构建耗时 ms。 */
export function buildSite(): Promise<number> {
  const run = buildChain.then(
    () => doBuild(),
    () => doBuild(),
  );
  buildChain = run;
  return run;
}

async function doBuild(): Promise<number> {
  const started = Date.now();
  const astroJs = astroEntry();
  const root = siteRoot();
  if (!fs.existsSync(root)) {
    throw new Error(`site directory not found at ${root} — deploy the full rtk-memo repo`);
  }
  // content store 缓存不感知集合清空（glob loader 空目录时提前 return，旧条目滞留，
  // 已删除的卡会继续发布）→ 每次构建前整体清空。每日一 build，缓存无收益，换确定性。
  fs.rmSync(path.join(config.dataDir, ".system", "astro-cache"), { recursive: true, force: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [astroJs, "build"], {
      cwd: root,
      env: { ...process.env, DATA_DIR: config.dataDir },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stdout.on("data", (d) => process.stdout.write(`[astro] ${d}`));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`astro build exited ${code}: ${stderr.slice(-2000)}`));
        return;
      }
      // cacheDir 在项目外时，Astro 会把 content layer 中间产物写进 outDir 根，
      // 其中含未脱敏正文数据——构建后清除，保证公开目录只有页面资产
      try {
        for (const name of ["collections", "content-assets.mjs", "content-modules.mjs"]) {
          fs.rmSync(path.join(paths.site, name), { recursive: true, force: true });
        }
        // IndexNow key 文件放站点根（Bing 等引擎验证提交身份用）
        if (config.indexnowKey) {
          fs.writeFileSync(
            path.join(paths.site, `${config.indexnowKey}.txt`),
            config.indexnowKey,
            "utf-8",
          );
        }
      } catch (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
  return Date.now() - started;
}

/** 把站点产物挂到 Hono 上（API 路由之后挂载，只兜静态请求）。 */
export function serveSite(app: Hono): void {
  // 绝对路径，不依赖进程 cwd
  app.use("*", serveStatic({ root: paths.site }));
}

export function siteBuilt(): boolean {
  return fs.existsSync(path.join(paths.site, "index.html"));
}
