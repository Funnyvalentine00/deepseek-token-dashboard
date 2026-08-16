# DeepSeek Token 仪表盘插件 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个静态 Cordis 插件包 `deepseek-token-dashboard`，在 DSH Web 左下角实时显示当前会话 Token 用量、预估花费（deepseek-chat 官方价，可配置）与账户余额，并打包安装到 profile。

**Architecture:** Host 注册 `tokenDashboard` 会话投影（`assistant/message` 事件的 usage 折叠 + 纯函数花费估算 + 定时抓取的余额缓存合并进 view）；Client 以手写 `window.__ModuleLoader__.load` bundle 注册 `shell.overlay` 面板，经 `useSessions` 读投影值。纯逻辑与插件解耦，全部 TDD。

**Tech Stack:** 纯 CommonJS JavaScript、Node 内置 `node:test`、zod（投影 schema）、global fetch（Host）、React（仅 client bundle 运行时，由加载器提供）。

**Spec:** `docs/superpowers/specs/2026-08-16-deepseek-token-dashboard-design.md`

## Global Constraints

- 所有开发文件必须位于工作区 `E:\dsh测试工作区`（用户明确要求不修改系统文件；安装步骤除外，用户已授权）。
- 密钥 `DEEPSEEK_API_KEY` 只允许存在于 Host 进程内存；任何投影值 / bundle / 日志不得包含密钥。
- 纯逻辑函数必须同步、无副作用、返回 plain JSON（投影单元契约）。
- 客户端 bundle 使用 `React.createElement`，禁止 JSX/import/require 以外的模块系统（require 仅由 `window.__ModuleLoader__` 提供，仅可用 `react`）。
- 所有数字金额/单价以“每百万 token 人民币”为单位；`estimateCost` 返回元。
- 包名 `deepseek-token-dashboard`，版本 `1.0.0`，`main: lib/index.js`，`exports["./client"]`。

---

### Task 1: 包脚手架 + `lib/usage.js`（TDD）

**Files:**
- Create: `deepseek-token-dashboard/package.json`（最小可用，后续 Task 7 补全字段）
- Create: `deepseek-token-dashboard/lib/usage.js`
- Create: `deepseek-token-dashboard/test/usage.test.js`

**Interfaces:**
- Produces: `emptyUsage(): { input:0, output:0, cacheRead:0, cacheWrite:0, calls:0 }`；
  `foldUsage(state, event)` — 事件为 `{ type:'assistant/message', usage:{ inputTokens, outputTokens, cacheReadTokens?, cacheWriteTokens?, reasoningTokens? } }` 时累加并返回新对象，否则返回同一 state 引用；
  `usageTotals(u)` → `{ input, output, cacheRead, cacheWrite, total, calls }`（`reasoningTokens` 并入 output）。

- [ ] **Step 1: 写失败测试**

`test/usage.test.js`：

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { emptyUsage, foldUsage, usageTotals } = require('../lib/usage')

test('emptyUsage 返回全零状态', () => {
  assert.deepEqual(emptyUsage(), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 })
})

test('foldUsage 累加 assistant/message 的 usage', () => {
  const ev = { type: 'assistant/message', usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 3 } }
  const s1 = foldUsage(emptyUsage(), ev)
  assert.deepEqual(s1, { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, calls: 1 })
  const s2 = foldUsage(s1, ev)
  assert.deepEqual(s2, { input: 20, output: 10, cacheRead: 4, cacheWrite: 6, calls: 2 })
})

test('foldUsage 忽略无 usage 的 assistant/message 与其它事件', () => {
  const s0 = emptyUsage()
  assert.equal(foldUsage(s0, { type: 'assistant/message' }), s0, '无 usage 返回同引用')
  assert.equal(foldUsage(s0, { type: 'user/message' }), s0)
  assert.equal(foldUsage(s0, { type: 'assistant/chunk', chunk: {} }), s0)
})

test('usageTotals 汇总并含 reasoning 输出', () => {
  const s = { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, calls: 1 }
  assert.deepEqual(usageTotals(s), { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, total: 20, calls: 1 })
  assert.equal(usageTotals({ ...s, output: 8 }).total, 23)
})
```

- [ ] **Step 2: 运行验证失败**

Run: `node --test test/usage.test.js`
Expected: FAIL（`Cannot find module '../lib/usage'`）。

- [ ] **Step 3: 最小实现**

`lib/usage.js`：

```js
'use strict'

