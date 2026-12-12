/**
 * 标题画面
 *
 * 按标准 galgame 主视觉排布（参考《千恋＊万花》这类作品与 WebGAL 的 title 模板）：
 *   - 全屏主视觉图，缓慢推近，四周压暗
 *   - 居中的标题 logo（渐变字 + 描边 + 投影），上下配装饰线与副标题
 *   - 竖排菜单：纯文字 + 左右短线，悬停/按下时线变长、文字染色
 *   - 底部居中一行版权/版本
 *
 * 换成美术成品时，把 titleScreen.logo 指向一张透明 PNG 即可，其余排版不变。
 */

import { el } from '../core/dom.js'

export class TitleScreen {
  constructor(options) {
    this.stage = options.stage
    this.config = options.config || {}
    this.assets = options.assets
    this.layer = options.stage.titleLayer
    this.visible = false
    this.handlers = options.handlers || {}
    this._floatTimer = 0
  }

  async show(meta = {}) {
    const cfg = this.config.titleScreen || {}
    this.visible = true
    this.layer.innerHTML = ''
    this.layer.classList.add('is-visible')

    // ---- 主视觉 ----
    const bgName = cfg.background || this.config.titleBg || ''
    if (bgName) {
      const url = await this.assets.resolveUrl(bgName, 'bg')
      if (url) {
        const bg = el('div', { class: 'gal-title-bg' })
        bg.style.backgroundImage = `url("${url}")`
        this.layer.append(bg)
      }
    }
    this.layer.append(el('div', { class: 'gal-title-vignette' }))
    this.layer.append(this._particles(cfg.particles ?? 10))

    // ---- 标题 ----
    const content = el('div', { class: 'gal-title-content' })
    const logo = el('div', { class: 'gal-title-logo' })

    if (cfg.logo) {
      const url = await this.assets.resolveUrl(cfg.logo, 'ui')
      logo.append(el('img', { class: 'gal-title-logo-img', src: url, alt: cfg.title || '' }))
    } else {
      if (cfg.jp) logo.append(el('div', { class: 'gal-title-jp', text: cfg.jp }))
      const rule = el('div', { class: 'gal-title-rule' })
      rule.append(el('i'), el('span', { text: cfg.rule || '' }), el('i'))
      const main = el('h1', { class: 'gal-title-main' })
      main.textContent = cfg.title || this.config.title || '未命名作品'
      logo.append(rule, main)
      if (cfg.subtitle) logo.append(el('div', { class: 'gal-title-sub', text: cfg.subtitle }))
    }
    content.append(logo)

    // ---- 菜单 ----
    const canContinue = Boolean(meta.lastSlot)
    const items = [
      ['start', '开始游戏', true],
      ['continue', '继续游戏', canContinue],
      ['load', '读取存档', canContinue],
      ['settings', '设置', true],
    ]
    const menu = el('nav', { class: 'gal-title-menu' })
    items.forEach(([key, label, enabled], i) => {
      if (!enabled) return
      const btn = el('button', {
        class: `gal-title-item${i === 0 ? ' is-primary' : ''}`,
        type: 'button',
        dataset: { action: key },
      })
      btn.append(el('span', { class: 'gal-title-item-text', text: label }))
      btn.addEventListener('click', () => {
        const fn = this.handlers[key]
        if (fn) fn()
      })
      menu.append(btn)
    })
    content.append(menu)

    // ---- 底部 ----
    const foot = el('div', { class: 'gal-title-foot' })
    foot.append(
      el('span', { text: cfg.copyright || `© ${new Date().getFullYear()} ${this.config.author || ''}`.trim() }),
      el('span', { class: 'gal-title-dot', text: '·' }),
      el('span', { text: cfg.version || `v${this.config.version || '0.1.0'}` }),
    )
    content.append(foot)

    this.layer.append(content)
    this._startFloatingParticles()
  }

  _particles(count) {
    const wrap = el('div', { class: 'gal-title-particles', 'aria-hidden': 'true' })
    const n = Math.max(0, Math.min(24, Number(count) || 0))
    for (let i = 0; i < n; i += 1) {
      const size = 3 + Math.random() * 9
      const dot = el('span', {
        style: {
          left: `${Math.random() * 100}%`,
          top: `${Math.random() * 100}%`,
          width: `${size}px`,
          height: `${size}px`,
          animationDelay: `${(Math.random() * 9).toFixed(2)}s`,
          animationDuration: `${(7 + Math.random() * 8).toFixed(2)}s`,
          opacity: String(0.15 + Math.random() * 0.4),
        },
      })
      wrap.append(dot)
    }
    return wrap
  }

  _startFloatingParticles() {
    // 光斑用 CSS 动画即可，这里只记录句柄方便切走时清掉
    clearInterval(this._floatTimer)
    this._floatTimer = 0
  }

  hide() {
    this.visible = false
    this.layer.classList.remove('is-visible')
    clearInterval(this._floatTimer)
    setTimeout(() => {
      if (!this.visible) this.layer.innerHTML = ''
    }, 340)
  }
}
