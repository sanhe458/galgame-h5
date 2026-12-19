/**
 * 舞台：背景、立绘、特效、UI 壳
 *
 * 用 DOM + CSS 合成层而不是 canvas：手机 WebView 对 transform/opacity 的硬件加速很成熟，
 * 文字排版（中英日混排、标点挤压、自动换行）也交给浏览器最省事。
 * 这层只管"画"，剧情推进在 core/engine.js 里。
 */

import { el, on } from '../core/dom.js'
import { tween, sleep } from '../core/tween.js'
import { POSITION_X, POSITION_X_PORTRAIT } from '../core/assets.js'

const BREAKPOINT_TABLET = 600

/** 把立绘的宽高比写进 --char-ratio：不同作者的立绘比例不一样，宽度要跟着高度走 */
function syncCharRatio(node, img) {
  const apply = () => {
    if (img.naturalWidth && img.naturalHeight) {
      node.style.setProperty('--char-ratio', (img.naturalWidth / img.naturalHeight).toFixed(4))
    }
  }
  if (img.complete && img.naturalWidth) apply()
  else img.addEventListener('load', apply, { once: true })
}

/** 快捷栏图标：16×16、描边风格，跟主题色走 currentColor */
const ICONS = {
  auto: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5.5 3.2 12 8l-6.5 4.8V3.2Z" fill="currentColor"/></svg>',
  skip: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 3.5 8 8l-5 4.5v-9Z" fill="currentColor"/><path d="M8.5 3.5 13.5 8l-5 4.5v-9Z" fill="currentColor"/></svg>',
  history:
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8V8l2.2 1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  save: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.2 3.2h7.2l2.4 2.4v7.2H3.2V3.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M5.4 3.2v3.6h4.2V3.2" stroke="currentColor" stroke-width="1.2"/><path d="M5.4 12.8V9.6h5.2v3.2" stroke="currentColor" stroke-width="1.2"/></svg>',
  menu: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.6 4.6h10.8M2.6 8h10.8M2.6 11.4h10.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
}

export class Stage {
  constructor(options) {
    this.mount = options.mount
    this.assets = options.assets
    this.bridge = options.bridge
    this.config = options.config || {}
    this.characters = new Map()
    this.characterDefs = this.config.characters || {}
    this.bgSlot = 0
    this.bgUrl = ''
    this.uiVisible = true
    this.safeArea = { top: 0, right: 0, bottom: 0, left: 0 }
    this.capsule = { top: 0, right: 0, width: 0, height: 0 }
    this._resizeHandlers = new Set()
    this._toastTimer = 0
    this._titleTimer = 0
    this._build()
    this._bindResize()
    this.measure()
  }

  _build() {
    this.root = el('div', { class: 'gal-root', dataset: { theme: this.config.theme || 'default' } })
    this.viewport = el('div', { class: 'gal-viewport' })

    this.bgLayer = el('div', { class: 'gal-bg-layer' })
    this.bgNodes = [0, 1].map((i) => el('div', { class: 'gal-bg', dataset: { slot: String(i) } }))
    this.bgLayer.append(...this.bgNodes)

    this.charLayer = el('div', { class: 'gal-char-layer' })
    this.fxLayer = el('div', { class: 'gal-fx-layer' })

    this.uiLayer = el('div', { class: 'gal-ui' })
    this.dialogue = el('div', { class: 'gal-dialogue' })
    this.nameplate = el('div', { class: 'gal-name' })
    this.textNode = el('div', { class: 'gal-text' })
    this.nextMark = el('div', { class: 'gal-next', 'aria-hidden': 'true' })
    this.dialogue.append(this.nameplate, this.textNode, this.nextMark)

    this.toolbar = el('div', { class: 'gal-toolbar' })
    this.choicesLayer = el('div', { class: 'gal-choices', role: 'group' })

    this.uiLayer.append(this.choicesLayer, this.toolbar, this.dialogue)

    this.titleCard = el('div', { class: 'gal-chapter-card' })
    this.toastNode = el('div', { class: 'gal-toast', role: 'status' })
    this.overlayLayer = el('div', { class: 'gal-overlay' })
    this.titleLayer = el('div', { class: 'gal-title-layer' })
    this.dialogLayer = el('div', { class: 'gal-dialog-layer' })

    this.viewport.append(
      this.bgLayer,
      this.charLayer,
      this.fxLayer,
      this.uiLayer,
      this.titleCard,
      this.titleLayer,
      this.overlayLayer,
      this.dialogLayer,
      this.toastNode,
    )
    this.root.append(this.viewport)
    this.mount.append(this.root)
  }