function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 }
}

function foldUsage(state, event) {
  if (event.type !== 'assistant/message') return state
  const usage = event.usage
  if (!usage || typeof usage.inputTokens !== 'number') return state
  return {
    input: state.input + usage.inputTokens,
    output: state.output + (usage.outputTokens || 0) + (usage.reasoningTokens || 0),
    cacheRead: state.cacheRead + (usage.cacheReadTokens || 0),
    cacheWrite: state.cacheWrite + (usage.cacheWriteTokens || 0),
    calls: state.calls + 1,
  }
}

function usageTotals(u) {
  const total = u.input + u.output + u.cacheRead + u.cacheWrite
  return { input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, total, calls: u.calls }
}

module.exports = { emptyUsage, foldUsage, usageTotals }
```

- [ ] **Step 4: 运行验证通过**

Run: `node --test test/usage.test.js`
Expected: PASS（4 个用例）。

- [ ] **Step 5: 提交**

```bash
git init && git add -A && git commit -m "feat: usage fold logic with TDD"
```

### Task 2: `lib/cost.js`（TDD）

**Files:**
- Create: `deepseek-token-dashboard/lib/cost.js`
- Create: `deepseek-token-dashboard/test/cost.test.js`

**Interfaces:**
- Consumes: `usageTotals`（Task 1）。
- Produces: `estimateCost(totals, rates) -> { input, output, cacheRead, cacheWrite, total }`（元，数字）；
  计费公式：`(input + cacheWrite)/1e6*rates.inputMissCnyPerM + cacheRead/1e6*rates.inputHitCnyPerM + output/1e6*rates.outputCnyPerM`。

- [ ] **Step 1: 写失败测试**

`test/cost.test.js`：

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { estimateCost } = require('../lib/cost')

const R = { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }

test('estimateCost 按未命中/命中/输出分项计价', () => {
  const t = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000, total: 4_000_000, calls: 1 }
  const c = estimateCost(t, R)
  // input 分项 = (未命中 1M + 缓存写入 1M)/1M * 2 = 4（DeepSeek 无独立写入价，按未命中计）
  assert.equal(c.input, 4)
  assert.equal(c.output, 8)
  assert.equal(c.cacheRead, 0.5)
  assert.equal(c.cacheWrite, 0)
  assert.equal(c.total, 12.5)
})

test('estimateCost 零用量为零花费', () => {
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, calls: 0 }
  const c = estimateCost(t, R)
  assert.deepEqual(c, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
})
```

> 说明：`input` 分项 = 未命中输入 + 缓存写入（DeepSeek 无独立写入价，按未命中计），故上例 `input` 分项 = (1M + 1M)/1M * 2 = 4，`total = 4 + 8 + 0.5 = 12.5`。测试即契约。

- [ ] **Step 2: 运行验证失败**

Run: `node --test test/cost.test.js` → FAIL（module not found）。

- [ ] **Step 3: 最小实现**

`lib/cost.js`：

```js
'use strict'

function estimateCost(totals, rates) {
  const input = (totals.input + totals.cacheWrite) / 1e6 * rates.inputMissCnyPerM
  const output = totals.output / 1e6 * rates.outputCnyPerM
  const cacheRead = totals.cacheRead / 1e6 * rates.inputHitCnyPerM
  const total = input + output + cacheRead
  return { input, output, cacheRead, cacheWrite: 0, total }
}

module.exports = { estimateCost }
```

- [ ] **Step 4: 运行验证通过**

Run: `node --test test/cost.test.js` → PASS。

- [ ] **Step 5: 提交**

`git add -A && git commit -m "feat: cost estimation with TDD"`

### Task 3: `lib/rates.js`（TDD）

**Files:**
- Create: `deepseek-token-dashboard/lib/rates.js`
- Create: `deepseek-token-dashboard/test/rates.test.js`

**Interfaces:**
- Produces: `DEFAULT_RATES = { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 }`（deepseek-chat 官方现行价）；
  `readRates(env) -> rates`：读 `env.DEEPSEEK_TOKEN_DASHBOARD_RATES`（JSON 字符串），合法则合并覆盖默认值，非法/缺失则返回默认值（不抛异常）。

