# dsh-desktop-shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建 dsh-desktop-shell 插件:安装到 web profile 后 `dsh web` 自动弹出 Electron 桌面窗口(带系统托盘/最小化到托盘),卸载后恢复浏览器模式;dsh 引擎零改动。

**Architecture:** dsh 侧一个 Cordis host 插件(`inject: [webServer]`)在服务绑定后 spawn Electron 主进程脚本,窗口加载 `http://127.0.0.1:<port>`(现有 HTTP 服务原封不动)。Electron 侧负责窗口、单实例锁、托盘、窗口状态记忆与退出路径;Electron 退出(exit 0)时插件触发 dsh 优雅退出。任何 electron 缺失/spawn 失败都降级为纯浏览器模式,不阻断 dsh。

**Tech Stack:** Node 24 / npm 11(npmmirror 镜像),TypeScript(tsdown 构建),Electron(win32-x64 二进制,ELECTRON_MIRROR=npmmirror),Cordis 插件规范, vitest 单元测试。

**Spec:** `docs/specs/2026-08-16-dsh-desktop-shell-design.md`

## Global Constraints

- 工作目录:`E:\dsh测试工作区\dsh-desktop-shell\`(独立项目,新 git 仓库或纳入工作区仓库由执行时定;产物路径一律用此根)。
- Windows win32-x64 优先;代码不得硬编码平台路径(除 electron.exe 的已知平台后缀)。
- dsh 引擎零改动:不得修改 `@deepseek-ai/dsh-*` 任何已装包。
- 任何 electron 相关失败必须降级为纯浏览器模式(warn + 打印 URL),绝不抛错阻断 `dsh web` 启动。
- npm 安装必须带 `--cache <workspace 内路径>`(沙箱限制 npm 写系统缓存);Electron 二进制下载必须设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`。
- Electron 主进程脚本保持纯 JS(`src/electron-main.js` 原样复制到 `lib/`),不经过 tsdown 转译。
- 插件名稳定为 `desktop-shell`;配置 schema 用 `@deepseek-ai/schemastery` 的 `z.object` 风格。
- 单元测试用 vitest;测试文件放 `test/`。
- 每个任务末尾提交一次(本仓库为 `E:\dsh测试工作区`,spec 已提交,plan 提交独立)。

---

### Task 1: 项目脚手架 + package.json + 构建配置

**Files:**
- Create: `E:\dsh测试工作区\dsh-desktop-shell\package.json`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\tsconfig.json`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\tsdown.config.ts`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\.gitignore`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\src\invariant.ts`

**Interfaces:**
- Produces: `package.json` 的 `name: "dsh-desktop-shell"`、`dsh.bundle.patch: "./cordis.patch.yml"`、`main: "./lib/index.js"`、`exports` 含 `./electron-main`(指向 `./lib/electron-main.js`)。
- Produces: `src/invariant.ts` 导出 `class DesktopShellError extends Error`。

- [ ] **Step 1: 写 package.json**

```json
{
  "name": "dsh-desktop-shell",
  "version": "0.1.0",
  "description": "Desktop shell for DeepSeek Harness web GUI: auto-open an Electron window with tray on `dsh web`.",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/types/index.d.ts",
  "exports": {
    ".": { "types": "./lib/types/index.d.ts", "default": "./lib/index.js" },
    "./electron-main": "./lib/electron-main.js",
    "./package.json": "./package.json"
  },
  "files": ["lib", "src", "cordis.patch.yml", "assets"],
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "scripts": {
    "build": "tsdown",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "electron": "^37.2.0",
    "@deepseek-ai/schemastery": "^3.18.0"
  },
  "devDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@deepseek-ai/dsh-app-boot": "^0.1.0-rc.6",
    "@deepseek-ai/dsh-base": "^0.1.0-rc.6",
    "tsdown": "0.22.2",
    "typescript": "~5.7.2",
    "vitest": "^3.0.0"
  },
  "license": "MIT"
}
```

> 注:electron 版本以 `npm view electron version --cache <workspace cache>` 实测结果为准(镜像最新为 43.4.0);若 43.x 安装失败,回退到 `^37.2.0`。执行时先查再写死。

- [ ] **Step 2: 写 tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "outDir": "lib",
    "types": ["node"]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

