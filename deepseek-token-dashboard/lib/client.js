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
      bg: 'var(--dsw-alias-bg-overlay, rgba(24, 26, 32, 0.94))',
      border: 'var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
      label: 'var(--dsw-alias-label-primary, #e6e6e6)',
      label2: 'var(--dsw-alias-label-secondary, rgba(230, 230, 230, 0.72))',
      error: 'var(--dsw-alias-state-error-primary, #e5484d)',
      ok: 'var(--dsw-alias-state-success-primary, #30a46c)',
      warn: 'var(--dsw-alias-state-warn-primary, #f5a623)',
    }

    function panelStyle() {
      return {
        position: 'fixed',
        left: 16,
        bottom: 16,
        zIndex: 1000,
        pointerEvents: 'auto',
        fontSize: 12,
        lineHeight: '18px',
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid ' + C.border,
        background: C.bg,
        color: C.label,
        boxShadow: '0 2px 12px rgba(0, 0, 0, 0.25)',
        maxWidth: 300,
        userSelect: 'none',
        fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)',
      }
    }

    function chipStyle() {
      return Object.assign(panelStyle(), { cursor: 'pointer', textAlign: 'center', minWidth: 96 })
    }

    function row(label, value, valueColor, title) {
      return React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', gap: 16 } },
        React.createElement('span', { style: { color: C.label2, whiteSpace: 'nowrap' } }, label),
        React.createElement(
          'span',
          { title: title || undefined, style: { fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: valueColor || C.label, wordBreak: 'break-all', textAlign: 'right' } },
          value
        )
      )
    }

    function fmt(n) {
      return typeof n === 'number' ? n.toFixed(2) : '–'
    }

    function Dashboard(props) {
      var dash = props.useSessions(function (s) {
        if (!s.current) return null
        var row_ = s.byId[s.current]
        return row_ && row_.projectionValues ? row_.projectionValues.tokenDashboard || null : null
      })
      var openState = React.useState(true)
      var open = openState[0]
      var setOpen = openState[1]

      if (!dash) {
        return React.createElement('div', { style: chipStyle(), title: '等待会话数据…' }, 'Token 仪表盘')
      }
      if (!open) {
        var totalTokens = (dash.tokens && dash.tokens.total) || 0
        var chipCost = dash.costCny ? fmt(dash.costCny.total) : '–'
        return React.createElement(
          'div',
          { style: chipStyle(), onClick: function () { setOpen(true) }, title: '点击展开' },
          'T ' + totalTokens + ' · ¥' + chipCost
        )
      }

      var t = dash.tokens || {}
      var c = dash.costCny || null
      var b = dash.balance
      var balanceLine
      var balanceColor = C.label
      if (b && b.total !== null) {
        var symbol = b.currency === 'CNY' ? '¥' : (b.currency + ' ')
        balanceLine = symbol + b.total + (b.granted !== null ? '（赠 ' + b.granted + '）' : '') + (b.isAvailable ? '' : '（不可用）')
        if (dash.balanceError) balanceLine += '（刷新失败）'
        balanceColor = b.isAvailable ? C.ok : C.warn
      } else if (dash.balanceError) {
        balanceLine = '不可用：' + dash.balanceError
        balanceColor = C.error
      } else {
        balanceLine = '获取中…'
      }

      return React.createElement(
        'div',
        { style: panelStyle() },
        React.createElement(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 } },
          React.createElement('span', { style: { fontWeight: 700 } }, 'Token 仪表盘'),
          React.createElement(
            'button',
            {
              type: 'button',
              onClick: function () { setOpen(false) },
              style: { background: 'none', border: 'none', color: C.label2, cursor: 'pointer', padding: 0, fontSize: 12 },
              title: '折叠',
            },
            '—'
          )
        ),
        row('输入/输出', String(t.input || 0) + ' / ' + String(t.output || 0), undefined, '未命中输入 / 输出 tokens'),
        row('缓存读/写', String(t.cacheRead || 0) + ' / ' + String(t.cacheWrite || 0), undefined, '缓存命中读取 / 缓存写入 tokens'),
        row('合计', String(t.total || 0), undefined, '当前会话累计 tokens'),
        row('预估花费', '¥' + fmt(c ? c.total : 0), undefined, '按 deepseek-chat 官方单价估算（可配置）'),
        row('余额', balanceLine, balanceColor, 'DeepSeek 账户剩余额度')
      )
    }

    function apply(ctx) {
      // 余额兜底刷新：重新拉取会话列表基线（含最新投影值），容忍失败。
      ctx.timer.interval(function () {
        var p = ctx.sessions.refresh()
        if (p && typeof p.catch === 'function') p.catch(function () {})
      }, REFRESH_MS)

      ctx.slots.inject('shell.overlay', function () {
        return ctx.slots.register(
          { name: 'shell.overlay', id: 'token-dashboard', label: function () { return 'Token 仪表盘' } },
          Dashboard
        )
      })
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
