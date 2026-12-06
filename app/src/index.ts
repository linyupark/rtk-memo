import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { config } from "./config.js";
import { ensureDirs } from "./store/paths.js";
import { apiRoutes } from "./api/routes.js";
import { serveSite, buildSite, siteBuilt } from "./site.js";
import { startScheduler } from "./scheduler.js";
import { runPipeline, isPipelineRunning } from "./pipeline.js";

ensureDirs();

const app = new Hono();

app.get("/healthz", (c) =>
  c.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    archiveRunning: isPipelineRunning(),
    siteBuilt: siteBuilt(),
  }),
);

app.route("/api/v1", apiRoutes);
serveSite(app);

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`rtk-memo listening on http://localhost:${info.port} (DATA_DIR=${config.dataDir})`);
});

// 站点产物缺失（首次启动）→ 先补一次构建
if (!siteBuilt()) {
  console.log("[site] no build output found, building initial site…");
  buildSite()
    .then((ms) => console.log(`[site] initial build done in ${ms}ms`))
    .catch((err) => console.error("[site] initial build failed:", err));
}

startScheduler();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`\n[shutdown] ${signal} received`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