- [ ] **Step 3: 写 tsdown.config.ts**

```ts
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  outDir: "lib",
  dts: true,
  clean: true
});
```

- [ ] **Step 4: 写 .gitignore**

```
node_modules/
lib/
*.tgz
.npm-cache/
```

- [ ] **Step 5: 写 src/invariant.ts**

```ts
/** Error type for desktop-shell host plugin failures (always degraded, never fatal). */
export class DesktopShellError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DesktopShellError";
  }
}
```

- [ ] **Step 6: 安装依赖并构建验证**

```bash
cd E:\dsh测试工作区\dsh-desktop-shell
npm view electron version --cache E:\dsh测试工作区\.npm-cache
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install --cache E:\dsh测试工作区\.npm-cache
npm run build
```

Expected: `npm install` 成功(含 electron 二进制下载);`npm run build` 生成 `lib/index.js` + `lib/index.d.ts`。

- [ ] **Step 7: 提交**

```bash
git add package.json tsconfig.json tsdown.config.ts .gitignore src/invariant.ts
git commit -m "chore: scaffold dsh-desktop-shell project"
```

---

### Task 2: host 插件核心(src/index.ts)

**Files:**
- Create: `E:\dsh测试工作区\dsh-desktop-shell\src\index.ts`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\cordis.patch.yml`

**Interfaces:**
- Consumes: `ctx.webServer.port`(来自 `@deepseek-ai/dsh-host-webserver` 的 `webServer` 服务)、`ctx.webStartup?.desktop`(来自 web-startup,可选)、`process.env.DSH_DESKTOP`。
- Consumes: `DesktopShellError`(Task 1)。
- Produces:
  - `export function resolveElectronPath(): string | undefined` — 返回 electron.exe 绝对路径;找不到返回 undefined。
  - `export function buildWindowUrl(port: number): string` — 返回 `http://127.0.0.1:<port>`。
  - `export function shouldSpawn(config, env, webStartup): boolean` — 三个禁用源任一为真则 false。
  - `export function onChildExit(code: number | null, exitOnClose: boolean): "exit-dsh" | "keep-running"` — exit 0 且 exitOnClose → "exit-dsh";其余 → "keep-running"。
  - `export const name = "desktop-shell"`;`export const inject = ["webServer"]`;`export const Config`(schemastery z.object);`export function apply(ctx, config): void`。

- [ ] **Step 1: 写 cordis.patch.yml**

```yaml
# dsh-desktop-shell bundle patch: one host row spawning the Electron desktop window.
# Applied to the web profile after dsh-web-app rows; injects webServer so the
# window opens only after the HTTP service is bound.

- id: desktop-shell
  name: './lib/index.js'
  inject: [webServer]
  config:
    enabled: true
    exitOnClose: true
```

- [ ] **Step 2: 写 src/index.ts(完整实现)**

```ts
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import z from "@deepseek-ai/schemastery";
import { DesktopShellError } from "./invariant.js";

/** Stable Cordis plugin name. */
export const name = "desktop-shell";
/** Services required before the window can open. */
export const inject = ["webServer"];

const require = createRequire(import.meta.url);

export const Config = z.object({
  enabled: z.boolean().default(true),
  electronPath: z.string().optional(),
  exitOnClose: z.boolean().default(true)
});

export type DesktopShellConfig = z.infer<typeof Config>;

/** Path to this plugin's Electron main script (copied verbatim to lib/). */
function electronMainScript(): string {
  return fileURLToPath(new URL("./electron-main.js", import.meta.url));
}

/**
 * Resolve the Electron executable. Priority: explicit config → ELECTRON_OVERRIDE_DIST_PATH
 * → require.resolve("electron") + platform suffix. Returns undefined when unavailable.
 */
export function resolveElectronPath(config?: { electronPath?: string }): string | undefined {
  if (config?.electronPath) return config.electronPath;
  const override = process.env.ELECTRON_OVERRIDE_DIST_PATH;
  if (override) return override;
  try {
    const electronEntry = require.resolve("electron");
    const distPath = electronEntry.slice(0, electronEntry.lastIndexOf("/"));
    return process.platform === "win32"
      ? `${distPath}/dist/electron.exe`
      : `${distPath}/dist/electron`;
  } catch {
    return undefined;
  }
}

/** Canonical local URL of the web GUI. */
export function buildWindowUrl(port: number): string {
  return `http://127.0.0.1:${String(port)}`;
}

