# DeepSeek Token 用量仪表盘插件 — 设计文档

日期：2026-08-16
状态：已批准（用户确认：仅静态 .tgz 包交付；花费按 deepseek-chat 现行官方价估算且可配置；由代理自行安装）

## 1. 目标

在 DSH Web 界面（http://127.0.0.1:3080）的左下角，实时显示：

- 当前会话（当前选中的 session）的 Token 使用量（输入 / 输出 / 缓存读取 / 缓存写入 / 合计）
- 预估花费（人民币，标注“估算”，按 deepseek-v4-flash 实际账单单价，价格可配置）
- DeepSeek 账户剩余额度（总额 / 赠送余额 / 充值余额 / 是否可用）

## 2. 架构总览

交付物是一个 **静态 Cordis 插件包**（`deepseek-token-dashboard`，普通 CommonJS Node 模块），
通过 profile 的 `dsh.profile.bundles` 加载。不创建动态插件。

```
┌──────────────────────────── Host 进程（静态插件 lib/index.js）───────────────────────────┐
│                                                                                          │
│  ctx.sessionProjections.register({ key: 'tokenDashboard', schema, init, apply, view })   │
│    ├─ apply(state, event)：折叠 assistant/message 事件的 usage（TokenUsage）              │
│    ├─ view(state)：{ tokens, costCny, balance, balanceError }（纯函数 + 余额缓存）        │
│    └─ 事件驱动 → 每次会话事件推送新值（session/projection 帧）→ 客户端实时更新            │
│                                                                                          │
│  余额抓取（每 60s + 事件触发时经 view 重新读取）：                                        │
│    ctx.credentials.resolve('DEEPSEEK_API_KEY') → global fetch                            │
│    GET https://api.deepseek.com/user/balance (Authorization: Bearer <key>)               │
│    密钥仅存在于 Host 内存，绝不下发客户端、绝不写日志                                      │
└──────────────────────────────────────────────────────────────────────────────────────────┘
        │  session.list / session.history 的 SessionProjectionsBlock（所有已注册投影）
        │  + session/projection 变更推送帧
        ▼
┌──────────────────────────── Browser（静态 Client bundle lib/client.js）──────────────────┐
│  window.__ModuleLoader__.load({ id, factory }) 打包格式                                   │
│  apply(ctx)：ctx.slots.inject('shell.overlay', () => slots.register({...}, Dashboard))    │
│  Dashboard 组件：                                                                         │
│    ├─ props.useSessions(s => s.current) → 当前会话 id                                    │
│    ├─ props.useSessions(s => s.byId[s.current]?.projectionValues?.tokenDashboard)        │
│    ├─ position: fixed; left/bottom: 16px（左下角浮动面板，pointer-events: auto）          │
│    ├─ 折叠开关；60s 定时 ctx.sessions.refresh() 拉新基线（余额兜底刷新）                  │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

### 关键机制依据（已在运行时目录核实）

- `assistant/message` 会话事件携带 `usage?: TokenUsage`（`dsh-session/types`，注释明确
  “there is no separate usage record”）。
- `sessionProjections` 注册表：`ProjectionDefinition = { key, schema(ZodType), init, apply, view, stateVersion }`；
  订阅一次 `session/event`，对每个已提交事件跑所有单元的 `apply`，状态引用变化时以
  schema 校验后的 `view` 推送变更帧；持久化缓存支持冷会话零日志读取。
- 客户端列表/历史携带 `SessionProjectionsBlock.values`（"attached sessions read the
  registry's live watermark cut"），即**第三方注册的投影 key 无需任何 TS 声明合并即可
  到达客户端**；客户端按更高 seq 规则合并 `session/projection` 帧。
- Client bundle 为 `window.__ModuleLoader__.load` 手写格式（与 `dsh-client-ui-plan` 产物一致），
  `require("react")` 由加载器提供。
- `shell.overlay`：list 槽，`replaceRisk: none`，注册项 `{ name, id, order, label }`，
  层本身点击穿透，条目需自行开启 pointer-events；标准 props：`useSessions`、`useWorkspaces`。
- `credentials.resolve('DEEPSEEK_API_KEY')` → `ResolvedCredential { value, source }`；
  凭据引用即环境变量名（POSIX 风格）。
- Host 静态插件运行于宿主 Node 进程（非动态 vm 沙箱），可使用 `global fetch`。
- 余额接口：`GET https://api.deepseek.com/user/balance`，响应
  `{ is_available, balance_infos: [{ currency, total_balance, granted_balance, topped_up_balance }] }`
  （金额为字符串）。