  _bindResize() {
    let lastWidth = window.innerWidth
    const handle = () => {
      // 手机软键盘弹出会让高度骤变，宽度不变时不做重排，避免画面抖一下
      const widthChanged = Math.abs(window.innerWidth - lastWidth) > 1
      lastWidth = window.innerWidth
      this.measure()
      if (widthChanged) for (const cb of this._resizeHandlers) cb(this.getMetrics())
    }
    window.addEventListener('resize', handle, { passive: true })
    window.addEventListener('orientationchange', () => setTimeout(handle, 120), { passive: true })
    if (window.visualViewport) window.visualViewport.addEventListener('resize', handle, { passive: true })
  }

  onResize(cb) {
    this._resizeHandlers.add(cb)
    return () => this._resizeHandlers.delete(cb)
  }

  /** 量一次安全区、胶囊按钮位置和断点，写进 CSS 变量 */
  measure() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.orientation = h > w ? 'portrait' : 'landscape'
    this.tier = Math.min(w, h) >= BREAKPOINT_TABLET ? 'tablet' : 'phone'
    this.safeArea = (this.bridge && this.bridge.safeArea && this.bridge.safeArea()) || this.safeArea
    this.capsule = (this.bridge && this.bridge.capsule && this.bridge.capsule()) || this.capsule

    const style = this.root.style
    style.setProperty('--sa-top', `${Math.round(this.safeArea.top)}px`)
    style.setProperty('--sa-right', `${Math.round(this.safeArea.right)}px`)
    style.setProperty('--sa-bottom', `${Math.round(this.safeArea.bottom)}px`)
    style.setProperty('--sa-left', `${Math.round(this.safeArea.left)}px`)
    // 平台悬浮胶囊：右上角一块 160×32 的"系统地带"，我们的按钮必须绕开
    style.setProperty('--capsule-w', `${Math.round(this.capsule.width)}px`)
    style.setProperty('--capsule-h', `${Math.round(this.capsule.height)}px`)
    style.setProperty('--capsule-right', `${Math.round(this.capsule.right)}px`)
    style.setProperty('--capsule-top', `${Math.round(this.capsule.top)}px`)
    style.setProperty(
      '--capsule-avoid',
      this.capsule.width > 0 ? `${Math.round(this.capsule.width + this.capsule.right + 12)}px` : '0px',
    )

    // 这些派生值在旧内核（Chrome 80 一档）里没法用 CSS 的 max() 算，统一在 JS 里算好写进去。
    // CSS 里对应的默认值是固定 px，没有 JS 覆盖时也成立。
    const tablet = this.tier === 'tablet'
    const uiPadX = Math.max(tablet ? 28 : 16, this.safeArea.left + (tablet ? 24 : 14))
    const uiPadR = Math.max(tablet ? 28 : 16, this.safeArea.right + (tablet ? 24 : 14))
    const dialogueBottom = Math.max(14, this.safeArea.bottom) + 6
    style.setProperty('--ui-pad-x', `${Math.round(uiPadX)}px`)
    style.setProperty('--ui-pad-right', `${Math.round(uiPadR)}px`)
    style.setProperty('--dialogue-bottom', `${Math.round(dialogueBottom)}px`)

