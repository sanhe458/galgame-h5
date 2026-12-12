/**
 * 面板：存档 / 读档 / 历史 / 设置
 *
 * 全部画在 stage 的 overlay 层里，不新开页面——手机上开新页会丢 WebView 的音频会话。
 * 样式走 CSS 变量，主题换肤不用改这里。
 */

import { el } from '../core/dom.js'
import { SLOT_IDS, SLOT_LABELS } from '../core/save.js'
import { confirm as confirmDialog } from './dialog.js'

export class MenuUI {
  constructor(options) {
    this.bridge = options.bridge
    this.stage = options.stage
    this.game = options.game
    this.config = options.config || {}
    this.settings = options.settings || {}
    this.root = options.stage.overlayLayer
    this.tab = 'saves'
    this.mode = 'save'
    this.visible = false
    this._slots = {}
  }

  // ---------------- 对外入口 ----------------

  openSaves() {
    this.tab = 'saves'
    this.mode = 'save'
    this.open()
  }

  openHistory() {
    this.tab = 'history'
    this.open()
  }

  openSettings() {
    this.tab = 'settings'
    this.open()
  }

  close() {
    this.visible = false
    this.root.classList.remove('is-open')
    this.root.innerHTML = ''
  }

  async open() {
    this.visible = true
    this.root.classList.add('is-open')
    await this.render()
  }

  // ---------------- 渲染 ----------------

  async render() {
    this.root.innerHTML = ''
    const panel = el('div', { class: 'gal-panel', role: 'dialog', 'aria-modal': 'true' })
    const head = el('header', { class: 'gal-panel-head' })
    const title = el('div', {
      class: 'gal-panel-title',
      text: { saves: this.mode === 'save' ? '存档' : '读档', history: '历史记录', settings: '设置' }[this.tab],
    })
    const tabs = el('nav', { class: 'gal-panel-tabs' })
    const tabDefs = [
      ['saves', '存档'],
      ['history', '回顾'],
      ['settings', '设置'],
    ]
    for (const [key, label] of tabDefs) {
      const btn = el('button', {
        class: `gal-tab${this.tab === key ? ' is-active' : ''}`,
        type: 'button',
        text: label,
      })
      btn.addEventListener('click', () => {
        this.tab = key
        if (key === 'saves') this.mode = 'load'
        this.render()
      })
      tabs.append(btn)
    }
    const closeBtn = el('button', { class: 'gal-panel-close', type: 'button', 'aria-label': '关闭', text: '×' })
    closeBtn.addEventListener('click', () => this.close())
    head.append(title, tabs, closeBtn)

    const body = el('div', { class: 'gal-panel-body' })
    if (this.tab === 'saves') await this._renderSaves(body)
    else if (this.tab === 'history') this._renderHistory(body)
    else this._renderSettings(body)

    panel.append(head, body)
    this.root.append(panel)
  }

  async _renderSaves(body) {
    const modeBar = el('div', { class: 'gal-segmented' })
    for (const [key, label] of [['save', '写入存档'], ['load', '读取存档']]) {
      const btn = el('button', {
        class: `gal-seg${this.mode === key ? ' is-active' : ''}`,
        type: 'button',
        text: label,
      })
      btn.addEventListener('click', () => {
        this.mode = key
        this.render()
      })
      modeBar.append(btn)
    }
    body.append(modeBar)

    this._slots = await this.game.store.listSlots()
    const grid = el('div', { class: 'gal-slot-grid' })
    const ids = [...SLOT_IDS]
    for (const id of ids) {
      const record = this._slots[id]
      const isAuto = id === 'auto' || id === 'quick'
      const card = el('button', {
        class: `gal-slot${record ? ' has-data' : ''}${isAuto ? ' is-special' : ''}`,
        type: 'button',
        dataset: { slot: id },
      })
      const label = SLOT_LABELS[id] || `存档 ${id}`
      card.append(el('div', { class: 'gal-slot-label', text: label }))
      if (record) {
        card.append(
          el('div', { class: 'gal-slot-time', text: formatTime(record.savedAt) }),
          el('div', { class: 'gal-slot-chapter', text: record.chapter || '序章' }),
          el('div', {
            class: 'gal-slot-preview',
            text: record.preview ? `${record.preview.name ? record.preview.name + '：' : ''}${record.preview.text}` : '',
          }),
        )
      } else {
        card.append(el('div', { class: 'gal-slot-empty', text: '空' }))
      }
      card.addEventListener('click', () => this._onSlotClick(id, isAuto, Boolean(record)))
      grid.append(card)
    }
    body.append(grid)
    body.append(
      el('p', {
        class: 'gal-panel-hint',
        text: '存档保存在创游云存档里，换设备登录同一个账号可以继续。自动存档在每章开始和每次选择后写入。',
      }),
    )
  }