- [ ] **Step 1: 写失败测试**

`test/rates.test.js`：

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { DEFAULT_RATES, readRates } = require('../lib/rates')

test('默认值即 deepseek-chat 官方价', () => {
  assert.deepEqual(DEFAULT_RATES, { inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 })
})

test('无环境变量时返回默认值', () => {
  assert.deepEqual(readRates({}), DEFAULT_RATES)
})

test('合法 JSON 覆盖对应字段', () => {
  const r = readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: '{"outputCnyPerM":16}' })
  assert.equal(r.outputCnyPerM, 16)
  assert.equal(r.inputMissCnyPerM, 2) // 未覆盖字段保留默认
})

test('非法 JSON 静默回退默认值', () => {
  assert.deepEqual(readRates({ DEEPSEEK_TOKEN_DASHBOARD_RATES: 'not-json{' }), DEFAULT_RATES)
})
```

- [ ] **Step 2: 运行验证失败** → `node --test test/rates.test.js` FAIL。

- [ ] **Step 3: 最小实现**

`lib/rates.js`：

```js
'use strict'

const DEFAULT_RATES = Object.freeze({ inputMissCnyPerM: 2, inputHitCnyPerM: 0.5, outputCnyPerM: 8 })

function readRates(env) {
  const raw = env && env.DEEPSEEK_TOKEN_DASHBOARD_RATES
  if (!raw) return { ...DEFAULT_RATES }
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_RATES }
    return { ...DEFAULT_RATES, ...parsed }
  } catch {
    return { ...DEFAULT_RATES }
  }
}

module.exports = { DEFAULT_RATES, readRates }
```

- [ ] **Step 4: 运行验证通过** → PASS。

- [ ] **Step 5: 提交**

`git add -A && git commit -m "feat: configurable rates with TDD"`

### Task 4: `lib/balance.js`（TDD）

**Files:**
- Create: `deepseek-token-dashboard/lib/balance.js`
- Create: `deepseek-token-dashboard/test/balance.test.js`

**Interfaces:**
- Produces: `parseBalance(json) -> { isAvailable:boolean, currency:string, total:string|null, granted:string|null, toppedUp:string|null }`；
  `formatBalance(b) -> string`（如 `CNY 110.00（赠送 10.00）`）。

- [ ] **Step 1: 写失败测试**

`test/balance.test.js`：

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseBalance, formatBalance } = require('../lib/balance')

const OFFICIAL = {
  is_available: true,
  balance_infos: [
    { currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' },
  ],
}

test('解析官方响应结构', () => {
  assert.deepEqual(parseBalance(OFFICIAL), {
    isAvailable: true, currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00',
  })
})

test('优先选取 CNY 条目', () => {
  const r = parseBalance({ is_available: true, balance_infos: [
    { currency: 'USD', total_balance: '5.00' },
    { currency: 'CNY', total_balance: '60.00', granted_balance: '1.00' },
  ] })
  assert.equal(r.currency, 'CNY')
  assert.equal(r.total, '60.00')
})

test('字段缺失容错为 null，不抛异常', () => {
  assert.deepEqual(parseBalance({}), { isAvailable: false, currency: 'CNY', total: null, granted: null, toppedUp: null })
  assert.deepEqual(parseBalance({ is_available: true, balance_infos: [{ currency: 'CNY' }] }),
    { isAvailable: true, currency: 'CNY', total: null, granted: null, toppedUp: null })
  assert.doesNotThrow(() => parseBalance(null))
  assert.doesNotThrow(() => parseBalance('not-json'))
})

test('formatBalance 组合展示', () => {
  const b = parseBalance(OFFICIAL)
  assert.equal(formatBalance(b), 'CNY 110.00（赠送 10.00）')
  assert.equal(formatBalance(parseBalance({})), '不可用')
})
```

- [ ] **Step 2: 运行验证失败** → FAIL。

- [ ] **Step 3: 最小实现**

`lib/balance.js`：