/**
 * Whether to spawn the desktop window. Disabled when config.enabled is false,
 * DSH_DESKTOP=0, or the web app was invoked with --no-desktop (webStartup.desktop === false).
 */
export function shouldSpawn(
  config: { enabled: boolean },
  env: NodeJS.ProcessEnv = process.env,
  webStartup?: { desktop?: boolean }
): boolean {
  if (!config.enabled) return false;
  if (env.DSH_DESKTOP === "0") return false;
  if (webStartup?.desktop === false) return false;
  return true;
}

/**
 * Decide dsh's fate when the Electron child exits.
 * exit 0 (tray Quit) + exitOnClose → tear down dsh; anything else → keep serving browser mode.
 */
export function onChildExit(code: number | null, exitOnClose: boolean): "exit-dsh" | "keep-running" {
  return code === 0 && exitOnClose ? "exit-dsh" : "keep-running";
}

/** Start the Electron window as a child of the dsh process. */
export function spawnDesktop(electronPath: string, mainScript: string, url: string): ReturnType<typeof spawn> {
  return spawn(electronPath, [mainScript, "--url", url], {
    stdio: "ignore",
    detached: false
  });
}

/** Hook dsh shutdown onto the child's exit. */
export function watchChildExit(
  child: ReturnType<typeof spawn>,
  exitOnClose: boolean,
  onExitDsh: () => void,
  logger: { warn: (msg: string) => void }
): void {
  child.on("exit", (code) => {
    const decision = onChildExit(code, exitOnClose);
    if (decision === "exit-dsh") onExitDsh();
    else logger.warn(`desktop-shell: electron exited with code ${String(code)}; keeping dsh in browser mode`);
  });
  child.on("error", (err) => {
    logger.warn(`desktop-shell: failed to start electron: ${err.message}`);
  });
}

/** Plugin entry: spawn Electron after the web server binds; degrade on any failure. */
export function apply(ctx: any, config: DesktopShellConfig): void {
  const url = buildWindowUrl(ctx.webServer.port);
  if (!shouldSpawn(config, process.env, ctx.webStartup)) {
    ctx.logger.info(`desktop-shell: disabled; browser mode at ${url}`);
    return;
  }
  try {
    const electronPath = resolveElectronPath(config);
    if (electronPath === undefined) {
      ctx.logger.warn(`desktop-shell: electron not found; browser mode at ${url}`);
      return;
    }
    const child = spawnDesktop(electronPath, electronMainScript(), url);
    watchChildExit(child, config.exitOnClose, () => {
      ctx.logger.info("desktop-shell: window closed, shutting down dsh");
      void ctx.scope.active?.stop?.();
    }, ctx.logger);
    ctx.logger.info(`desktop-shell: desktop window opening at ${url}`);
  } catch (err) {
    ctx.logger.warn(`desktop-shell: ${err instanceof Error ? err.message : String(err)}; browser mode at ${url}`);
  }
}
```

> 注:`ctx.scope.active?.stop?.()` 的具体调用方式以 Cordis 4 实际 API 为准;若该 API 不存在,降级方案:在 `apply` 里 `process.on('SIGTERM')` 不适用时,使用 `ctx.loader.await().then(...)` 后调用 loader 暴露的 stop;执行时查 `@deepseek-ai/cordis` 的 Service 关闭 API 并填实。

- [ ] **Step 3: 构建验证**

```bash
npm run build
```

Expected: `lib/index.js` 生成,无 TS 错误。

- [ ] **Step 4: 提交**

```bash
git add src/index.ts cordis.patch.yml
git commit -m "feat: desktop-shell host plugin (spawn electron, degrade on failure)"
```

---

### Task 3: Electron 主进程脚本

**Files:**
- Create: `E:\dsh测试工作区\dsh-desktop-shell\src\electron-main.js`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\assets\icon.png`(128x128;可用脚本生成或放置占位 PNG)

**Interfaces:**
- Consumes: argv `--url <url>`。
- Produces: `lib/electron-main.js`(构建脚本复制;Task 2 的 `electronMainScript()` 引用它)。行为:窗口、单实例锁、托盘、状态记忆、退出路径。

