/** 选项面板：一次只显示一组，选完通知引擎 */

import { el } from '../core/dom.js'

export class ChoiceUI {
  constructor(options) {
    this.stage = options.stage
    this.container = options.stage.choicesLayer
    this.resolve = null
    this.active = false
  }

  /**
   * @param {Array<{text:string, index:number, disabled?:boolean}>} options
   * @param {{prompt?: string}} meta
   * @returns {Promise<number>} 选中项在原始选项数组里的下标
   */
  show(options, meta = {}) {
    this.hide()
    this.active = true
    return new Promise((resolve) => {
      this.resolve = resolve
      const frag = document.createDocumentFragment()

      if (meta.prompt) {
        frag.append(el('div', { class: 'gal-choice-prompt', text: meta.prompt }))
      }

      options.forEach((option, i) => {
        const btn = el('button', {
          class: 'gal-choice',
          type: 'button',
          dataset: { index: String(option.index) },
          style: { animationDelay: `${i * 55}ms` },
        })
        btn.append(el('span', { class: 'gal-choice-text', text: option.text }))
        btn.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          if (btn.disabled) return
          this._choose(option.index)
        })
        btn.addEventListener('animationend', () => {
          btn.style.animationDelay = ''
        })
        frag.append(btn)
      })

      this.container.append(frag)
      this.container.classList.add('is-visible')
      this.stage.dialogue.classList.add('is-dimmed')
      this.stage.setUIVisible(true)
    })
  }

  _choose(index) {
    if (!this.active) return
    this.active = false
    const resolve = this.resolve
    this.resolve = null
    const buttons = this.container.querySelectorAll('.gal-choice')
    buttons.forEach((b) => {
      b.disabled = true
      if (Number(b.dataset.index) === index) b.classList.add('is-picked')
      else b.classList.add('is-faded')
    })
    setTimeout(() => {
      this.container.classList.remove('is-visible')
      this.container.innerHTML = ''
      this.stage.dialogue.classList.remove('is-dimmed')
      if (resolve) resolve(index)
    }, 180)
  }

  hide() {
    this.container.classList.remove('is-visible')
    this.container.innerHTML = ''
    this.stage.dialogue.classList.remove('is-dimmed')
    this.active = false
    this.resolve = null
  }
}
