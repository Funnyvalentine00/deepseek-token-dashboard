# DSH 测试工作区

本目录是 **deepseek-token-dashboard** 插件（DSH Web 左下角 Token 用量/花费/余额仪表盘）的开发工作区。

## 目录结构

| 路径 | 说明 |
|---|---|
| `deepseek-token-dashboard/` | 插件源码（CommonJS 静态 Cordis 插件；已发布 GitHub：`Funnyvalentine00/deepseek-token-dashboard`） |
| `releases/` | 各版本打包产物 `.tgz`，最新为 `deepseek-token-dashboard-1.5.0.tgz` |
| `docs/specs/` | 设计文档（架构/数据流/测试策略） |
| `docs/plans/` | 实现计划（TDD 任务分解） |

> 仓库 `master` 分支为开发工作区（含上述文档）；GitHub `main` 分支来自 `publish/dashboard` 子树分支（插件包为仓库根）。

## 常用操作

```powershell
# 测试（纯逻辑 TDD：usage/cost/rates/balance/view，27 用例）
cd deepseek-token-dashboard; npm.cmd test

# 打包（最新版）
npm.cmd pack ./deepseek-token-dashboard --cache "E:\dsh测试工作区\.npm-cache"

# 安装到 profile（替换旧版）
cd "$env:USERPROFILE\.dsh\profiles\web"
Copy-Item "E:\dsh测试工作区\releases\deepseek-token-dashboard-1.4.0.tgz" .
pnpm.cmd remove deepseek-token-dashboard
pnpm.cmd add "./deepseek-token-dashboard-1.4.0.tgz"
# 然后重启 dsh 生效

# 同步到 GitHub
git checkout publish/dashboard
git diff <master-sha>^ <master-sha> -- deepseek-token-dashboard | git apply -p2
git add -A; git commit -m "<msg>" --author="Funnyvalentine00 <1723998870@qq.com>"
git checkout master
git push origin publish/dashboard:main
```

## 特性速览（v1.5.0）

- 当前会话 Token 用量（输入/输出/缓存），实时投影推送
- 预估花费：**按当前模型 + 当前时段自动选价**（内置 `MODEL_PRICES`：v4-flash / v4-pro 峰谷结构，
  chat / reasoner 平铺价；v4 峰谷定价 2026-08-17 00:00 起按北京时间高峰/空闲自动生效），环境变量可显式覆盖
- 账户余额：DeepSeek 官方 `/user/balance`，60s 刷新
- UI：侧边栏底部"设置"旁紧凑读数 + 进度条，收起态圆点
