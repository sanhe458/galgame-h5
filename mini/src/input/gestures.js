/**
 * 触屏手势
 *
 * 手机/平板上没有鼠标右键，所有操作必须能一只手完成：
 *   轻点       → 推进对话
 *   上滑       → 历史记录
 *   下滑       → 收起/展开 UI（看立绘和 CG）
 *   长按       → 按住快进，松手停
 *   双指轻点   → 同样收起 UI（不占用单击，连点推进不会误触）
 * 外接键盘（平板 + 键盘、桌面调试）另外走键盘分支。
 *
 * 判定用 pointer events，一套代码同时吃触摸、笔和鼠标。
 */

const SWIPE_MIN = 52
const TAP_MAX_MOVE = 12
const LONG_PRESS_MS = 420

export class Gestures {
  constructor(options) {
    this.stage = options.stage
    this.onAdvance = options.onAdvance || (() => {})
    this.onHistory = options.onHistory || (() => {})
    this.onMenu = options.onMenu || (() => {})
    this.onToggleUI = options.onToggleUI || (() => {})
    this.onSkipHold = options.onSkipHold || (() => {})
    this.onAutoToggle = options.onAutoToggle || (() => {})

    this._start = null
    this._longPressTimer = 0
    this._skipping = false

    this._bind()
  }

  _interactiveTarget(target) {
    return Boolean(
      target &&
        target.closest &&
        target.closest(
          'button, input, textarea, select, a, .gal-panel, .gal-choices, .gal-toolbar, .gal-local-input, .gal-title-layer, .gal-dialog-layer',
        ),
    )
  }

  _bind() {
    const root = this.stage.root
    root.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        if (this._interactiveTarget(e.target)) return
        this._start = {
          x: e.clientX,
          y: e.clientY,
          at: Date.now(),
          pointerId: e.pointerId,
          moved: false,
          multi: e.isPrimary === false,
        }
        if (!e.isPrimary) return
        this._longPressTimer = setTimeout(() => {
          if (!this._start || this._start.moved) return
          this._skipping = true
          this.onSkipHold(true)
          if (navigator.vibrate) navigator.vibrate(8)
        }, LONG_PRESS_MS)
      },
      { passive: true },
    )

    root.addEventListener(
      'pointermove',
      (e) => {
        if (!this._start) return
        const dx = e.clientX - this._start.x
        const dy = e.clientY - this._start.y
        if (Math.hypot(dx, dy) > TAP_MAX_MOVE) {
          this._start.moved = true
          clearTimeout(this._longPressTimer)
        }
      },
      { passive: true },
    )

    const finish = (e, cancelled) => {
      clearTimeout(this._longPressTimer)
      const start = this._start
      this._start = null
      if (this._skipping) {
        this._skipping = false
        this.onSkipHold(false)
        return
      }
      if (!start || cancelled) return

      const dx = e.clientX - start.x
      const dy = e.clientY - start.y
      const dist = Math.hypot(dx, dy)

      if (dist >= SWIPE_MIN) {
        if (Math.abs(dy) > Math.abs(dx)) {
          if (dy < 0) this.onHistory()
          else this.onToggleUI()
        } else if (dx < 0) {
          this.onMenu()
        } else {
          this.onHistory()
        }
        return
      }

      if (start.moved) return
      // 不做"双击隐藏 UI"：玩家连点跳过对话时很容易误触，
      // 收起 UI 交给下滑和双指，单击永远是推进。
      this.onAdvance()
    }

    root.addEventListener('pointerup', (e) => finish(e, false), { passive: true })
    root.addEventListener('pointercancel', (e) => finish(e, true), { passive: true })
    root.addEventListener('contextmenu', (e) => {
      // 长按会弹系统菜单，挡住，避免打断快进
      e.preventDefault()
    })

    // 双指轻点收起 UI
    root.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2 && !this._interactiveTarget(e.target)) this.onToggleUI()
      },
      { passive: true },
    )

    document.addEventListener('keydown', (e) => {
      if (this._interactiveTarget(e.target)) return
      switch (e.key) {
        case ' ':
        case 'Enter':
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault()
          this.onAdvance()
          break
        case 'Escape':
          this.onMenu()
          break
        case 'ArrowUp':
          this.onHistory()
          break
        case 'h':
        case 'H':
          this.onToggleUI()
          break
        case 'Control':
          this.onSkipHold(true)
          break
        default:
          break
      }
    })
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Control') this.onSkipHold(false)
    })
  }
}
