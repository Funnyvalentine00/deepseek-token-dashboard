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
      brand: 'var(--dsw-alias-brand-primary, #4f8cff)',
      ok: 'var(--dsw-alias-state-success-primary, #30a46c)',
      warn: 'var(--dsw-alias-state-warn-primary, #f5a623)',
      error: 'var(--dsw-alias-state-error-primary, #e5484d)',
    }

    function fmtNum(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('zh-CN') : '0'
    }

    function fmtMoney(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : '–'
    }

    // 紧凑读数：常驻“设置”旁边，信息精简（Token 合计 / 花费 / 余额）。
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

      var balanceText
      var balanceColor = C.label2
      if (b && b.total !== null) {
        var symbol = b.currency === 'CNY' ? '¥' : (b.currency + ' ')
        balanceText = symbol + b.total
        balanceColor = b.isAvailable ? C.ok : C.warn
      } else if (dash.balanceError) {
        balanceText = '不可用'
        balanceColor = C.error
      } else {
        balanceText = '…'
      }

      var tip = '当前会话 Token ' + fmtNum(t.total) +
        ' · 花费 ¥' + fmtMoney(cost) +
        ' · 余额 ' + (b && b.total !== null ? (b.currency === 'CNY' ? '¥' : b.currency + ' ') + b.total : balanceText) +
        (dash.balanceError && b && b.total !== null ? '（刷新失败）' : '')

      if (!wide) {
        // 收起态（56px rail）：只显示一个状态圆点，悬停查看详情。
        return React.createElement('span', {
          title: tip,
          'aria-label': tip,
          style: {
            width: 10, height: 10, borderRadius: 5, background: C.brand,
            display: 'inline-block', alignSelf: 'center', flexShrink: 0,
          },
        })
      }

      var dot = React.createElement('span', {
        style: { width: 7, height: 7, borderRadius: 4, background: C.brand, display: 'inline-block', marginRight: 4 },
      })

      return React.createElement('div', {
        title: tip,
        style: {
          display: 'flex', flexDirection: 'column', gap: 1,
          fontSize: 11, lineHeight: '15px', color: C.label2,
          padding: '3px 6px', whiteSpace: 'nowrap', userSelect: 'none',
          borderRadius: 6,
        },
      },
        React.createElement('span', { style: { display: 'flex', alignItems: 'center' } },
          dot,
          'Token ',
          React.createElement('span', { style: { color: C.label, fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }, fmtNum(t.total))),
        React.createElement('span', {},
          '花费 ',
          React.createElement('span', { style: { color: C.label, fontVariantNumeric: 'tabular-nums' } }, '¥' + fmtMoney(cost)),
          ' · 余额 ',
          React.createElement('span', { style: { color: balanceColor, fontVariantNumeric: 'tabular-nums' } }, balanceText)))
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
