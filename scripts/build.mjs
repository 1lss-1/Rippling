#!/usr/bin/env node
/**
 * 跨平台构建脚本（Windows / macOS / Linux 通用）
 *
 * 原来的 build 脚本用的是 Unix 的 `cp -r`，在 Windows 的 cmd.exe 里不存在，
 * 会直接报 "'cp' 不是内部或外部命令"。这里改用 Node 自带的 fs.cpSync，
 * 不再依赖任何 shell 的复制命令。
 *
 * 流程（与旧脚本等价）：
 *   1. 把 src/ 下的后端目录复制到仓库根
 *      （Pages 版 `wrangler pages deploy` 需要根目录的 functions/ 等；
 *       这些副本已在 .gitignore 中忽略）
 *   2. 在 src/frontend 里 npm install + npm run build，
 *      产物由 vite 输出到仓库根的 public/
 *   3. 把 archive/ 复制到 public/archive/
 *      （归档读端通过 SITE_URL/archive/... fetch 加密文件，
 *        而 Worker 的静态资源目录是 public/，不复制就会 404）
 */

import { cpSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 需要从 src/ 复制到仓库根的目录（顺序与旧脚本一致） */
const dirsToCopy = [
  "functions",
  "auth",
  "config",
  "db",
  "middleware",
  "routes",
  "shared",
  "utils",
];

for (const dir of dirsToCopy) {
  const from = path.join(root, "src", dir);
  const to = path.join(root, dir);

  if (!existsSync(from)) {
    console.warn(`[build] 跳过不存在的目录：src/${dir}`);
    continue;
  }

  cpSync(from, to, { recursive: true });
  console.log(`[build] 已复制 src/${dir} -> ${dir}`);
}

const frontendDir = path.join(root, "src", "frontend");

run("npm install", frontendDir);
run("npm run build", frontendDir);

// ============================================================
//  归档文件：必须进静态资源目录
// ============================================================
//
// 归档读端（src/db/post.ts、src/db/timeline.ts、src/db/archiveViewer.ts 等）
// 是通过 `fetch(`${SITE_URL}/archive/YYYY-MM-DD/类型/ID.json`)` 取加密文件的，
// 而 wrangler.worker.jsonc 的 assets.directory 是 ./public。
// 不把 archive/ 复制进去，线上访问 /archive/... 会落到 SPA 兜底页（index.html），
// JSON 解析/解密必然失败 —— 归档查看器报「读取失败」，归档回退静默失效。
//
// 必须放在 vite 构建之后：vite 的 emptyOutDir=false 不会清空 public/，
// 但放在之后语义更明确（构建产物与归档副本互不覆盖）。
const archiveSrc = path.join(root, "archive");
const archiveDest = path.join(root, "public", "archive");

if (existsSync(archiveSrc)) {
  cpSync(archiveSrc, archiveDest, { recursive: true });
  console.log("[build] 已复制 archive -> public/archive");
} else {
  console.warn("[build] 跳过不存在的目录：archive/");
}

/**
 * 在指定目录执行命令，输出直接透传到当前终端。
 * Windows 上 execSync 通过 cmd.exe 执行，能正确解析 npm.cmd。
 */
function run(command, cwd) {
  console.log(`\n[build] ${cwd} $ ${command}`);
  execSync(command, { cwd, stdio: "inherit", shell: true });
}
