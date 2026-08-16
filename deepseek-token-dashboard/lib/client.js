window.__ModuleLoader__.load({
  id: 'deepseek-token-dashboard',
  factory: (require) => {
    'use strict'
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')

    var inject = ['slots', 'sessions', 'timer']
    var REFRESH_MS = 60_000
    var STORE_KEY = 'dsh-token-dashboard-ui'

    // 主题 token（Theme.listTokens 实测）均带兜底值，缺失时仍可渲染。
    var C = {
      bg: 'var(--dsw-alias-bg-overlay, rgba(24, 26, 32, 0.94))',
      layer: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.16))',
      border: 'var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
      label: 'var(--dsw-alias-label-primary, #e6e6e6)',
      label2: 'var(--dsw-alias-label-secondary, rgba(230, 230, 230, 0.72))',
      brand: 'var(--dsw-alias-brand-primary, #4f8cff)',
      ok: 'var(--dsw-alias-state-success-primary, #30a46c)',
      warn: 'var(--dsw-alias-state-warn-primary, #f5a623)',
      error: 'var(--dsw-alias-state-error-primary, #e5484d)',
    }

    function loadUi() {
      try {
        var raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null
        if (!raw) return null
        var v = JSON.parse(raw)
        if (typeof v !== 'object' || v === null) return null
        return { left: v.left, bottom: v.bottom, collapsed: !!v.collapsed }
      } catch (e) {
        return null
      }
    }

    function saveUi(ui) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(ui))
      } catch (e) { /* 存储不可用时忽略 */ }
    }

    function fmtNum(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('zh-CN') : '0'
    }

    function fmtMoney(n) {
      return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : '–'
    }

    // ---------- 进度条 ----------

    // 堆叠 Token 构成条：输入 / 输出 / 缓存读 / 缓存写
    function TokenBar(props) {
      var t = props.t
      var segs = [
        { key: 'in', v: t.input || 0, color: C.brand },
        { key: 'out', v: t.output || 0, color: C.ok },
        { key: 'cr', v: t.cacheRead || 0, color: C.brand },
        { key: 'cw', v: t.cacheWrite || 0, color: C.label2 },
      ]
      var visible = segs.filter(function (s) { return s.v > 0 })

      return React.createElement('div', { style: { margin: '2px 0 6px' } },
        React.createElement('div', {
          style: {
            display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden',
            background: C.layer, border: '1px solid ' + C.border,
          },
        }, visible.length === 0
          ? React.createElement('div', { style: { flex: 1 } })
          : visible.map(function (s) {
              return React.createElement('div', { key: s.key, style: { flexGrow: s.v, background: s.color } })
            })),
        React.createElement('div', { style: { display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap' } },
          segs.map(function (s) {
            return React.createElement('span', { key: s.key, style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.label2 } },
              React.createElement('span', { style: { width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' } }),
              s.key === 'in' ? '输入' : s.key === 'out' ? '输出' : s.key === 'cr' ? '缓存读' : '缓存写',
              React.createElement('span', { style: { color: C.label, fontVariantNumeric: 'tabular-nums' } }, fmtNum(s.v)))
          })))
    }

    // 花费/余额 利用率条
    function BalanceBar(props) {
      var c = props.cost || 0
      var b = props.balance
      var balTotal = b && b.total !== null ? parseFloat(b.total) : NaN
      if (!Number.isFinite(balTotal) || balTotal <= 0) return null
      var ratio = Math.min(c / balTotal, 1)
      var pct = Math.round(ratio * 1000) / 10
      var color = ratio >= 0.9 ? C.error : ratio >= 0.5 ? C.warn : C.ok
      return React.createElement('div', { style: { marginTop: 6 } },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.label2, marginBottom: 3 } },
          React.createElement('span', {}, '本次花费 / 余额'),
          React.createElement('span', { style: { color: C.label, fontVariantNumeric: 'tabular-nums' } },
            '¥' + fmtMoney(c) + ' / ¥' + (b.total !== null ? b.total : '–') + ' · ' + pct + '%')),
        React.createElement('div', { style: { display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: C.layer, border: '1px solid ' + C.border } },
          React.createElement('div', { style: { width: (ratio * 100).toFixed(1) + '%', background: color, transition: 'width .4s ease' } })))
    }

    // ---------- 面板 ----------

    function Dashboard(props) {
      var dash = props.useSessions(function (s) {
        if (!s.current) return null
        var row_ = s.byId[s.current]
        return row_ && row_.projectionValues ? row_.projectionValues.tokenDashboard || null : null
      })

      var uiState = React.useState(function () { return loadUi() || { left: 280, bottom: 16, collapsed: false } })
      var ui = uiState[0]
      var setUi = uiState[1]
      var dragRef = React.useRef(null)
      var panelRef = React.useRef(null)

      var open = !ui.collapsed
      var setOpen = function (v) {
        var next = { left: ui.left, bottom: ui.bottom, collapsed: !v }
        setUi(next)
        saveUi(next)
      }

      var onDragStart = function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return
        var target = e.currentTarget
        target.setPointerCapture(e.pointerId)
        dragRef.current = { sx: e.clientX, sy: e.clientY, left: ui.left, bottom: ui.bottom, moved: false }
      }
      var onDragMove = function (e) {
        var d = dragRef.current
        if (!d) return
        var dx = e.clientX - d.sx
        var dy = e.clientY - d.sy
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return
        d.moved = true
        var w = panelRef.current ? panelRef.current.offsetWidth : 300
        var h = panelRef.current ? panelRef.current.offsetHeight : 200
        var left = Math.min(Math.max(d.left + dx, 8), Math.max((window.innerWidth || 1024) - w - 8, 8))
        var bottom = Math.min(Math.max(d.bottom - dy, 8), Math.max((window.innerHeight || 768) - h - 8, 8))
        setUi({ left: left, bottom: bottom, collapsed: ui.collapsed })
      }
      var onDragEnd = function (e) {
        var d = dragRef.current
        if (!d) return
        dragRef.current = null
        try { e.currentTarget.releasePointerCapture(e.pointerId) } catch (err) { /* 已释放 */ }
        if (d.moved) saveUi(ui)
      }

      if (!dash) {
        return React.createElement('div', {
          ref: panelRef,
          style: {
            position: 'fixed', left: ui.left, bottom: ui.bottom, zIndex: 1000,
            pointerEvents: 'auto', padding: '6px 12px', borderRadius: 999,
            border: '1px solid ' + C.border, background: C.bg, color: C.label,
            fontSize: 12, boxShadow: '0 2px 10px rgba(0,0,0,.25)',
            fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)', userSelect: 'none',
          },
          title: '等待会话数据…',
        },
          React.createElement('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
            React.createElement('span', { style: { width: 8, height: 8, borderRadius: 4, background: C.brand, display: 'inline-block' } }),
            'Token 仪表盘'))
      }

      if (!open) {
        var totalTokens = (dash.tokens && dash.tokens.total) || 0
        var chipCost = dash.costCny ? fmtMoney(dash.costCny.total) : '–'
        return React.createElement('div', {
          ref: panelRef,
          style: {
            position: 'fixed', left: ui.left, bottom: ui.bottom, zIndex: 1000,
            pointerEvents: 'auto', padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
            border: '1px solid ' + C.border, background: C.bg, color: C.label,
            fontSize: 12, boxShadow: '0 2px 10px rgba(0,0,0,.25)',
            fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)', userSelect: 'none',
          },
          onClick: function () { setOpen(true) },
          title: '点击展开',
        },
          React.createElement('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
            React.createElement('span', { style: { width: 8, height: 8, borderRadius: 4, background: C.brand, display: 'inline-block' } }),
            'T ' + fmtNum(totalTokens),
            React.createElement('span', { style: { color: C.label2 } }, '·'),
            React.createElement('span', { style: { fontVariantNumeric: 'tabular-nums' } }, '¥' + chipCost)))
      }

      var t = dash.tokens || {}
      var c = dash.costCny || null
      var b = dash.balance
      var cost = c ? c.total : 0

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

      var handleStyle = {
        cursor: 'grab', touchAction: 'none', padding: '0 4px', color: C.label2,
        letterSpacing: 1, fontSize: 12, userSelect: 'none',
      }

      return React.createElement('div', {
        ref: panelRef,
        style: {
          position: 'fixed', left: ui.left, bottom: ui.bottom, zIndex: 1000,
          pointerEvents: 'auto', width: 290,
          borderRadius: 10, border: '1px solid ' + C.border, background: C.bg, color: C.label,
          boxShadow: '0 4px 18px rgba(0,0,0,.3)',
          fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)', userSelect: 'none',
          fontSize: 12, lineHeight: '18px', overflow: 'hidden',
        },
      },
        // 顶部：标题 + 拖柄 + 折叠
        React.createElement('div', {
          style: { display: 'flex', alignItems: 'center', padding: '6px 10px', gap: 6, borderBottom: '1px solid ' + C.border },
        },
          React.createElement('span', { style: { width: 8, height: 8, borderRadius: 4, background: C.brand, display: 'inline-block' } }),
          React.createElement('span', { style: { fontWeight: 700, fontSize: 12 } }, 'Token 仪表盘'),
          React.createElement('span', { style: { flex: 1 } }),
          React.createElement('span', {
            onPointerDown: onDragStart,
            onPointerMove: onDragMove,
            onPointerUp: onDragEnd,
            onPointerCancel: onDragEnd,
            style: handleStyle,
            title: '拖拽移动',
          }, '⋮⋮'),
          React.createElement('button', {
            type: 'button', onClick: function () { setOpen(false) },
            style: { background: 'none', border: 'none', color: C.label2, cursor: 'pointer', padding: '0 2px', fontSize: 12 },
            title: '折叠',
          }, '—')),
        React.createElement('div', { style: { padding: '8px 10px 10px' } },
          // 合计 + 花费
          React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 } },
            React.createElement('span', { style: { fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } }, fmtNum(t.total)),
            React.createElement('span', { style: { color: C.label2 } },
              '花费 ',
              React.createElement('span', { style: { color: C.label, fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }, '¥' + fmtMoney(cost)),
              React.createElement('span', { style: { fontSize: 10 } }, '（估算）'))),
          // Token 构成进度条
          React.createElement(TokenBar, { t: t }),
          // 花费/余额 利用率条
          React.createElement(BalanceBar, { cost: cost, balance: b }),
          // 余额行
          React.createElement('div', {
            style: { display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 6, borderTop: '1px solid ' + C.border, paddingTop: 6 },
          },
            React.createElement('span', { style: { color: C.label2 } }, '账户余额'),
            React.createElement('span', { style: { color: balanceColor, fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'right', wordBreak: 'break-all' } }, balanceLine))))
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
