# 安装 / 卸载 / 故障排查

## 安装

前置：已安装 [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh)，Web 界面运行在
`http://127.0.0.1:3080`。

```powershell
# 1) 安装包（含 zod 依赖）到 web profile
cd "$env:USERPROFILE\.dsh\profiles\web"
pnpm add "E:\dsh测试工作区\deepseek-token-dashboard-1.0.0.tgz"

# 2) 声明为启动 bundle：编辑该目录 package.json，把包名追加到 dsh.profile.bundles
#    "dsh": { "profile": { "bundles": [ ..., "deepseek-token-dashboard" ] } }

# 3) 重启 dsh（Ctrl+C 停掉再重新启动），刷新浏览器页面。
```

验证安装就绪：

```powershell
node -e "const p=require('deepseek-token-dashboard/package.json'); console.log(require.resolve('deepseek-token-dashboard', {paths:['C:/Users/XHDN/.dsh/profiles/web']})); console.log('client:', p.dsh.client.platform)"
```

预期：解析到 profile 下的包路径，且 `client: web`。

## 前置条件（余额显示）

- 宿主已配置 `DEEPSEEK_API_KEY`（`$env:USERPROFILE\.dsh\.credentials.yaml` 或环境变量）。
  未配置时面板显示“余额不可用：未配置 DEEPSEEK_API_KEY”，Token 与花费仍正常显示。
- Host 进程需可访问 `https://api.deepseek.com`（余额接口）。
- 余额接口调用频率：每 60s 一次（`lib/index.js` 的 `BALANCE_INTERVAL_MS`）。

## 行为说明

- Token 用量按“当前选中的会话”显示；切换会话后自动跟随。
- 用量/花费由会话投影驱动：每次模型步骤结束（`assistant/message` 事件）实时推送。
- 余额：Host 每 60s 抓取一次缓存，Client 每 60s 拉一次会话列表基线兜底刷新；
  会话活跃时随事件即时更新。

## 卸载

```powershell
cd "$env:USERPROFILE\.dsh\profiles\web"
pnpm remove deepseek-token-dashboard
# 并从 package.json 的 dsh.profile.bundles 移除 "deepseek-token-dashboard"
# 重启 dsh
```

## 故障排查

| 现象 | 原因与处理 |
|---|---|
| 左下角无面板 | 未加载 bundle：确认 bundles 声明、包可解析（见上验证命令）；重启 dsh 后刷新页面（Ctrl+F5） |
| 余额显示“未配置 DEEPSEEK_API_KEY” | 宿主凭据缺失：检查 `.credentials.yaml` 或环境变量 |
| 余额显示“HTTP xxx” | 接口非 2xx：检查 Key 有效性、网络代理 |
| 余额显示“获取中…” | 首次抓取未完成或处于 60s 周期窗口，稍候或触发一次会话活动 |
| 花费不准 | 官方调价后需用 `DEEPSEEK_TOKEN_DASHBOARD_RATES` 覆盖默认单价（见 README） |
| 其它 | 查看 dsh 日志中的 `deepseek-token-dashboard` 相关错误；`node --test` 复跑测试 |