## 3. 组件与数据流

### 3.1 纯逻辑模块（独立可测，位于 lib/）

| 模块 | 职责 | 关键函数 |
|---|---|---|
| `lib/usage.js` | Token 用量折叠 | `emptyUsage()`, `foldUsage(state, event)`, `usageTotals(u)` |
| `lib/cost.js` | 花费估算与累计 | `estimateCost(usage, rates)`, `emptyCost()`, `accrueCost(state, event, rates)` |
| `lib/rates.js` | 单价来源 | `DEFAULT_RATES`, `readRates(env)`, `resolveRates(model, env, now)` |
| `lib/balance.js` | 余额解析/格式化 | `parseBalance(json)`, `formatBalance(balance)` |

**投影 state**（内部 plain JSON，`stateVersion: 4`）：

```js
{
  tokens: { input: number, output: number, cacheRead: number, cacheWrite: number, calls: number },
  cost:   { input: number, output: number, cacheRead: number, cacheWrite: number, total: number },
  balanceAtStart: number | null,  // 首次用量事件时点抓取的账户余额快照（CNY）
}
```

`apply` 只处理 `event.type === 'assistant/message'`，且从 `event.data.usage` 读取用量
（SessionEvent 真实形状为 `{ type, time, data: { turn, step, message, usage } }`）；
不感兴趣的事件返回同一 state 引用（零下游工作）。
**花费按事件发生时段的单价逐事件累计**：`accrueCost` 用 `resolveRates(model, env, event.time)`
（北京时间峰谷 + 周末谷时优惠 + 模型 + 环境变量覆盖）为该事件定格单价并累加进 `state.cost`；
view 只读取累计值，**绝不**用“当前时段”单价对累计 token 重算——
峰谷切换/调价不会改写已发生的历史花费。
**余额基准快照**：`/user/balance` 返回的是“当前剩余”（已扣掉本会话花费），直接
“花费 ÷ 当前余额”会产生假超支（会话花 ¥7、剩余 ¥5 时误报超支，实际起始 ¥12）。
故 `apply` 在首个用量事件（或余额首次可用）时把余额存入 `balanceAtStart`，客户端比率
用「花费 ÷ 会话起始余额」，且基准只在缺失时补一次、之后不再漂移。

**选价顺序**（`lib/rates.js` `entryRates`）：峰谷定价生效（2026-08-17 00:00）前用 legacy 平铺价；
生效后周六/周日且已过周末优惠生效点（2026-08-23 00:00）一律用空闲价；
其余按北京时间钟点高峰（工作日 9-12、14-18）选 peak / offPeak。
`deepseek-v4-flash-vision-exp` 与 flash 同价（官方定价页，2026-08-21 上架）。

**TokenUsage 字段**（`dsh-llm/types`）：`inputTokens`（未命中输入，不含缓存）、`outputTokens`、
`cacheReadTokens`（可选）、`cacheWriteTokens`（可选）、`reasoningTokens`（可选，并入输出）。
计费输入 = input + cacheRead + cacheWrite。

**花费估算**（deepseek-v4-flash 实际账单单价，每百万 token，人民币；2026-08-16 平台消费明细逐项反推）：

```js
rates = { inputMissCnyPerM: 1, inputHitCnyPerM: 0.02, outputCnyPerM: 2 }
cost = (input + cacheWrite) / 1e6 * inputMiss + cacheRead / 1e6 * inputHit + output / 1e6 * output
```

（DeepSeek 无独立 cache-write 单价，缓存写入按未命中输入价计。实际账单明细：
缓存未命中 ¥1/M、缓存命中 ¥0.02/M、输出 ¥2/M——与 deepseek-chat 官方价差异很大，
缓存命中仅约未命中的 1/50。官方调价或换模型时用环境变量
`DEEPSEEK_TOKEN_DASHBOARD_RATES` 覆盖，如 deepseek-v4-pro 为 ¥3 / ¥0.025 / ¥6。）

**余额解析**：取 `balance_infos[0]`（或首个匹配 `CNY` 的项），保留字符串金额与
`is_available`；字段缺失时容错为 `null`/缺省，不抛异常。

### 3.2 Host 插件 `lib/index.js`

```js
module.exports = {
  inject: ['sessionProjections', 'credentials', 'timer'],
  apply(ctx) { /* 见下 */ }
}
```