  async _onSlotClick(id, isSpecial, hasData) {
    if (this.mode === 'save') {
      if (isSpecial) {
        this.stage.toast('这个位置由系统自动写入')
        return
      }
      if (hasData) {
        const yes = await confirmDialog(this.stage.dialogLayer, {
          title: '覆盖存档',
          message: '这个位置已经有记录了，覆盖后原来的进度会消失。',
          okText: '覆盖',
          danger: true,
        })
        if (!yes) return
      }
      await this.game.saveToSlot(id)
      this.render()
      return
    }
    if (!hasData) {
      this.stage.toast('这个位置还没有存档')
      return
    }
    const yes = await confirmDialog(this.stage.dialogLayer, {
      title: '读取存档',
      message: '当前未保存的进度会丢失，确定回到这个存档吗？',
      okText: '读取',
    })
    if (!yes) return
    this.close()
    await this.game.loadFromSlot(id)
  }

  _renderHistory(body) {
    const list = el('div', { class: 'gal-history' })
    const items = this.game.state.history
    if (!items.length) {
      list.append(el('div', { class: 'gal-history-empty', text: '还没有对话记录' }))
    }
    for (const item of items) {
      const row = el('div', { class: 'gal-history-item' })
      if (item.name) row.append(el('div', { class: 'gal-history-name', text: item.name }))
      row.append(el('div', { class: 'gal-history-text', text: item.text }))
      list.append(row)
    }
    body.append(list)
    requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight
    })
  }

  _renderSettings(body) {
    const wrap = el('div', { class: 'gal-settings' })

    const addRange = (key, label, min, max, step, format) => {
      const row = el('label', { class: 'gal-setting' })
      const value = el('span', { class: 'gal-setting-value', text: format(this.settings[key]) })
      const input = el('input', {
        type: 'range',
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(this.settings[key]),
      })
      input.addEventListener('input', () => {
        const v = Number(input.value)
        this.settings[key] = v
        value.textContent = format(v)
        this._persist()
      })
      row.append(el('span', { class: 'gal-setting-label', text: label }), input, value)
      wrap.append(row)
    }

    const addToggle = (key, label, hint) => {
      const row = el('label', { class: 'gal-setting gal-setting-toggle' })
      const input = el('input', { type: 'checkbox' })
      input.checked = Boolean(this.settings[key])
      input.addEventListener('change', () => {
        this.settings[key] = input.checked
        this._persist()
      })
      const text = el('span', { class: 'gal-setting-label' })
      text.append(el('span', { text: label }))
      if (hint) text.append(el('small', { text: hint }))
      row.append(text, input)
      wrap.append(row)
    }

    addRange('textSpeed', '文字速度', 0, 120, 5, (v) => (v <= 0 ? '瞬间' : `${v} 字/秒`))
    addRange('autoDelay', '自动播放间隔', 0.5, 5, 0.1, (v) => `${Number(v).toFixed(1)} 秒`)
    addRange('fontSize', '字号', 14, 22, 1, (v) => `${v}px`)
    addToggle('skipReadOnly', '只快进已读', '遇到没读过的内容会自动停下')

    const actions = el('div', { class: 'gal-panel-actions' })
    const backTitle = el('button', { class: 'gal-btn', type: 'button', text: '回到标题' })
    backTitle.addEventListener('click', async () => {
      const yes = await confirmDialog(this.stage.dialogLayer, {
        title: '回到标题',
        message: '未保存的进度会丢失。',
        okText: '回到标题',
      })
      if (!yes) return
      this.close()
      this.game.quitToTitle()
    })
    actions.append(backTitle)
    wrap.append(actions)

    const info = el('div', { class: 'gal-about' })
    info.append(
      el('div', { class: 'gal-about-title', text: this.config.title || '未命名作品' }),
      el('div', { class: 'gal-about-line', text: `引擎 galgame-h5 · 存档前缀 ${this.config.savePrefix || 'gal'}` }),
      el('div', { class: 'gal-about-line', text: `宿主：${this.bridge.kind === 'builda' ? '创游 App' : '本地浏览器（降级模式）'}` }),
    )
    wrap.append(info)
    body.append(wrap)
  }

  _persist() {
    const game = this.game
    game.meta.settings = { ...game.settings }
    game.store.saveMeta(game.meta)
    game.stage.root.style.setProperty('--dialogue-font-size', `${game.settings.fontSize}px`)
  }
}

function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