- [ ] **Step 1: 写 src/electron-main.js**

```js
// Electron main process for dsh-desktop-shell.
// Loaded via `electron <this-file> --url http://127.0.0.1:<port>`.
const { app, BrowserWindow, Tray, Menu, dialog } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--url") args.url = argv[i + 1];
  }
  return args;
}

function log(msg) {
  try {
    const line = `[${new Date().toISOString()}] ${msg}\n`;
    fs.appendFileSync(path.join(app.getPath("userData"), "desktop.log"), line);
  } catch { /* logging must never crash */ }
}

const args = parseArgs(process.argv.slice(2));
if (!args.url) {
  console.error("dsh-desktop-shell: --url is required");
  app.exit(2);
}

let isQuitting = false;
let mainWindow = null;
let tray = null;
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");

function loadWindowState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), "utf8"));
  } catch {
    return { width: 1280, height: 800 };
  }
}

function saveWindowState(win) {
  try {
    const [x, y] = win.getPosition();
    const [width, height] = win.getSize();
    fs.writeFileSync(stateFile(), JSON.stringify({ x, y, width, height }));
  } catch { /* ignore */ }
}

function createWindow() {
  const state = loadWindowState();
  mainWindow = new BrowserWindow({
    ...state,
    title: "DeepSeek Harness",
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
    icon: path.join(__dirname, "..", "assets", "icon.png")
  });

  mainWindow.loadURL(args.url);
  mainWindow.webContents.on("did-fail-load", (_e, code, desc) => {
    log(`did-fail-load ${code} ${desc}`);
    dialog.showErrorBox("DeepSeek Harness", `Failed to load ${args.url}\n(${code}) ${desc}`);
    app.exit(1);
  });

  // Close → hide to tray unless quitting.
  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  const saveTimer = null;
  mainWindow.on("resize", () => { if (!saveTimer) setTimeout(() => { saveWindowState(mainWindow); }, 400); });
  mainWindow.on("move", () => { if (!saveTimer) setTimeout(() => { saveWindowState(mainWindow); }, 400); });
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, "..", "assets", "icon.png");
    tray = new Tray(iconPath);
    tray.setToolTip("DeepSeek Harness");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "打开主窗口", click: () => { mainWindow.show(); mainWindow.focus(); } },
      { type: "separator" },
      { label: "退出", click: () => { isQuitting = true; app.quit(); } }
    ]));
    tray.on("click", () => { mainWindow.show(); mainWindow.focus(); });
  } catch (err) {
    log(`tray init failed: ${err.message}`);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
    createWindow();
    createTray();
    app.on("activate", () => { if (mainWindow === null) createWindow(); else mainWindow.show(); });
  });
  app.on("before-quit", () => { isQuitting = true; });
  app.on("window-all-closed", (e) => {
    // Tray keeps the app alive; on macOS convention we still exit on Quit only.
    if (isQuitting) app.exit(0);
  });
}
```

- [ ] **Step 2: 生成 128x128 icon.png**

用 PowerShell 生成一个纯色圆角占位图标(或从 dsh 品牌色画一个简单方块),保存为 `assets/icon.png`。示例(PowerShell + System.Drawing):

```powershell
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap(128,128)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::FromArgb(30,58,138))
$font = New-Object System.Drawing.Font("Arial",28,[System.Drawing.FontStyle]::Bold)
$g.DrawString("DSH",$font,[System.Drawing.Brushes]::White,20,40)
$bmp.Save("E:\dsh测试工作区\dsh-desktop-shell\assets\icon.png")
```

> 若 System.Drawing 在无桌面会话不可用,退化为任意有效的 128x128 PNG(如 1x1 拉伸)。图标仅为托盘/任务栏可见性,不影响功能。

- [ ] **Step 3: 复制 electron-main.js 到 lib/ 并加入构建**

在 package.json `scripts.build` 里把复制步骤加上(tsdown 只管 TS):

```json
"build": "tsdown && node scripts/copy-electron-main.mjs"
```

创建 `scripts/copy-electron-main.mjs`:

```js
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("lib", { recursive: true });
copyFileSync("src/electron-main.js", "lib/electron-main.js");
```

- [ ] **Step 4: 构建验证**

```bash
npm run build
Test-Path lib/electron-main.js
```

Expected: `lib/electron-main.js` 存在且与 `src/electron-main.js` 一致。

- [ ] **Step 5: 提交**

```bash
git add src/electron-main.js assets/icon.png scripts/copy-electron-main.mjs package.json
git commit -m "feat: electron main process (window, tray, single-instance, state memory)"
```

---

### Task 4: 单元测试(host 插件)

**Files:**
- Create: `E:\dsh测试工作区\dsh-desktop-shell\test\index.test.ts`

**Interfaces:**
- Consumes: `resolveElectronPath`, `buildWindowUrl`, `shouldSpawn`, `onChildExit`, `spawnDesktop`, `watchChildExit`(Task 2)。

- [ ] **Step 1: 写测试**

```ts
import { describe, expect, it } from "vitest";
import {
  buildWindowUrl,
  onChildExit,
  resolveElectronPath,
  shouldSpawn,
  watchChildExit
} from "../src/index.js";

