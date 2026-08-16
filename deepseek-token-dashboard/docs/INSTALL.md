# 安装 / 卸载 / 故障排查

## 安装

前置：已安装 [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh)，Web 界面运行在
`http://127.0.0.1:3080`。

> PowerShell 默认执行策略会拦截 `npm.ps1` / `pnpm.ps1`（`npm : 无法加载 …因为在此系统上禁止运行脚本`）。
> 统一改用 **`npm.cmd` / `pnpm.cmd`** 调用，或先 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`。

```powershell
# 1) 安装包（含 zod 依赖）到 web profile
cd "$env:USERPROFILE\.dsh\profiles\web"
pnpm.cmd add "E:\dsh测试工作区\deepseek-token-dashboard-1.0.0.tgz"
# 若 pnpm 不可用：npm.cmd install --no-save "E:\dsh测试工作区\deepseek-token-dashboard-1.0.0.tgz"

# 2) 声明为启动 bundle：编辑该目录 package.json，把包名追加到 dsh.profile.bundles
#    "dsh": { "profile": { "bundles": [ ..., "deepseek-token-dashboard" ] } }
#
#    ⚠️ dsh 启动器要求每个 bundle 包声明 "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }，
#    否则启动即报 “declares no dsh.bundle”。本包已内置该声明与 cordis.patch.yml（挂载插件行），
#    无需额外配置。

# 3) 重启 dsh（Ctrl+C 停掉再重新启动），刷新浏览器页面（Ctrl+F5）。
```

验证安装就绪：

```powershell
node -e "const p=require('deepseek-token-dashboard/package.json'); console.log(require.resolve('deepseek-token-dashboard', {paths:['C:/Users/XHDN/.dsh/profiles/web']})); console.log('bundle:', p.dsh.bundle.patch, '| client:', p.dsh.client.platform)"
```

预期：解析到 profile 下的包路径，且 `bundle: ./cordis.patch.yml | client: web`。

## 前置条件（余额显示）

- 宿主已配置 `DEEPSEEK_API_KEY`（`$env:USERPROFILE\.dsh\.credentials.yaml` 或环境变量）。
  未配置时面板显示“余额不可用：未配置 DEEPSEEK_API_KEY”，Token 与花费仍正常显示。
- Host 进程需可访问 `https://api.deepseek.com`（余额接口）。
- 余额接口调用频率：每 60s 一次（`lib/index.js` 的 `BALANCE_INTERVAL_MS`）。

## 行为说明

- Token 用量按“当前选中的会话”显示；切换会话后自动跟随。
- 用量/花费由会话投影驱动：每次模型步骤结束（`assistant/message` 事件）实时推送。
- 余额：Host 每 60s 抓取一次缓存，Client 每 60s 拉一次会话列表基线兜底刷新；
  会话活跃时随事件即时更新；刷新失败会保留上次成功值并标注“（刷新失败）”。
- 花费为估算值：按 deepseek-chat 官方单价（每百万 token 人民币），缓存写入按未命中输入价计；
  官方调价后用 `DEEPSEEK_TOKEN_DASHBOARD_RATES` 覆盖（JSON，如
  `{"inputMissCnyPerM":2,"inputHitCnyPerM":0.5,"outputCnyPerM":8}`，非数字值自动忽略回退默认）。

## 卸载

```powershell
cd "$env:USERPROFILE\.dsh\profiles\web"
pnpm.cmd remove deepseek-token-dashboard
# 并从 package.json 的 dsh.profile.bundles 移除 "deepseek-token-dashboard"
# 重启 dsh
```

## 故障排查

| 现象 | 原因与处理 |
|---|---|
| 重启 dsh 报 “declares no dsh.bundle” | bundle 包缺 `dsh.bundle.patch` 声明；确认安装的是本包（已内置）而非缺字段的旧版本 |
| 左下角无面板 | bundle 未加载：确认 bundles 声明、包可解析（见上验证命令）；重启 dsh 后 Ctrl+F5 |
| 余额显示“未配置 DEEPSEEK_API_KEY” | 宿主凭据缺失：检查 `.credentials.yaml` 或环境变量 |
| 余额显示“HTTP xxx” | 接口非 2xx：检查 Key 有效性、网络代理 |
| 余额显示“获取中…” | 首次抓取未完成或处于 60s 周期窗口，稍候或触发一次会话活动 |
| 余额旁出现“（刷新失败）” | 保留上次成功值；检查网络与 Key |
| 花费不准 | 官方调价后需用 `DEEPSEEK_TOKEN_DASHBOARD_RATES` 覆盖默认单价（见上） |
| 其它 | 查看 dsh 日志中 `deepseek-token-dashboard` 相关错误；`npm.cmd test` 复跑测试（22 个用例） |