- 模块级 `balanceCache = { balance: {...} | null, error: string | null, at: number }`。
- `refreshBalance()`：`credentials.resolve('DEEPSEEK_API_KEY')` → 无密钥置 `error='未配置 DEEPSEEK_API_KEY'`；
  有密钥 → `fetch(url, { headers: { Authorization: 'Bearer ' + key } })` → `parseBalance`；
  捕获异常置结构化错误。用 `ctx.timer.interval(refreshBalance, 60000)`（返回 disposer 交给 effect）。
- `ctx.sessionProjections.register({ key: 'tokenDashboard', schema, init: initState, apply: applyState, view, stateVersion: 4 })`。
  - `init`：`{ tokens: emptyUsage(), cost: emptyCost(), balanceAtStart: null }`。
  - `apply`：折叠 token 的同时按 `event.time` 的峰谷单价累计花费，并在余额首次可用时补记 `balanceAtStart`（见 3.1）。
  - `view(state)`：`{ tokens: usageTotals(state.tokens), costCny: state.cost, balanceAtStart: state.balanceAtStart, balance: balanceCache.balance, balanceError: balanceCache.error, model, modelKnown }`——花费与余额基准均读定格值，不做当前值重算。
  - schema（zod）：`tokens` 与 `costCny` 为数字对象；`balance` 可空对象；`balanceError` 可空字符串；`modelKnown` 布尔；`balanceAtStart` 可空数字。
- 密钥安全：`Authorization` 头只在 Host 内存构造；RPC/投影值不含密钥。

### 3.3 Client bundle `lib/client.js`

- 手写 `window.__ModuleLoader__.load({ id: 'deepseek-token-dashboard', factory })`。
- `const inject = ['slots', 'sessions', 'timer']`；`exports.apply` / `exports.inject`。
- `apply(ctx)`：
  - `ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'token-dashboard' }, Dashboard))`。
  - `ctx.timer.interval(() => { ctx.sessions.refresh().catch(() => {}) }, 60000)`（余额兜底刷新，容忍失败）。
- `Dashboard(props)`：
  - 两个 `props.useSessions(...)` 选择器（当前 id；当前行的 `projectionValues.tokenDashboard`）。
  - `position: fixed; left: 16px; bottom: 16px; z-index` 靠 overlay 层；`pointerEvents: 'auto'`。
  - 折叠态为小芯片；展开态显示 token / 花费 / 余额三行，紧凑深色友好样式，
    使用主题 CSS 变量（实现时查 `Theme.listTokens`）。
  - 数据缺失/错误态内联展示（如“余额不可用：未配置 API Key”）。

## 4. 错误处理

| 场景 | 表现 |
|---|---|
| 未配置 `DEEPSEEK_API_KEY` | `balance=null, balanceError='未配置 DEEPSEEK_API_KEY'`，UI 显示占位 |
| 余额接口非 2xx / 网络失败 | `balanceError='获取余额失败: <原因>'`，保留上次成功值 |
| 投影值缺失（插件未加载/新会话） | UI 隐藏或显示占位，不抛错 |
| 用量事件缺失 usage | 跳过该事件 |
| 余额响应字段异常 | `parseBalance` 容错为缺省，不抛异常 |

## 5. 测试策略（TDD）

- `node:test`（Node 24 内置），仅测试纯逻辑：`usage` / `cost` / `rates` / `balance`。
- 每个测试先红后绿（TDD 纪律），`node --test test/` 全绿后才进入集成文件。
- Host/Client 集成文件（无法单测）用 `node --check` 语法校验 + 代码审查覆盖。

## 6. 打包与安装（由代理执行）

1. 工作区 `deepseek-token-dashboard/` 建包：`package.json`（`main: lib/index.js`、
   `exports["./client"]`、`dsh.client: { platform: 'web', inject: [...] }`、`dependencies: { zod }`）。
2. `npm pack` → `deepseek-token-dashboard-1.0.0.tgz`。
3. 安装到 profile `C:\Users\XHDN\.dsh\profiles\web`：
   - `pnpm add`（或等价的 node_modules 安装）将包与依赖装入 profile；
   - 在 `package.json` 的 `dsh.profile.bundles` 追加 `deepseek-token-dashboard`。
4. 重启 dsh 后生效（Client 静态 bundle 与 Host 插件均在启动时加载）。

## 7. 范围外（YAGNI）

- 不做多币种转换（默认 CNY）。
- 不做 token 用量历史图表。
- 不做会话切换的持久化统计。
- 不注册动态插件（用户已确认只要静态包）。