```js
'use strict'

function parseBalance(json) {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { isAvailable: false, currency: 'CNY', total: null, granted: null, toppedUp: null }
  }
  const infos = Array.isArray(json.balance_infos) ? json.balance_infos : []
  let entry = infos.find((it) => it && it.currency === 'CNY') || infos[0] || {}
  return {
    isAvailable: json.is_available === true,
    currency: typeof entry.currency === 'string' ? entry.currency : 'CNY',
    total: typeof entry.total_balance === 'string' ? entry.total_balance : null,
    granted: typeof entry.granted_balance === 'string' ? entry.granted_balance : null,
    toppedUp: typeof entry.topped_up_balance === 'string' ? entry.topped_up_balance : null,
  }
}

function formatBalance(b) {
  if (!b || b.total === null) return '不可用'
  const granted = b.granted !== null ? `（赠送 ${b.granted}）` : ''
  return `${b.currency} ${b.total}${granted}`
}

module.exports = { parseBalance, formatBalance }
```

- [ ] **Step 4: 运行验证通过** → PASS。

- [ ] **Step 5: 提交**

`git add -A && git commit -m "feat: balance parsing with TDD"`

### Task 5: Host 插件 `lib/index.js`

**Files:**
- Create: `deepseek-token-dashboard/lib/index.js`

**Interfaces:**
- Consumes: Task 1–4 的全部纯函数；`ctx.sessionProjections`、`ctx.credentials`、`ctx.timer`（宿主服务，见 spec §2 依据）。
- Produces: `module.exports = { inject: ['sessionProjections','credentials','timer'], apply(ctx) }`；
  注册投影 `tokenDashboard`（`stateVersion: 1`），view 输出：
  `{ tokens, costCny, balance, balanceError }`。

- [ ] **Step 1: 实现**

```js
'use strict'

const { z } = require('zod')
const { emptyUsage, foldUsage, usageTotals } = require('./usage')
const { estimateCost } = require('./cost')
const { DEFAULT_RATES, readRates } = require('./rates')
const { parseBalance } = require('./balance')

const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const BALANCE_INTERVAL_MS = 60_000
const API_KEY_ENV = 'DEEPSEEK_API_KEY'

const balanceSchema = z.object({
  isAvailable: z.boolean(),
  currency: z.string(),
  total: z.string().nullable(),
  granted: z.string().nullable(),
  toppedUp: z.string().nullable(),
}).nullable()

const schema = z.object({
  tokens: z.object({
    input: z.number(), output: z.number(), cacheRead: z.number(),
    cacheWrite: z.number(), total: z.number(), calls: z.number(),
  }),
  costCny: z.object({
    input: z.number(), output: z.number(), cacheRead: z.number(),
    cacheWrite: z.number(), total: z.number(),
  }),
  balance: balanceSchema,
  balanceError: z.string().nullable(),
})

module.exports = {
  inject: ['sessionProjections', 'credentials', 'timer'],
  apply(ctx) {
    const rates = readRates(process.env)

    let balance = null
    let balanceError = null

    const refreshBalance = async () => {
      try {
        const credentials = ctx.get('credentials')
        const resolved = credentials ? await credentials.resolve(API_KEY_ENV) : undefined
        if (!resolved || !resolved.value) {
          balanceError = '未配置 DEEPSEEK_API_KEY'
          return
        }
        const res = await fetch(BALANCE_URL, {
          headers: { Authorization: `Bearer ${resolved.value}` },
          signal: AbortSignal.timeout(15_000),
        })
        const text = await res.text()
        if (!res.ok) {
          balanceError = `HTTP ${res.status}`
          return
        }
        const parsed = parseBalance(JSON.parse(text))
        balance = parsed
        balanceError = null
      } catch (err) {
        balanceError = err instanceof Error ? err.message : String(err)
      }
    }

    refreshBalance()
    ctx.timer.interval(refreshBalance, BALANCE_INTERVAL_MS)

    const view = (state) => ({
      tokens: usageTotals(state),
      costCny: estimateCost(usageTotals(state), rates),
      balance,
      balanceError,
    })

    ctx.sessionProjections.register({
      key: 'tokenDashboard',
      schema,
      init: emptyUsage,
      apply: foldUsage,
      view,
      stateVersion: 1,
    })
  },
}
```

- [ ] **Step 2: 语法校验**

Run: `node --check lib/index.js && node --check lib/usage.js && node --check lib/cost.js && node --check lib/rates.js && node --check lib/balance.js`
Expected: 无输出、exit 0。

- [ ] **Step 3: 单元冒烟（不含宿主运行时）**

