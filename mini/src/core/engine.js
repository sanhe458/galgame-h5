/**
 * 引擎主循环
 *
 * 一条顺序执行器：pc 指向当前指令，`await exec(cmd)` 里该等点击就等点击、
 * 该等转场就等转场。读档不重建对象，只把 runId 加一让旧循环自己退出，
 * 再把视觉状态一次性摆好、从存档里的 pc 继续跑——这就是 Ren'Py 那种"语句级回放"。
 */

import { GameState } from './state.js'
import { SaveStore, DEFAULT_SETTINGS } from './save.js'
import { compileExpression, truthy } from './expression.js'
import { Stage } from '../render/stage.js'
import { TextBox } from '../render/textbox.js'
import { ChoiceUI } from '../render/choices.js'
import { MenuUI } from '../render/menu.js'
import { TitleScreen } from '../render/title.js'
import { AudioManager } from '../audio/audio.js'
import { AssetResolver } from './assets.js'
import { Gestures } from '../input/gestures.js'
import { cancelAllAnimations, sleep } from './tween.js'

const SEEN_SAVE_DEBOUNCE = 4000

export class Game {
  constructor(options) {
    this.bridge = options.bridge
    this.config = options.config || {}
    this.mount = options.mount
    this.onError = options.onError || ((err) => console.error('[galgame]', err))
    this.onEnd = options.onEnd || null
    this.onChapter = options.onChapter || null

    this.script = null
    this.pc = 0
    this._pcBefore = 0
    this._runId = 0
    this._jumped = false
    this._running = false
    this._ended = false
    this._bgName = ''
    this._lastSay = null
    this._autoTimer = 0
    this._seenTimer = 0
    this.flags = { auto: false, skip: false }
    this.lifecycle = { appVisible: true, pausePanel: false }
  }

  get paused() {
    return !this.lifecycle.appVisible || this.lifecycle.pausePanel
  }

  // ---------------- 启动 ----------------

  async boot() {
    this.settings = { ...(DEFAULT_SETTINGS) }
    this.store = new SaveStore(this.bridge, { prefix: this.config.savePrefix || 'gal' })
    this.assets = new AssetResolver({
      bridge: this.bridge,
      base: this.config.assets?.base ?? 'assets/',
      dirs: this.config.assets?.dirs,
      imageExt: this.config.assets?.imageExt,
    })

    const meta = await this.store.loadMeta()
    this.settings = { ...DEFAULT_SETTINGS, ...(meta.settings || {}) }
    this.meta = meta

    this.stage = new Stage({
      mount: this.mount,
      assets: this.assets,
      bridge: this.bridge,
      config: this.config,
    })
    this.textbox = new TextBox({ stage: this.stage, settings: this.settings })
    this.choices = new ChoiceUI({ stage: this.stage })
    this.audio = new AudioManager({ bridge: this.bridge, assets: this.assets })
    this.state = new GameState({ vars: this.config.initialVars || {} })

    const seenEncoded = await this.store.loadSeen()
    if (seenEncoded) this.state.seen = GameState.decodeSeen(seenEncoded)

    this.menu = new MenuUI({
      bridge: this.bridge,
      stage: this.stage,
      game: this,
      config: this.config,
      settings: this.settings,
    })

    this.title = new TitleScreen({
      stage: this.stage,
      config: this.config,
      assets: this.assets,
      handlers: {
        start: () => this.startFromTitle(),
        continue: () => this.continueFromTitle(),
        settings: () => this.menu.openSettings(),
        about: () => this.menu.openSettings(),
      },
    })
    this.gestures = new Gestures({
      stage: this.stage,
      onAdvance: () => this.advance(),
      onHistory: () => this.menu.openHistory(),
      onMenu: () => this.menu.openSettings(),
      onToggleUI: () => this.stage.toggleUI(),
      onSkipHold: (active) => this.setSkip(active),
      onAutoToggle: () => this.setAuto(!this.flags.auto),
    })

    this.stage.mountToolbar({
      auto: () => this.setAuto(!this.flags.auto),
      skip: () => this.setSkip(!this.flags.skip),
      history: () => this.menu.openHistory(),
      save: () => this.menu.openSaves(),
      menu: () => this.menu.openSettings(),
    })

    this._bindLifecycle()
    this.stage.onResize(() => this._onResize())
    return this
  }

