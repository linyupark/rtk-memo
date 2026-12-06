import { defineConfig } from "astro/config";
import path from "node:path";

// DATA_DIR 由 app 的 buildSite() 注入；本地直接跑 astro build 时回退到仓库根 data/
// 本文件位于 site/，上一级即仓库根
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(import.meta.dirname, "../data");

export default defineConfig({
  outDir: path.join(dataDir, "site"),
  site: process.env.SITE_URL || "http://localhost:8787",
  trailingSlash: "ignore",
  // content 缓存必须随 DATA_DIR 隔离：默认 node_modules/.astro 会在不同数据目录间
  // 复用旧卡片（实测会重发已删除的卡）。挂到 DATA_DIR 下，切目录即换缓存。
  cacheDir: path.join(dataDir, ".system", "astro-cache"),
});