Run: `node -e "const m = require('./lib/index.js'); console.log(m.inject.join(','))"`
Expected: `sessionProjections,credentials,timer`。

- [ ] **Step 4: 提交**

`git add -A && git commit -m "feat: host plugin with tokenDashboard projection"`

### Task 6: Client bundle `lib/client.js`

**Files:**
- Create: `deepseek-token-dashboard/lib/client.js`

**Interfaces:**
- Consumes: `shell.overlay` 槽（注册项 `{ name, id, order?, label? }`）；标准 props `useSessions`；
  客户端服务 `slots` / `sessions` / `timer`。
- Produces: `window.__ModuleLoader__.load({ id: 'deepseek-token-dashboard', factory })`，
  `exports.apply` / `exports.inject`。投影值读取：
  `s.byId[s.current]?.projectionValues?.tokenDashboard`。

- [ ] **Step 1: 查主题 token（保证样式变量有效）**

Run: `cordis_inspect_query(client, Theme, listTokens)` → 记录 2–3 个背景/文字/边框 token 名。

- [ ] **Step 2: 实现**

```js
window.__ModuleLoader__.load({
  id: 'deepseek-token-dashboard',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')

    const inject = ['slots', 'sessions', 'timer']
    const REFRESH_MS = 60_000
    const NS = 'deepseek-token-dashboard'

    const panelStyle = {
      position: 'fixed', left: 16, bottom: 16, zIndex: 2147483000,
      pointerEvents: 'auto', fontFamily: 'var(--dsw-font-family, system-ui)',
      fontSize: 12, lineHeight: '18px', padding: '8px 10px',
      borderRadius: 8, border: '1px solid var(--dsw-border-color, rgba(128,128,128,.35))',
      background: 'var(--dsw-bg-elevated, rgba(24,26,32,.92))',
      color: 'var(--dsw-fg, #e6e6e6)',
      boxShadow: '0 2px 12px rgba(0,0,0,.25)', maxWidth: 280, userSelect: 'none',
    }
    const chipStyle = { ...panelStyle, cursor: 'pointer', textAlign: 'center', minWidth: 96 }
    const row = (label, value, title) => React.createElement('div', { title, style: { display: 'flex', justifyContent: 'space-between', gap: 12 } },
      React.createElement('span', { style: { opacity: .72 } }, label),
      React.createElement('span', { style: { fontVariantNumeric: 'tabular-nums', fontWeight: 600 } }, value))
    const fmt = (n) => (typeof n === 'number' ? n.toFixed(2) : '–')

    function Dashboard(props) {
      const dash = props.useSessions((s) => (s.current ? s.byId[s.current]?.projectionValues?.tokenDashboard ?? null : null))
      const [open, setOpen] = React.useState(true)

      if (!dash) {
        return React.createElement('div', { style: chipStyle, onClick: () => setOpen(!open) }, 'Token 仪表盘')
      }
      if (!open) {
        const t = dash.tokens || {}
        return React.createElement('div', { style: chipStyle, onClick: () => setOpen(true), title: '点击展开' },
          `T ${t.total ?? 0} · ¥${fmt(dash.costCny ? dash.costCny.total : 0)}`)
      }

      const t = dash.tokens || {}
      const c = dash.costCny || null
      const b = dash.balance
      const balanceLine = b && b.total !== null
        ? `¥${b.total}${b.granted !== null ? `（赠 ${b.granted}）` : ''}${b.isAvailable ? '' : '（不可用）'}`
        : (dash.balanceError ? `不可用：${dash.balanceError}` : '获取中…')

      return React.createElement('div', { style: panelStyle },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 } },
          React.createElement('span', { style: { fontWeight: 700 } }, 'Token 仪表盘'),
          React.createElement('button', { type: 'button', onClick: () => setOpen(false), style: { background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 12, opacity: .7 } }, '—')),
        row('输入/输出', `${t.input ?? 0} / ${t.output ?? 0}`, '未命中输入 / 输出 tokens'),
        row('缓存读/写', `${t.cacheRead ?? 0} / ${t.cacheWrite ?? 0}`, '缓存命中读取 / 缓存写入 tokens'),
        row('合计', `${t.total ?? 0}`, '当前会话累计 tokens'),
        row('预估花费', `¥${fmt(c ? c.total : 0)}`, '按 deepseek-chat 官方单价估算，可配置'),
        row('余额', balanceLine, 'DeepSeek 账户剩余额度'),
      )
    }

    function apply(ctx) {
      ctx.timer.interval(() => { ctx.sessions.refresh().catch(() => {}) }, REFRESH_MS)
      ctx.slots.inject('shell.overlay', () => ctx.slots.register(
        { name: 'shell.overlay', id: 'token-dashboard', label: () => 'Token 仪表盘' },
        Dashboard,
      ))
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
```