  _bindLifecycle() {
    // appVisibility 和 pausePanel 是两组独立的信号：任一为"暂停"就暂停，全部恢复才恢复
    this.bridge.on('appVisibility', ({ visible }) => {
      this.lifecycle.appVisible = Boolean(visible)
      this._syncPauseState()
    })
    this.bridge.on('pausePanel', ({ visible }) => {
      this.lifecycle.pausePanel = Boolean(visible)
      this._syncPauseState()
    })
    document.addEventListener('visibilitychange', () => {
      // 本地降级时 bridge 已经监听过一次，这里只兜底处理"页面被隐藏"
      if (document.visibilityState === 'hidden' && this.flags.auto) this.setAuto(false)
    })
  }

  _syncPauseState() {
    const paused = this.paused
    this.textbox.paused = paused
    if (paused) {
      this._clearAutoTimer()
      this.audio.pause()
    } else {
      this.audio.resume()
      if (this.flags.auto) this._scheduleAuto()
    }
    this.stage.root.classList.toggle('is-paused', paused)
  }

  _onResize() {
    // 横竖屏切换后立绘位置要按新断点重排一次
    const chars = Array.from(this.stage.characters.entries()).map(([id, entry]) => ({
      id,
      expr: entry.expr,
      pos: entry.pos,
      scale: entry.scale,
    }))
    this.stage.applyCharacters(chars)
  }

  // ---------------- 剧本 ----------------

  async loadScript(ir) {
    if (!ir || !Array.isArray(ir.commands)) throw new Error('剧本数据无效')
    this.script = ir
    this.pc = ir.labels?.['start'] ?? 0
    this._pcBefore = this.pc
    return this
  }

  async start(label = 'start') {
    if (!this.script) throw new Error('还没有加载剧本')
    const target = this.script.labels?.[label]
    if (target == null) throw new Error(`剧本里没有标签 "${label}"`)
    this.pc = target
    this._pcBefore = target
    this._ended = false
    return this.run()
  }

  async run() {
    const runId = ++this._runId
    this._running = true
    const commands = this.script.commands
    while (this.pc >= 0 && this.pc < commands.length) {
      if (runId !== this._runId) return
      const cmd = commands[this.pc]
      this._pcBefore = this.pc
      this._jumped = false
      try {
        await this.exec(cmd, runId)
      } catch (err) {
        if (err && err.__abort) return
        this.onError(err)
        this._running = false
        return
      }
      if (runId !== this._runId) return
      if (this._jumped) continue
      this.pc += 1
    }
    if (runId !== this._runId) return
    this._running = false
    this._ended = true
    this._flushSeen(true)
    this.stage.setDialogueVisible(false)
    if (typeof this.onEnd === 'function') this.onEnd()
  }