describe("buildWindowUrl", () => {
  it("builds the loopback URL with the given port", () => {
    expect(buildWindowUrl(3080)).toBe("http://127.0.0.1:3080");
  });
});

describe("shouldSpawn", () => {
  it("spawns by default", () => {
    expect(shouldSpawn({ enabled: true }, {}, undefined)).toBe(true);
  });
  it("respects config.enabled=false", () => {
    expect(shouldSpawn({ enabled: false }, {}, undefined)).toBe(false);
  });
  it("respects DSH_DESKTOP=0", () => {
    expect(shouldSpawn({ enabled: true }, { DSH_DESKTOP: "0" }, undefined)).toBe(false);
  });
  it("respects --no-desktop (webStartup.desktop=false)", () => {
    expect(shouldSpawn({ enabled: true }, {}, { desktop: false })).toBe(false);
  });
});

describe("onChildExit", () => {
  it("exit 0 + exitOnClose tears dsh down", () => {
    expect(onChildExit(0, true)).toBe("exit-dsh");
  });
  it("non-zero exit keeps dsh running", () => {
    expect(onChildExit(1, true)).toBe("keep-running");
  });
  it("exit 0 without exitOnClose keeps dsh running", () => {
    expect(onChildExit(0, false)).toBe("keep-running");
  });
});

describe("resolveElectronPath", () => {
  it("honors explicit config", () => {
    expect(resolveElectronPath({ electronPath: "C:/x/electron.exe" })).toBe("C:/x/electron.exe");
  });
  it("returns undefined when electron is not installed", () => {
    // ELECTRON_OVERRIDE_DIST_PATH unset; require.resolve("electron") throws in this test env.
    const prev = process.env.ELECTRON_OVERRIDE_DIST_PATH;
    delete process.env.ELECTRON_OVERRIDE_DIST_PATH;
    expect(resolveElectronPath({})).toBeUndefined();
    if (prev !== undefined) process.env.ELECTRON_OVERRIDE_DIST_PATH = prev;
  });
});