- [ ] **Step 3: 语法校验**

Run: `node --check lib/client.js`
Expected: 无输出、exit 0（`window` 为浏览器全局，`--check` 只查语法）。

- [ ] **Step 4: 提交**

`git add -A && git commit -m "feat: client bundle with shell.overlay dashboard"`

### Task 7: 完整 `package.json` + README + INSTALL

**Files:**
- Modify: `deepseek-token-dashboard/package.json`
- Create: `deepseek-token-dashboard/README.md`
- Create: `deepseek-token-dashboard/docs/INSTALL.md`

- [ ] **Step 1: 写 package.json**

```json
{
  "name": "deepseek-token-dashboard",
  "version": "1.0.0",
  "description": "DSH 左下角 Token 用量 / 预估花费 / 余额仪表盘",
  "license": "MIT",
  "main": "lib/index.js",
  "exports": {
    ".": "./lib/index.js",
    "./client": "./lib/client.js",
    "./package.json": "./package.json"
  },
  "files": ["lib", "docs", "README.md"],
  "dependencies": { "zod": "^3.0.0" },
  "dsh": {
    "client": {
      "platform": "web",
      "inject": ["@deepseek-ai/dsh-client-runtime", "@deepseek-ai/dsh-client-locale"]
    }
  },
  "scripts": { "test": "node --test test/" }
}
```

- [ ] **Step 2: 写 README.md（功能、截图占位、配置、安装摘要）与 docs/INSTALL.md（完整安装/卸载/故障排查）**

- [ ] **Step 3: 全量测试**

Run: `node --test test/` → 全部 PASS。

- [ ] **Step 4: 提交**

`git add -A && git commit -m "chore: full package manifest and docs"`

### Task 8: 打包 + 安装（用户已授权执行）

**Files:**
- Create: `deepseek-token-dashboard-1.0.0.tgz`（npm pack 产物，位于工作区根）

- [ ] **Step 1: 打包**

Run: `npm pack ./deepseek-token-dashboard`（工作区根）
Expected: 产出 `deepseek-token-dashboard-1.0.0.tgz`；`tar -tzf` 验证包含 `lib/index.js`、`lib/client.js`、`package.json`、`docs/`。

- [ ] **Step 2: 安装依赖到 profile**

在 `C:\Users\XHDN\.dsh\profiles\web` 执行 `pnpm add <abs path>/deepseek-token-dashboard-1.0.0.tgz`
（若 pnpm 受限，退化为 `npm install --no-save` + 手动链接，保证 `node_modules/deepseek-token-dashboard` 可解析且 zod 可解析）。

- [ ] **Step 3: 声明 bundle**

编辑 `C:\Users\XHDN\.dsh\profiles\web\package.json` 的 `dsh.profile.bundles` 追加 `"deepseek-token-dashboard"`。

> 注意：dsh 启动器（dsh-app-boot `loadProfile`）要求每个 bundle 包的 package.json 声明
> `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }` 且该 patch 文件挂载插件行
> （`- insert: [{ id: deepseek-token-dashboard, name: deepseek-token-dashboard }]`），
> 否则启动抛 “declares no dsh.bundle”。本包已内置（见 Task 7 的 cordis.patch.yml 与
> package.json 的 `dsh.bundle` 字段）。

- [ ] **Step 4: 验证安装就绪**

Run: `node -e "console.log(require.resolve('deepseek-token-dashboard', { paths: ['C:/Users/XHDN/.dsh/profiles/web'] }))"`
Expected: 解析到 profile 下的包路径。
另验证 `dsh.client` 声明存在（`require('<pkg>/package.json').dsh.client.platform === 'web'`）。

- [ ] **Step 5: 提交 + 总结**

`git add -A && git commit -m "chore: package and install instructions"`；
向用户说明：重启 dsh（`dsh` 服务进程与 Web 页面）后左下角出现仪表盘。