  async exec(cmd, runId) {
    switch (cmd.op) {
      case 'say':
        return this._execSay(cmd, runId)

      case 'choice':
        return this._execChoice(cmd, runId)

      case 'bg': {
        this._bgName = cmd.asset
        await this.stage.setBackground(cmd.asset, {
          transition: cmd.transition,
          duration: cmd.duration,
        })
        return
      }

      case 'char':
        await this.stage.showCharacter(cmd.id, {
          expr: cmd.expr,
          pos: cmd.pos || 'center',
          transition: cmd.transition,
          duration: cmd.duration,
          scale: cmd.scale,
        })
        return

      case 'hide':
        await this.stage.hideCharacter(cmd.id, cmd)
        return

      case 'clear':
        this.stage.clearCharacters()
        return

      case 'set':
        this.state.assign(cmd.target, cmd.operator, cmd.expr)
        return

      case 'jump':
        this.pc = cmd.target
        this._jumped = true
        return

      case 'jumpifnot':
        if (!this.state.test(cmd.cond)) {
          this.pc = cmd.target
          this._jumped = true
        }
        return

      case 'call':
        this.state.callStack.push(this.pc + 1)
        this.pc = cmd.target
        this._jumped = true
        return

      case 'return': {
        const back = this.state.callStack.pop()
        this.pc = back == null ? this.script.commands.length : back
        this._jumped = true
        return
      }

      case 'bgm':
        await this.audio.bgm(cmd.asset, { volume: cmd.volume })
        return

      case 'bgmstop':
        await this.audio.stopBgm()
        return

      case 'sfx':
        await this.audio.sfx(cmd.asset, { volume: cmd.volume })
        return

      case 'voice':
        await this.audio.voice(cmd.asset)
        return

      case 'voicestop':
        await this.audio.stopVoice()
        return

      case 'wait': {
        const handle = sleep(Math.max(0, Number(cmd.duration) || 0))
        await handle.promise
        return
      }

      case 'waitclick': {
        this.stage.setDialogueVisible(true)
        this.textbox.textNode.textContent = ''
        this.stage.nextMark.classList.add('is-visible')
        await new Promise((resolve) => {
          this._waitClickResolve = resolve
        })
        this.stage.nextMark.classList.remove('is-visible')
        return
      }

      case 'shake':
        await this.stage.shake(cmd.intensity, cmd.duration)
        return

      case 'flash':
        await this.stage.flash(cmd.color, cmd.duration)
        return

      case 'input': {
        const res = await this.bridge.input({
          placeholder: cmd.placeholder,
          defaultValue: String(this.state.vars[cmd.variable] ?? ''),
          maxLength: cmd.maxLength,
        })
        if (res.ok && res.data.confirmed) {
          this.state.vars[cmd.variable] = res.data.text
        }
        return
      }

      case 'chapter':
        this.state.chapter = cmd.title
        this.stage.setDialogueVisible(false)
        await this.stage.showChapterCard(cmd.title, this.config.title || '')
        this.stage.setDialogueVisible(true)
        if (typeof this.onChapter === 'function') this.onChapter(cmd.title)
        await this.saveAuto()
        return

      case 'toast':
        this.stage.toast(cmd.text)
        return

      case 'track':
        this.bridge.track(cmd.name, cmd.attributes)
        return

      case 'ui':
        this.stage.setUIVisible(cmd.visible)
        return

      case 'autosave':
        await this.saveAuto()
        return

      case 'end':
        this.stage.setDialogueVisible(false)
        this._ended = true
        this.pc = this.script.commands.length
        return

      default:
        // 未知指令不打断剧情，但要在控制台留痕，方便剧本升级后排查
        console.warn('[galgame] 未知指令', cmd)
    }
  }

  async _execSay(cmd, runId) {
    const def = (this.config.characters || {})[cmd.who] || {}
    const name = cmd.who ? def.name || cmd.who : ''
    const text = String(cmd.text ?? '')
    const seenBefore = this.state.isSeen(cmd.who, text)

    this.state.pushHistory({ who: cmd.who, name, text })
    this.state.markSeen(cmd.who, text)
    this._flushSeen(false)
    this._lastSay = { who: cmd.who, name, text }

    this.stage.setDialogueVisible(true)
    this.stage.root.dataset.speaker = cmd.who || ''

    const skipThis = this.flags.skip && (!this.settings.skipReadOnly || seenBefore)
    const promise = this.textbox.show({
      who: cmd.who,
      name,
      color: def.color,
      text,
      vars: this.state.vars,
      instant: skipThis || this.flags.skip,
    })

    if (this.flags.auto || this.flags.skip) this._scheduleAuto(seenBefore)

    await promise
    if (runId !== this._runId) return
    this._clearAutoTimer()
  }

  async _execChoice(cmd, runId) {
    const available = cmd.options
      .map((option, i) => ({ option, index: i }))
      .filter(({ option }) => !option.cond || truthy(compileExpression(option.cond)(this.state.vars)))

    if (!available.length) {
      console.warn('[galgame] 所有选项条件都不满足，跳过选择支', cmd)
      this.pc = cmd.options[0]?.target ?? this.pc + 1
      this._jumped = true
      return
    }

    this.stage.setDialogueVisible(false)
    const picked = await this.choices.show(
      available.map(({ option, index }) => ({ text: option.text, index })),
      { prompt: cmd.prompt },
    )
    if (runId !== this._runId) return

    const chosen = cmd.options[picked]
    this.bridge.track('choice.pick', {
      label: this.state.chapter || 'start',
      option: picked,
    })
    if (chosen?.set) {
      const m = String(chosen.set).match(/^([^\s=]+)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/)
      if (m) this.state.assign(m[1], m[2], m[3])
      else console.warn('[galgame] 选项里的赋值写法不对', chosen.set)
    }
    this.pc = chosen?.target ?? this.pc + 1
    this._jumped = true
    await this.saveAuto()
  }

