window.__ModuleLoader__.load({
  id: 'deepseek-token-dashboard',
  factory: (require) => {
    'use strict'
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')

    var inject = ['slots', 'sessions', 'timer']
    var REFRESH_MS = 60_000

    // 主题 token（Theme.listTokens 实测）均带兜底值，缺失时仍可渲染。
    var C = {
      label: 'var(--dsw-alias-label-primary, #e6e6e6)',
      label2: 'var(--dsw-alias-label-secondary, rgba(230, 230, 230, 0.72))',
      layer: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.16))',
      border: 'var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
      brand: 'var(--dsw-alias-brand-primary, #4f8cff)',
      ok: 'var(--dsw-alias-state-success-primary, #30a46c)',
      warn: 'var(--dsw-alias-state-warn-primary, #f5a623)',
      error: 'var(--dsw-alias-state-error-primary, #e5484d)',
    }

    var BAR_STYLE = {
      display: 'flex', height: 7, borderRadius: 3, overflow: 'hidden',
      background: C.layer, border: '1px solid ' + C.border,
    }

    function fmtNum(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('zh-CN') : '0'
    }

    function fmtMoney(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : '–'
    }

    // 紧凑读数（带进度条）：常驻“设置”旁边，信息精简。
    // 第一行：合计 + 花费；第二行：Token 构成堆叠条；第三行：花费/余额利用率条。
    function Readout(props) {
      var dash = props.useSessions(function (s) {
        if (!s.current) return null
        var row_ = s.byId[s.current]
        return row_ && row_.projectionValues ? row_.projectionValues.tokenDashboard || null : null
      })
      var wide = props.wide === true

      if (!dash) return null

      var t = dash.tokens || {}
      var c = dash.costCny || null
      var b = dash.balance
      var cost = c ? c.total : 0
      var costShown = c ? fmtMoney(cost) : '–'

      // Token 构成堆叠条：输入=品牌蓝 / 输出=绿 / 缓存(读+写)=灰
      var segs = [
        { v: t.input || 0, color: C.brand },
        { v: t.output || 0, color: C.ok },
        { v: (t.cacheRead || 0) + (t.cacheWrite || 0), color: C.label2 },
      ]
      var visible = segs.filter(function (s) { return s.v > 0 })

      // 花费/会话起始余额利用率：分母用会话开始时的余额快照（当前余额已扣掉本会话花费，
      // 直接相除会出现“花费 ¥7 > 剩余 ¥5”的假超支）；条宽封顶 100%，超支显示真实倍数
      var balStart = Number.isFinite(dash.balanceAtStart) && dash.balanceAtStart > 0 ? dash.balanceAtStart : NaN
      // 仅 CNY 余额参与比例，避免人民币花费/外币余额混算
      var hasBal = Number.isFinite(balStart) && !!b && b.currency === 'CNY'
      var rawRatio = hasBal ? cost / balStart : 0
      var pct = Math.round(rawRatio * 1000) / 10
      var barPct = Math.min(rawRatio, 1) * 100
      var utilColor = rawRatio >= 1 ? C.error : rawRatio >= 0.5 ? C.warn : C.ok
      var over = hasBal && rawRatio > 1 ? cost - balStart : 0

      var balanceTip = b && b.total !== null
        ? (b.currency === 'CNY' ? '¥' : b.currency + ' ') + b.total + (b.isAvailable ? '' : '（不可用）')
        : (dash.balanceError ? '不可用：' + dash.balanceError : '获取中…')

      var model = dash.model || 'unknown'
      var shortModel = model.replace(/^deepseek-/, '')
      var modelKnown = dash.modelKnown !== false
      var modelNote = modelKnown
        ? '（按 ' + model + ' 各事件发生时段的单价累计）'
        : '（' + model + ' 不在内置单价表，按默认价估算）'

      var tip = '当前会话 Token ' + fmtNum(t.total) +
        '（输入 ' + fmtNum(t.input) + ' / 输出 ' + fmtNum(t.output) + ' / 缓存 ' + fmtNum((t.cacheRead || 0) + (t.cacheWrite || 0)) + '）' +
        ' · 花费 ¥' + costShown + modelNote +
        ' · 会话起始余额 ¥' + (hasBal ? fmtMoney(balStart) : '–') +
        ' · 当前余额 ' + balanceTip +
        (over > 0 ? ' · 已超支 ¥' + fmtMoney(over) : '')

      if (!wide) {
        // 收起态（56px rail）：只显示一个状态圆点，悬停查看详情。
        return React.createElement('span', {
          title: tip,
          'aria-label': tip,
          style: {
            width: 12, height: 12, borderRadius: 6, background: C.brand,
            display: 'inline-block', alignSelf: 'center', flexShrink: 0,
          },
        })
      }

      var dot = React.createElement('span', {
        style: { width: 8, height: 8, borderRadius: 4, background: C.brand, display: 'inline-block', marginRight: 4 },
      })

      var children = [
        // 第一行：合计 + 花费
        React.createElement('div', { key: 'h', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 } },
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', color: C.label2 } },
            dot,
            'Token ',
            React.createElement('span', { style: { color: C.label, fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }, fmtNum(t.total))),
          React.createElement('span', { style: { color: C.label, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: 4 } },
            '¥' + costShown,
            model !== 'unknown'
              ? React.createElement('span', { style: { color: modelKnown ? C.label2 : C.warn, fontSize: 10 } }, shortModel)
              : null)),
        // 第二行：Token 构成堆叠条
        React.createElement('div', { key: 'comp', style: BAR_STYLE },
          visible.length === 0
            ? React.createElement('div', { style: { flex: 1 } })
            : visible.map(function (s, i) {
                return React.createElement('div', { key: i, style: { flexGrow: s.v, background: s.color } })
              })),
      ]

      // 第三行：花费/余额利用率条 + 百分比（余额不可用时隐藏）
      if (hasBal) {
        children.push(
          React.createElement('div', { key: 'util', style: { display: 'flex', alignItems: 'center', gap: 6 } },
            React.createElement('div', { style: Object.assign({}, BAR_STYLE, { flex: 1 }) },
              React.createElement('div', { style: { width: barPct.toFixed(1) + '%', background: utilColor, transition: 'width .4s ease' } })),
            React.createElement('span', { style: { color: over > 0 ? C.error : C.label2, fontSize: 11, fontVariantNumeric: 'tabular-nums', minWidth: 42, textAlign: 'right' } }, pct + '%')))
      }

      return React.createElement('div', {
        title: tip,
        style: {
          display: 'flex', flexDirection: 'column', gap: 4,
          fontSize: 12, lineHeight: '18px', color: C.label2,
          padding: '4px 8px', whiteSpace: 'nowrap', userSelect: 'none',
          borderRadius: 8, minWidth: 176,
        },
      }, children)
    }

    function apply(ctx) {
      // 余额兜底刷新：重新拉取会话列表基线（含最新投影值），容忍失败。
      ctx.timer.interval(function () {
        var p = ctx.sessions.refresh()
        if (p && typeof p.catch === 'function') p.catch(function () {})
      }, REFRESH_MS)

      ctx.slots.inject('sidebar.footer.action', function () {
        return ctx.slots.register(
          { name: 'sidebar.footer.action', id: 'token-dashboard', order: 10, label: function () { return 'Token 仪表盘' } },
          Readout
        )
      })
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