    this.root.dataset.orientation = this.orientation
    this.root.dataset.tier = this.tier
    this.root.dataset.capsule = this.capsule.width > 0 ? 'on' : 'off'
  }

  getMetrics() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      orientation: this.orientation,
      tier: this.tier,
      safeArea: { ...this.safeArea },
      capsule: { ...this.capsule },
    }
  }

  // ---------------- 背景 ----------------

  async setBackground(name, options = {}) {
    const transition = options.transition || 'fade'
    const duration = options.duration != null ? Number(options.duration) : 0.4
    const url = await this.assets.resolveUrl(name, 'bg')
    if (!url) return
    if (url === this.bgUrl && transition !== 'none') return

    const nextSlot = 1 - this.bgSlot
    const nextNode = this.bgNodes[nextSlot]
    const prevNode = this.bgNodes[this.bgSlot]

    nextNode.style.backgroundImage = `url("${url}")`
    nextNode.style.opacity = ''
    nextNode.style.transform = ''
    nextNode.dataset.state = 'in'
    this.bgUrl = url
    this.bgSlot = nextSlot

    if (transition === 'none' || duration <= 0) {
      nextNode.style.opacity = '1'
      prevNode.style.opacity = '0'
      prevNode.style.backgroundImage = ''
      return
    }

    if (transition === 'slide' || transition === 'slideleft') {
      nextNode.style.transform = 'translateX(100%)'
      nextNode.style.opacity = '1'
      await Promise.all([
        tween({
          duration,
          easing: 'easeOutCubic',
          onUpdate: (t) => {
            nextNode.style.transform = `translateX(${(1 - t) * 100}%)`
            prevNode.style.transform = `translateX(${-t * 100}%)`
          },
        }).promise,
      ])
      prevNode.style.opacity = '0'
      prevNode.style.backgroundImage = ''
      prevNode.style.transform = ''
      nextNode.style.transform = ''
      return
    }

    if (transition === 'zoom' || transition === 'blur') {
      nextNode.style.opacity = '0'
      prevNode.style.opacity = '1'
      await tween({
        duration,
        easing: 'easeOutCubic',
        onUpdate: (t) => {
          nextNode.style.opacity = String(t)
          nextNode.style.transform = `scale(${1.06 - 0.06 * t})`
        },
      }).promise
      prevNode.style.opacity = '0'
      prevNode.style.backgroundImage = ''
      prevNode.style.transform = ''
      nextNode.style.transform = ''
      return
    }

    // 默认交叉淡入
    nextNode.style.opacity = '0'
    await tween({
      duration,
      easing: 'easeInOutQuad',
      onUpdate: (t) => {
        nextNode.style.opacity = String(t)
        prevNode.style.opacity = String(1 - t)
      },
    }).promise
    prevNode.style.opacity = '0'
    prevNode.style.backgroundImage = ''
    nextNode.style.opacity = '1'
  }

  setBackgroundImmediate(url) {
    this.bgNodes.forEach((n, i) => {
      if (i === this.bgSlot) {
        n.style.backgroundImage = `url("${url}")`
        n.style.opacity = '1'
      } else {
        n.style.backgroundImage = ''
        n.style.opacity = '0'
      }
    })
    this.bgUrl = url
  }

  // ---------------- 立绘 ----------------

  _def(id) {
    return this.characterDefs[id] || {}
  }

  _spriteName(id, expr) {
    const def = this._def(id)
    const sprites = def.sprites || def.sprite || {}
    if (typeof sprites === 'string') return sprites
    const keys = Object.keys(sprites)
    if (!keys.length) return ''
    const want = expr || 'normal'
    if (sprites[want]) return sprites[want]
    if (sprites.normal) return sprites.normal
    return sprites[keys[0]]
  }

  /** 显示/更新一个角色。同 id 重复调用只切换表情与位置，不重新入场 */
  async showCharacter(id, options = {}) {
    const def = this._def(id)
    const expr = options.expr || 'normal'
    const pos = options.pos || 'center'
    const transition = options.transition || 'fade'
    const duration = options.duration != null ? Number(options.duration) : 0.3
    const scale = options.scale || def.scale || 1

    const spriteName = this._spriteName(id, expr)
    let existing = this.characters.get(id)

    if (!spriteName) {
      if (existing) return
      // 没有立绘配置就当"只有名字"的角色，不影响剧情
      return
    }

    const url = await this.assets.resolveUrl(spriteName, 'char')
    if (!url) return

    if (!existing) {
      const node = el('div', {
        class: 'gal-char',
        dataset: { id },
        style: {
          '--pos-x': this.orientation === 'portrait' ? POSITION_X_PORTRAIT[pos] || '50%' : POSITION_X[pos] || '50%',
        },
      })
      const img = el('img', {
        class: 'gal-char-img is-active',
        src: url,
        alt: def.name || id,
        draggable: 'false',
      })
      img.decoding = 'async'
      node.append(img)
      syncCharRatio(node, img)
      node.style.setProperty('--char-scale', String(scale))
      this.charLayer.append(node)
      existing = { node, img, expr, pos, url }
      this.characters.set(id, existing)
      this._enter(node, transition, duration)
      return
    }

    // 位置移动
    const targetX =
      this.orientation === 'portrait' ? POSITION_X_PORTRAIT[pos] || '50%' : POSITION_X[pos] || '50%'
    if (existing.pos !== pos) {
      existing.node.style.setProperty('--pos-x', targetX)
      existing.pos = pos
    }
    if (scale !== 1 || existing.scale) {
      existing.node.style.setProperty('--char-scale', String(scale))
      existing.scale = scale
    }

    // 表情切换：新图叠上去淡入，旧图淡出，避免 src 替换时闪一下
    if (url !== existing.url) {
      const oldImg = existing.img
      const img = el('img', {
        class: 'gal-char-img is-entering',
        src: url,
        alt: def.name || id,
        draggable: 'false',
      })
      img.decoding = 'async'
      existing.node.append(img)
      existing.img = img
      existing.url = url
      existing.expr = expr
      await Promise.all([
        tween({
          duration,
          easing: 'easeOutQuad',
          onUpdate: (t) => {
            img.style.opacity = String(t)
          },
        }).promise,
        tween({
          duration,
          easing: 'easeInQuad',
          onUpdate: (t) => {
            oldImg.style.opacity = String(1 - t)
          },
        }).promise,
      ])
      img.classList.remove('is-entering')
      oldImg.remove()
    }
  }

  _enter(node, transition, duration) {
    if (transition === 'none' || duration <= 0) {
      node.style.opacity = '1'
      return
    }
    node.style.setProperty('--char-dur', `${duration}s`)
    node.dataset.enter = transition === 'left' || transition === 'right' ? transition : 'fade'
    node.classList.add('is-entering')
    // 两帧之后再撤类，确保浏览器先渲染了起始状态，过渡才会真的播出来
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        node.classList.remove('is-entering')
        node.style.opacity = '1'
      })
    })
  }

  async hideCharacter(id, options = {}) {
    const duration = options.duration != null ? Number(options.duration) : 0.25
    if (id === '*') {
      await Promise.all(Array.from(this.characters.keys()).map((key) => this.hideCharacter(key, options)))
      return
    }
    const entry = this.characters.get(id)
    if (!entry) return
    this.characters.delete(id)
    if (duration <= 0 || options.transition === 'none') {
      entry.node.remove()
      return
    }
    await tween({
      duration,
      easing: 'easeInQuad',
      onUpdate: (t) => {
        entry.node.style.opacity = String(1 - t)
        entry.node.style.transform = `translateY(${t * 3}%)`
      },
    }).promise
    entry.node.remove()
  }

  clearCharacters() {
    for (const entry of this.characters.values()) entry.node.remove()
    this.characters.clear()
  }

  /** 读档恢复用：直接把立绘状态一次性摆好，不播动画 */
  applyCharacters(list = []) {
    this.clearCharacters()
    for (const item of list) {
      const def = this._def(item.id)
      const spriteName = this._spriteName(item.id, item.expr)
      if (!spriteName) continue
      const url = this.assets.guessUrl(spriteName, 'char')
      const node = el('div', {
        class: 'gal-char',
        dataset: { id: item.id },
        style: {
          '--pos-x':
            this.orientation === 'portrait'
              ? POSITION_X_PORTRAIT[item.pos] || '50%'
              : POSITION_X[item.pos] || '50%',
          opacity: '1',
        },
      })
      node.style.setProperty('--char-scale', String(item.scale || def.scale || 1))
      const img = el('img', { class: 'gal-char-img is-active', src: url, alt: def.name || item.id })
      img.decoding = 'async'
      syncCharRatio(node, img)
      node.append(img)
      this.charLayer.append(node)
      this.characters.set(item.id, { node, img, expr: item.expr, pos: item.pos, url })
    }
  }

  // ---------------- 特效 ----------------

  async shake(intensity = 1, duration = 0.35) {
    const amp = Math.max(1, Math.min(20, Number(intensity) * 6))
    const id = `shake-${Date.now()}`
    this.viewport.dataset.shake = id
    this.root.style.setProperty('--shake-amp', `${amp}px`)
    this.viewport.classList.add('is-shaking')
    await sleep(duration).promise
    this.viewport.classList.remove('is-shaking')
    delete this.viewport.dataset.shake
  }

  async flash(color = '#ffffff', duration = 0.3) {
    const node = el('div', { class: 'gal-flash', style: { background: color, opacity: '1' } })
    this.fxLayer.append(node)
    await tween({
      duration,
      easing: 'easeOutQuad',
      onUpdate: (t) => {
        node.style.opacity = String(1 - t)
      },
    }).promise
    node.remove()
  }

  // ---------------- UI 壳 ----------------

  setUIVisible(visible) {
    this.uiVisible = Boolean(visible)
    this.root.classList.toggle('is-ui-hidden', !this.uiVisible)
  }

  toggleUI() {
    this.setUIVisible(!this.uiVisible)
    return this.uiVisible
  }

  setDialogueVisible(visible) {
    this.root.classList.toggle('is-dialogue-hidden', !visible)
  }

  toast(text, duration = 1800) {
    if (!text) return
    clearTimeout(this._toastTimer)
    this.toastNode.textContent = text
    this.toastNode.classList.add('is-visible')
    this._toastTimer = setTimeout(() => this.toastNode.classList.remove('is-visible'), duration)
  }

  async showChapterCard(title, subtitle = '') {
    if (!title) return
    clearTimeout(this._titleTimer)
    this.titleCard.innerHTML = ''
    this.titleCard.append(
      el('div', { class: 'gal-chapter-kicker', text: subtitle }),
      el('div', { class: 'gal-chapter-title', text: title }),
    )
    this.titleCard.classList.add('is-visible')
    await sleep(1.6).promise
    this.titleCard.classList.remove('is-visible')
  }

  hideChapterCard() {
    clearTimeout(this._titleTimer)
    this.titleCard.classList.remove('is-visible')
  }

  /** 把底部快捷栏按钮接到外面传进来的动作上 */
  mountToolbar(actions) {
    this.toolbar.innerHTML = ''
    const mk = (key, label, icon, title) => {
      const btn = el('button', {
        class: 'gal-tool',
        type: 'button',
        dataset: { action: key },
        'aria-label': title || label,
        title: title || label,
      })
      const svg = el('span', { class: 'gal-tool-icon', html: icon })
      btn.append(svg, el('span', { class: 'gal-tool-label', text: label }))
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        actions[key] && actions[key]()
      })
      return btn
    }
    this.toolbar.append(
      mk('auto', '自动', ICONS.auto, '自动播放'),
      mk('skip', '快进', ICONS.skip, '快进已读'),
      mk('history', '回顾', ICONS.history, '历史记录'),
      mk('save', '存档', ICONS.save, '存档 / 读档'),
      mk('menu', '菜单', ICONS.menu, '设置'),
    )
  }

  setToolbarState(state = {}) {
    const set = (key, active) => {
      const btn = this.toolbar.querySelector(`[data-action="${key}"]`)
      if (btn) btn.classList.toggle('is-active', Boolean(active))
    }
    set('auto', state.auto)
    set('skip', state.skip)
  }

  destroy() {
    this.root.remove()
  }
}
