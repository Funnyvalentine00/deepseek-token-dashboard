# dsh-desktop-shell 设计文档(桌面版 dsh)

> 日期:2026-08-16
> 状态:已批准(用户在对话中确认方案,并追加「系统托盘、最小化到托盘」需求)
> 关联:实现计划 `docs/plans/2026-08-16-dsh-desktop-shell.md`

## 1. 目标

把一个普通 dsh Web 部署(`dsh --profile web`,浏览器访问 `http://127.0.0.1:3080`)
变成**桌面应用形态**:安装本插件后,`dsh web` 启动时自动弹出原生 Electron
窗口呈现现有 dsh 界面,带系统托盘与最小化到托盘;卸载插件后完全恢复纯浏览器模式。
dsh 引擎代码零改动。

## 2. 形态与放置

- **形态**:dsh 插件(`dsh bundle`),独立项目,完全自研,不依赖任何第三方
  dsh 插件仓库。
- **放置**:`E:\dsh测试工作区\dsh-desktop-shell\`,与 `deepseek-token-dashboard`
  同一维护模式(独立包 + cordis.patch.yml + 可发布 tgz)。
- **技术**:Electron 包装;壳加载本地 HTTP 服务(dsh 现有 webServer 原封不动)。
- **平台**:Windows(本机 win32-x64)。不承诺跨平台,但代码不写死平台相关路径。

## 3. 架构

```
dsh web (Node/Cordis 进程,零改动)
 ├─ 现有 webServer 服务 (127.0.0.1:3080, /api, WebSocket, dist 静态)
 └─ [新增] desktop-shell 插件行 (cordis.patch.yml)
      ├─ inject: [webServer]  → 服务绑定完成后才 spawn
      ├─ spawn: electron 主进程脚本 (node_modules/electron/dist/electron.exe)
      │     └─ 参数: --url http://127.0.0.1:<port> --ws <同端口复用>
      └─ 监听子进程退出 → 触发 dsh 优雅退出 (app.quit 流程)
           └─ Electron 主进程:
                ├─ BrowserWindow → loadURL(http://127.0.0.1:port)
                ├─ 窗口标题/图标/任务栏/窗口大小记忆 (持久化到 dshHome)
                ├─ 单实例锁 (requestSingleInstanceLock, 重复启动聚焦已有窗口)
                ├─ 系统托盘 (Tray + 菜单: 打开主窗口 / 退出)
                ├─ 关窗事件 → 隐藏到托盘 (不退出), 托盘「退出」才真正退出
                └─ 退出 → 进程 exit code 0 → dsh 插件感知 → dsh 优雅退出
```

### 3.1 通信方式

壳加载本地 HTTP 服务:Electron 窗口直接访问 `http://127.0.0.1:<port>`。
dsh 的 `/api`(fetch/SSE)与 WebSocket 下链路完全走现有通道,无 IPC 桥、无
`file://` 加载、无对 dsh 传输层的任何改造。这是用户确认的路线(轻量、稳)。

### 3.2 进程生命周期

| 事件 | 行为 |
|------|------|
| `dsh web` 启动 | webServer 绑定 → 插件 spawn Electron(带 URL) |
| Electron 窗口关闭 (X) | 窗口隐藏到托盘,dsh 服务继续运行 |
| 托盘菜单「打开主窗口」 | 恢复/聚焦主窗口 |
| 托盘菜单「退出」 | `app.quit()` → Electron 进程退出(exit 0) |
| Electron 进程退出(exit 0) | 插件监听 `child.on('exit')` → 触发 dsh 优雅退出,整个 dsh 结束 |
| Electron 进程退出(非 0) | 插件不关闭 dsh,打印日志,降级为浏览器模式 |
| 重复启动 | 单实例锁:新实例把 URL 发给已有实例并退出自身 |
| Electron 启动失败/下载失败 | 降级:不弹窗,打印 URL,行为等同普通 `dsh web` |

## 4. 插件组件

### 4.1 host 插件(dsh 侧)

文件:`src/index.ts`(构建后 `lib/index.js`),Cordis 普通插件。

- 名称:`desktop-shell`(稳定 Cordis 插件名)。
- `inject: ["webServer"]` —— 与 `web-app` 行一致的挂载时机。
- 职责:
  1. 读取配置:`enabled`(默认 true)、`electronPath`(可选覆盖)、`args`。
  2. 组装 URL:`http://127.0.0.1:<ctx.webServer.port>`。
  3. 解析 Electron 可执行文件路径(默认走 `require.resolve('electron')` 的
     `electron.exe`;失败则尝试 `ELECTRON_OVERRIDE_DIST_PATH` 环境变量)。
  4. `spawn(electronPath, [mainScript, '--url', url], { stdio: 'ignore' })`。
  5. `child.on('exit', code)` → `code === 0` 时(托盘「退出」的正常路径)触发
     dsh 优雅关闭流程,让 dsh 进程退出;`code !== 0`(渲染失败等异常路径)时
     不关闭 dsh,降级为浏览器模式继续服务。
  6. 全程 try/catch:任何失败(找不到 electron、spawn 报错)都降级——
     仅 `console.warn` 一条提示,绝不让 dsh 启动失败。
- 配置 schema(继承官方 `z.object` 风格):

```ts
const Config = z.object({
  enabled: z.boolean().default(true),          // false 则完全不 spawn
  electronPath: z.string().optional(),          // 覆盖 Electron 可执行文件
  exitOnClose: z.boolean().default(true)        // Electron 退出时 dsh 一起退出
});
```

- 开关:
  - 命令行:`dsh web --no-desktop` → `webStartup` 注入 `desktop: false` → 插件
    收到后跳过 spawn(等效 enabled=false)。
  - 环境变量:`DSH_DESKTOP=0` 同样禁用。
  - 实现:插件在 `apply` 时检查 `ctx.webStartup?.desktop === false` 或
    `process.env.DSH_DESKTOP === '0'`。

### 4.2 Electron 主进程脚本

文件:`src/electron-main.js`(构建后复制到 `lib/electron-main.js`;纯 JS,不经过
tsdown,直接在插件里以 `file:` 形式引用)。

职责:

1. **解析参数**:`--url <url>`(必填)、`--port <port>`(冗余,用于日志)。
2. **单实例锁**:`app.requestSingleInstanceLock()`;失败则 `app.quit()`。
   成功则 `app.on('second-instance')` → 聚焦已有窗口(restore + focus)。
3. **创建窗口**:
   - `width/height/x/y` 从 `app.getPath('userData')/window-state.json` 恢复
     (默认 1280x800,居中);`resizable: true`;`autoHideMenuBar: true`。
   - `webPreferences`: `nodeIntegration: false`, `contextIsolation: true`。
   - `title`: 「DeepSeek Harness」;图标:插件包内 `assets/icon.png`(128px,
     生成一个简单图标)。
4. **加载**:`win.loadURL(url)`;`win.webContents.on('did-fail-load')` → 弹
   dialog 提示并退出(exit 1)。
5. **窗口状态记忆**:`win.on('resize'/'move'/'close')` 节流写入 window-state.json。
6. **托盘**:
   - `Tray` + 菜单:「打开主窗口」(show+focus)、「退出」(app.quit())。
   - `win.on('close', e)` → 若非退出流程(`isQuitting` 为 false),`e.preventDefault()`
     + `win.hide()`(最小化到托盘)。关闭行为不分首次/后续,一律走托盘。
7. **退出路径**:托盘「退出」→ `app.quit()` → `before-quit` 里
   `isQuitting = true` → 窗口 close 不再拦截 → 进程 exit 0。
8. **日志**:写入 `app.getPath('userData')/desktop.log`(追加,简单时间戳行),
   便于排查 spawn 失败(实际 spawn 失败发生在 dsh 侧,Electron 侧日志用于
   渲染失败等)。

### 4.3 包结构

```
dsh-desktop-shell/
├── package.json           # name: dsh-desktop-shell; dsh.bundle.patch: cordis.patch.yml
├── cordis.patch.yml       # 插件行: id: desktop-shell, name: './lib/index.js'
├── tsconfig.json
├── tsdown.config.ts       # 构建 src/index.ts → lib/
├── src/
│   ├── index.ts           # host 插件
│   ├── electron-main.js   # Electron 主进程(原样复制到 lib/)
│   └── invariant.ts       # (可选)错误类型
├── assets/
│   └── icon.png           # 128x128 应用图标
├── lib/                   # 构建产物(提交与否见实现计划)
└── test/
    └── index.test.ts      # host 插件单元测试(vitest)
```

### 4.4 cordis.patch.yml

```yaml
- id: desktop-shell
  name: './lib/index.js'
  inject: [webServer]
  config:
    enabled: true
    exitOnClose: true
```

> 注:官方插件以 npm 包名引用(`@deepseek-ai/dsh-xxx`),本地开发期用相对路径
> `./lib/index.js` 最直接;发布为包后改为包名。实现计划里锁定一种并保持一致。

## 5. Electron 获取与降级

- 安装方式:插件声明 `electron` 为正式 `dependencies`(锁本机 npmmirror 镜像可
  获取的最新稳定版;已实测镜像最新为 43.4.0,计划以安装时实测为准并写入
  package.json 的精确版本)。
  安装时通过 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 下载
  win32-x64 二进制(本机已实测镜像可达,HEAD 200)。
- 安装指引:在插件 README 写明 Windows 安装命令:

```bash
cd dsh-desktop-shell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
npm run build
```

- **降级链**(任一环节失败都不阻断 dsh):
  1. 找不到 `electron` 包 / `electron.exe` → warn + 打印 URL(等同普通 web)。
  2. `spawn` 抛错(如 ENOENT)→ warn + 打印 URL。
  3. Electron 启动后渲染失败 → Electron 侧 dialog + exit 1 → dsh 侧收到退出,
     按 `exitOnClose` 处理(exit 1 时不关闭 dsh,仅打印日志,避免渲染失败把
     dsh 一起带走——**降级时 dsh 继续服务浏览器访问**)。

## 6. 错误处理与边界

| 场景 | 处理 |
|------|------|
| electron 未安装 | warn + 打印 URL,继续浏览器模式 |
| 端口被占用(dsh 自己会失败,与本插件无关) | 不处理 |
| `--url` 缺失 | Electron 侧报错退出(exit 2) |
| 渲染失败(did-fail-load) | dialog + exit 1;dsh 侧不因 exit 1 关闭 |
| 窗口状态文件损坏 | JSON.parse 失败 → 用默认 1280x800 |
| 重复启动 | 单实例锁,聚焦已有窗口 |
| 托盘图标加载失败 | 继续运行,无图标(托盘菜单不可用但窗口正常) |
| `DSH_DESKTOP=0` / `--no-desktop` | 完全不 spawn,等同未装插件 |

## 7. 测试

- **单元测试(vitest, host 插件)**:
  - `resolveElectronPath()`:存在/不存在/环境变量覆盖。
  - `buildWindowUrl(port)`:返回 `http://127.0.0.1:<port>`。
  - `shouldSpawn(config, env, webStartup)`:enabled=false / DSH_DESKTOP=0 /
    `--no-desktop` 任一为真则不 spawn。
  - `onChildExit(exitCode)`:exit 0 → 触发 dsh 关闭;exit 1 → 不关闭。
  - 降级路径:electron 缺失时 `apply` 不抛、打印 warn。
- **手动验证清单**(见实现计划):
  1. `dsh web` 自动弹窗;窗口标题/图标正确。
  2. 关窗 → 隐藏到托盘,dsh 仍在跑(浏览器可访问)。
  3. 托盘「打开主窗口」恢复窗口;托盘「退出」→ dsh 整体退出。
  4. 重复启动 → 聚焦已有窗口。
  5. `dsh web --no-desktop` / `DSH_DESKTOP=0` → 浏览器模式,无窗口。
  6. 卸载插件 → `dsh web` 完全恢复原状。
  7. 窗口大小/位置重启后记忆。

## 8. 明确不做(本期)

- 开机自启、原生系统通知(留作后续可选项)。
- 跨平台打包分发(仅 win32-x64 本地运行)。
- `file://` + IPC 桥深度集成。
- 局域网访问的桌面端特化处理(现有 `--trusted-host` 机制不动)。

## 9. 交付物

1. `E:\dsh测试工作区\dsh-desktop-shell\` 完整插件项目(源码 + 测试 + 构建)。
2. 可安装产物:tgz(供 `dsh plugin` 安装)或本地路径安装说明。
3. README(中文):安装、构建、使用、卸载、故障排查。
4. 实现计划 `docs/plans/2026-08-16-dsh-desktop-shell.md`。