  // ---------------- 标题画面 ----------------

  async showTitle() {
    this.stage.setDialogueVisible(false)
    this.stage.setUIVisible(false)
    this.stage.setToolbarState({ auto: false, skip: false })
    this.flags.auto = false
    this.flags.skip = false
    await this.title.show({ lastSlot: this.meta?.lastSlot || null })
  }

  hideTitle() {
    this.title.hide()
    this.stage.setUIVisible(true)
    this.stage.setDialogueVisible(true)
  }

  async startFromTitle(label = 'start') {
    this.hideTitle()
    // 新游戏：重置变量与调用栈，已读记录保留（快进体验更好）
    this.state.vars = { ...(this.config.initialVars || {}) }
    this.state.callStack = []
    this.state.history = []
    this.state.chapter = ''
    this.state.playTime = 0
    this.audio.stopBgm()
    this.stage.clearCharacters()
    await this.start(label)
  }

  async continueFromTitle() {
    this.hideTitle()
    const ok = await this.continueFromLast()
    if (!ok) await this.startFromTitle()
  }

  quitToTitle() {
    this._runId += 1
    this._running = false
    this.textbox.clear()
    this.choices.hide()
    cancelAllAnimations()
    this.stage.setBackgroundImmediate('')
    this.stage.clearCharacters()
    this.showTitle()
  }

  // ---------------- 推进 ----------------

  advance() {
    if (this.title?.visible) return
    if (this.choices.active) return
    if (this._waitClickResolve) {
      const r = this._waitClickResolve
      this._waitClickResolve = null
      r()
      return
    }
    if (!this.textbox.visible) {
      // 没有对话框时（比如章节卡），点一下也算推进
      if (this._ended && typeof this.onEnd === 'function') return
    }
    this.textbox.advance()
  }

  setAuto(enabled) {
    this.flags.auto = Boolean(enabled)
    if (this.flags.auto) this.flags.skip = false
    this.stage.setToolbarState(this.flags)
    if (this.flags.auto) this._scheduleAuto()
    else this._clearAutoTimer()
  }

  setSkip(enabled) {
    this.flags.skip = Boolean(enabled)
    if (this.flags.skip) this.flags.auto = false
    this.stage.setToolbarState(this.flags)
    if (this.flags.skip) this._scheduleAuto()
    else this._clearAutoTimer()
  }

  _scheduleAuto(seenBefore = false) {
    this._clearAutoTimer()
    if (this.paused) return
    if (!this.flags.auto && !this.flags.skip) return
    const delay = this.flags.skip ? 40 : Math.max(0.4, Number(this.settings.autoDelay) || 1.6) * 1000
    if (this.flags.skip && this.settings.skipReadOnly && !seenBefore) {
      // 遇到没读过的内容就停下，别把新剧情跳过去
      this.setSkip(false)
      this.stage.toast('遇到未读内容，已停止快进')
      return
    }
    const waitForTyped = () => {
      this.textbox.onTyped = () => {
        this._autoTimer = setTimeout(() => {
          this.textbox.onTyped = null
          this.textbox.advance()
        }, delay)
      }
    }
    waitForTyped()
  }

  _clearAutoTimer() {
    clearTimeout(this._autoTimer)
    this._autoTimer = 0
    this.textbox && (this.textbox.onTyped = null)
  }

  // ---------------- 存档 ----------------

  snapshot(extra = {}) {
    const pc = this._pcBefore
    return {
      pc,
      scriptSource: this.script?.meta?.source || '',
      chapter: this.state.chapter,
      preview: this._lastSay
        ? { who: this._lastSay.who, name: this._lastSay.name, text: this._lastSay.text.slice(0, 60) }
        : { who: null, name: '', text: '' },
      bg: this.stage.bgUrl,
      bgName: this._bgName,
      characters: Array.from(this.stage.characters.entries()).map(([id, entry]) => ({
        id,
        expr: entry.expr,
        pos: entry.pos,
        scale: entry.scale,
      })),
      bgm: this.audio.bgmPath,
      bgmVolume: this.audio.bgmVolume,
      // 这些是 restore() 要写回 GameState 的东西，少一个就会读档丢进度
      vars: { ...this.state.vars },
      callStack: this.state.callStack.slice(),
      playTime: Math.round(this.state.playTime),
      ...extra,
    }
  }