describe("watchChildExit", () => {
  it("calls onExitDsh when exit code is 0 and exitOnClose is true", () => {
    const child = new (require("node:events").EventEmitter)();
    let exited = false;
    watchChildExit(child, true, () => { exited = true; }, { warn: () => {} });
    child.emit("exit", 0);
    expect(exited).toBe(true);
  });
  it("warns and keeps running on non-zero exit", () => {
    const child = new (require("node:events").EventEmitter)();
    const warns: string[] = [];
    watchChildExit(child, true, () => {}, { warn: (m: string) => warns.push(m) });
    child.emit("exit", 1);
    expect(warns.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: 运行测试**

```bash
npm test
```

Expected: 全部 PASS。

- [ ] **Step 3: 提交**

```bash
git add test/index.test.ts
git commit -m "test: cover desktop-shell host plugin logic"
```

---

### Task 5: 安装到 web profile 并端到端验证

**Files:**
- Modify: `E:\dsh测试工作区\dsh-desktop-shell\package.json`(如需改 bundle 引用方式)
- Modify: `C:\Users\XHDN\.dsh\profiles\web\cordis.patch.yml`(安装插件行;验证后提交到仓库说明)

**Interfaces:**
- Consumes: Task 2/3 产物。

- [ ] **Step 1: 安装插件到 web profile**

方式 A(推荐,同 task-board 的「本地路径符号链接」):

```bash
cd C:\Users\XHDN\.dsh\profiles\web
# 在 package.json dependencies 加 "dsh-desktop-shell": "file:E:/dsh测试工作区/dsh-desktop-shell"
npm install --cache E:\dsh测试工作区\.npm-cache
# 在 bundles 数组加 "dsh-desktop-shell"
```

方式 B(tgz):

```bash
cd E:\dsh测试工作区\dsh-desktop-shell
npm pack
# 将 tgz 拷到 profile 目录,按 deepseek-token-dashboard 方式 file: 引用
```

- [ ] **Step 2: 启动验证**

```bash
dsh web
```

Expected:
1. 控制台打印 `dsh web: http://127.0.0.1:3080` 后,自动弹出 Electron 窗口,标题「DeepSeek Harness」,加载 dsh 界面。
2. 关窗(X)→ 窗口隐藏,系统托盘出现图标。
3. 托盘「打开主窗口」→ 窗口恢复。
4. 托盘「退出」→ 窗口关闭且 dsh 进程退出(整个终端命令结束)。
5. 重复运行 `dsh web` → 第二个实例不弹新窗,聚焦已有窗口。

- [ ] **Step 3: 验证降级与开关**

```bash
dsh web --no-desktop
# Expected: 无窗口弹出,打印 URL,浏览器可访问

$env:DSH_DESKTOP="0"; dsh web
# Expected: 同上

# 卸载验证:从 profile package.json 移除依赖 + 移除 patch 行 → dsh web 完全恢复原状
```

- [ ] **Step 4: 修复发现的问题并回归**

若某一步失败,按 systematic-debugging 定位修复;修复后重跑 Step 2/3 全部清单。窗口状态记忆验证:改窗口大小 → 退出 → 重开,窗口大小保持。

- [ ] **Step 5: 提交(仓库内)**

```bash
git add package.json README.md docs
git commit -m "docs: installation and verification notes for dsh-desktop-shell"
```

---

### Task 6: README + 交付物打包

**Files:**
- Create: `E:\dsh测试工作区\dsh-desktop-shell\README.md`
- Create: `E:\dsh测试工作区\dsh-desktop-shell\README.zh.md`(可选,中文主文档即可)

- [ ] **Step 1: 写 README.md(中文)**

内容:功能、安装(ELECTRON_MIRROR + npm install + build)、profile 接入(dependencies + bundles + patch)、使用(dsh web 自动弹窗;--no-desktop / DSH_DESKTOP=0 开关)、托盘说明、卸载步骤、故障排查(桌面不开:检查 electron 是否装好、desktop.log;降级说明)。

- [ ] **Step 2: 打包 tgz**

```bash
npm pack
```

Expected: `dsh-desktop-shell-0.1.0.tgz` 生成;内容含 lib/、assets/、cordis.patch.yml、src/。

- [ ] **Step 3: 提交**

```bash
git add README.md
git commit -m "docs: add README and packaging for dsh-desktop-shell"
```

---

## Self-Review 结果

- **Spec 覆盖**:目标(§1)→ Task 1-6;架构(§3)→ Task 2/3;Electron 获取与降级(§5)→ Task 1/2/5;错误处理(§6)→ Task 2/3/5;测试(§7)→ Task 4/5;不做清单(§8)未实现任何被排除项;交付物(§9)→ Task 5/6。托盘需求(追加)→ Task 3。
- **占位符检查**:`ctx.scope.active?.stop?.()` 标注了 Cordis API 不确定点,执行时按实际 API 填实;electron 版本标注实测后写死。其余无 TBD。
- **类型一致性**:`resolveElectronPath(config?: { electronPath?: string })`、`buildWindowUrl(port: number): string`、`shouldSpawn(config, env, webStartup): boolean`、`onChildExit(code, exitOnClose): "exit-dsh" | "keep-running"`、`spawnDesktop(electronPath, mainScript, url)`、`watchChildExit(child, exitOnClose, onExitDsh, logger)` 在 Task 2 定义、Task 4 消费,签名一致。