  async saveToSlot(slot) {
    if (!this.script) return { ok: false, error: { code: 'NO_SCRIPT', message: '剧本还没加载' } }
    if (this.choices.active) return { ok: false, error: { code: 'BUSY', message: '请先选完选项' } }
    const res = await this.store.saveSlot(slot, {
      chapter: this.state.chapter,
      preview: this._lastSay
        ? { who: this._lastSay.who, name: this._lastSay.name, text: this._lastSay.text.slice(0, 60) }
        : { who: null, name: '', text: '' },
      snapshot: this.snapshot(),
    })
    if (res.ok) {
      this.meta.lastSlot = slot
      this.meta.lastPlayedAt = Date.now()
      await this.store.saveMeta(this.meta)
      await this._flushSeen(true)
      this.stage.toast('已保存')
    } else {
      this.stage.toast('保存失败：' + (res.error?.message || '存储不可用'))
    }
    return res
  }

  async saveAuto() {
    if (!this.script) return
    return this.store.saveSlot('auto', {
      chapter: this.state.chapter,
      preview: this._lastSay
        ? { who: this._lastSay.who, name: this._lastSay.name, text: this._lastSay.text.slice(0, 60) }
        : { who: null, name: '', text: '' },
      snapshot: this.snapshot(),
    })
  }

  async loadFromSlot(slot) {
    const record = await this.store.readSlot(slot)
    if (!record) return { ok: false, error: { code: 'EMPTY', message: '这个位置还没有存档' } }
    await this.restore(record)
    return { ok: true, data: record }
  }

  async restore(record) {
    const snap = record.snapshot || {}
    this._runId += 1
    this._running = false
    this._ended = false
    cancelAllAnimations()
    this._clearAutoTimer()
    this.textbox.clear()
    this.choices.hide()
    this._waitClickResolve = null

    this.state.loadJSON(snap)
    this.state.chapter = snap.chapter || ''
    this.pc = Number(snap.pc) || 0
    this._pcBefore = this.pc
    this._bgName = snap.bgName || ''
    this._lastSay = snap.preview || null

    if (snap.bg) this.stage.setBackgroundImmediate(snap.bg)
    this.stage.applyCharacters(snap.characters || [])
    this.stage.setDialogueVisible(true)
    this.stage.setUIVisible(true)

    if (snap.bgm) {
      this.audio.bgmPath = snap.bgm
      this.audio.bgmVolume = snap.bgmVolume ?? 1
      await this.bridge.bgm(snap.bgm, { volume: this.audio.bgmVolume, loop: true })
    } else {
      this.audio.stopBgm()
    }

    this.meta.lastSlot = record.slot
    this.meta.lastPlayedAt = Date.now()
    await this.store.saveMeta(this.meta)

    // 从"当前这句"重新开始，玩家看到的就是存档那一刻的画面。
    // 同样不 await：读档面板要立刻关掉，不能等剧情走完。
    this.run().catch((err) => this.onError(err))
    return { ok: true, data: record }
  }

  /** 从存档里恢复"上次玩到哪" */
  async continueFromLast() {
    const slot = this.meta?.lastSlot
    if (!slot) return false
    const record = await this.store.readSlot(slot)
    if (!record) return false
    await this.restore(record)
    return true
  }

  // ---------------- 已读记录 ----------------

  _flushSeen(force) {
    if (!this.state) return
    clearTimeout(this._seenTimer)
    const save = async () => {
      const encoded = this.state.encodeSeen()
      await this.store.saveSeen(encoded)
    }
    if (force) {
      save()
      return
    }
    this._seenTimer = setTimeout(save, SEEN_SAVE_DEBOUNCE)
  }

  // ---------------- 计时 ----------------

  _tickPlayTime() {
    this.state.playTime += 1
  }

  startPlayTimer() {
    setInterval(() => this._tickPlayTime(), 1000)
  }
}
