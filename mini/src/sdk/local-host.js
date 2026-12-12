/**
 * 无宿主时的本地降级实现
 *
 * 目标只有两个：让 `npm run dev` 打开的浏览器里 demo 能完整跑起来，
 * 以及让存档、音频、震动这些调用点在没有创游 App 时保持同样的形状，不写两套分支。
 *
 * 它不是存档的正式实现——真机上所有数据都走 Builda.privateKV。
 */

const KV_PREFIX = 'galgame.kv.'
const MUSIC_VOLUME = 1

const ok = (data = {}) => ({ ok: true, data })
const fail = (code, message) => ({ ok: false, error: { code, message } })

function safeStorage() {
  try {
    const probe = '__galgame_probe__'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return localStorage
  } catch {
    const mem = new Map()
    return {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
      key: (i) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size
      },
    }
  }
}

export class LocalHost {
  constructor() {
    this.kind = 'local'
    this.storage = safeStorage()
    this._bgm = null
    this._bgmPath = ''
    this._voice = null
    this._sfxPool = []
    this._wakeLock = null
    this._inputBusy = false
    this._listeners = new Map()
    this._bindVisibility()
  }

  get available() {
    return false
  }

  _bindVisibility() {
    if (typeof document === 'undefined') return
    document.addEventListener('visibilitychange', () => {
      const visible = document.visibilityState === 'visible'
      for (const fn of this._listeners.get('appVisibility') || []) {
        try {
          fn({ visible, source: 'browser' })
        } catch {
          /* 监听器自己抛错不影响其它订阅 */
        }
      }
    })
  }

  async ready() {
    return ok({ available: false })
  }

  async quit() {
    return ok({})
  }

  safeArea() {
    // 浏览器里用 CSS env(safe-area-inset-*) 近似不了，交给 CSS 处理；这里返回 0
    return { top: 0, right: 0, bottom: 0, left: 0 }
  }

  capsule() {
    return { top: 0, right: 0, width: 0, height: 0 }
  }

  language() {
    const raw = (typeof navigator !== 'undefined' && navigator.language) || 'zh'
    const low = raw.toLowerCase()
    if (low.startsWith('zh')) return 'zh'
    if (low.startsWith('es')) return 'es-419'
    return low.split('-')[0]
  }

  appVersion() {
    return 'local'
  }

  appVersionAtLeast() {
    return false
  }

  // ---------------- KV ----------------

  async kvGet(key) {
    const raw = this.storage.getItem(KV_PREFIX + key)
    return ok({ value: raw == null ? null : raw })
  }

  async kvGetMany(keys) {
    const entries = {}
    for (const key of keys) {
      const raw = this.storage.getItem(KV_PREFIX + key)
      entries[key] = raw == null ? null : raw
    }
    return ok({ entries })
  }

  async kvSet(key, text) {
    this.storage.setItem(KV_PREFIX + key, String(text))
    return ok({ key })
  }

  async kvSetMany(entries) {
    for (const [key, text] of Object.entries(entries)) this.storage.setItem(KV_PREFIX + key, String(text))
    return ok({ keys: Object.keys(entries) })
  }

  async kvRemove(key) {
    this.storage.removeItem(KV_PREFIX + key)
    return ok({ key })
  }

  // ---------------- 音频 ----------------

  _audio(path) {
    if (typeof Audio === 'undefined') return null
    try {
      const a = new Audio(path)
      a.preload = 'auto'
      return a
    } catch {
      return null
    }
  }

  async bgm(path, opts = {}) {
    if (typeof Audio === 'undefined') return ok({ available: false })
    if (this._bgm && this._bgmPath === path && !this._bgm.paused) return ok({ available: true })
    try {
      if (this._bgm) {
        this._bgm.pause()
        this._bgm = null
      }
      const url = this.assetUrl(path)
      const el = this._audio(url)
      if (!el) return ok({ available: false })
      el.loop = opts.loop !== false
      el.volume = Math.min(1, Math.max(0, Number(opts.volume ?? 1) * MUSIC_VOLUME))
      this._bgmBaseVolume = el.volume
      if (this._muted) el.volume = 0
      this._bgm = el
      this._bgmPath = path
      await el.play().catch(() => {})
      return ok({ available: true })
    } catch (err) {
      return fail('AUDIO_FAILED', String(err && err.message))
    }
  }

  async stopBgm() {
    if (this._bgm) {
      this._bgm.pause()
      this._bgm = null
      this._bgmPath = ''
    }
    return ok({ available: true })
  }

  async sfx(path, opts = {}) {
    if (typeof Audio === 'undefined') return ok({ available: false })
    try {
      const url = this.assetUrl(path)
      const el = this._audio(url)
      if (!el) return ok({ available: false })
      el.volume = Math.min(1, Math.max(0, Number(opts.volume ?? 1)))
      if (opts.sessionId) {
        // 同一 session 复用：语音这种"同时只该有一个"的通道
        if (this._voice) {
          this._voice.pause()
          this._voice = null
        }
        this._voice = el
      } else {
        this._sfxPool.push(el)
        if (this._sfxPool.length > 8) this._sfxPool.shift()
      }
      el.addEventListener('ended', () => {
        this._sfxPool = this._sfxPool.filter((x) => x !== el)
      })
      el.play().catch(() => {})
      return ok({ available: true })
    } catch (err) {
      return fail('AUDIO_FAILED', String(err && err.message))
    }
  }

  async setMuted(muted) {
    this._muted = Boolean(muted)
    if (this._bgm) this._bgm.volume = this._muted ? 0 : Math.min(1, this._bgmBaseVolume ?? 1)
    return ok({ available: true })
  }

  async vibrate(level = 1) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([12, 30, 18][Math.max(0, Math.min(2, level - 1))] || 12)
      }
      return ok({ available: true })
    } catch {
      return ok({ available: false })
    }
  }

  assetUrl(path) {
    if (typeof document === 'undefined') return String(path)
    try {
      return new URL(String(path), document.baseURI).href
    } catch {
      return String(path)
    }
  }

  track(name, attributes) {
    if (typeof console !== 'undefined') console.debug('[local:track]', name, attributes || {})
    return ok({ accepted: true, delivery: 'local_mock' })
  }

  log(name, message, attributes, level = 'info') {
    if (typeof console !== 'undefined') console.debug(`[local:log:${level}]`, name, message, attributes || {})
    return ok({ accepted: true, delivery: 'local_mock' })
  }

  async keepScreenOn(enabled) {
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return ok({ enabled: false })
    try {
      if (enabled) {
        if (!this._wakeLock) this._wakeLock = await navigator.wakeLock.request('screen')
        return ok({ enabled: true })
      }
      if (this._wakeLock) {
        await this._wakeLock.release()
        this._wakeLock = null
      }
      return ok({ enabled: false })
    } catch {
      return ok({ enabled: false })
    }
  }

  on(event, handler) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set())
    this._listeners.get(event).add(handler)
    return () => this._listeners.get(event)?.delete(handler)
  }

  /** 本地用自绘输入框，行为和平台原生面板一致（确认/取消 + 长度截断） */
  async input(opts = {}) {
    if (this._inputBusy) return fail('BUSY', '已经有一个输入框打开了')
    if (typeof document === 'undefined') return fail('INPUT_FAILED', '当前环境没有 DOM')
    this._inputBusy = true
    try {
      const text = await openLocalInputPanel(opts)
      if (text == null) return ok({ confirmed: false, text: '' })
      const max = Math.min(Math.max(Number(opts.maxLength) || 12, 1), 32)
      return ok({ confirmed: true, text: Array.from(text).slice(0, max).join('') })
    } finally {
      this._inputBusy = false
    }
  }

  async whoami() {
    return ok({ roleId: 'local-player', userName: '本地玩家', avatar: '' })
  }
}

/** 极简本地输入面板，避免 window.prompt 在移动端被静默拦截 */
function openLocalInputPanel(opts) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div')
    wrap.className = 'gal-local-input'
    wrap.setAttribute('style', [
      'position:fixed', 'inset:0', 'z-index:2147483000',
      'display:flex', 'align-items:center', 'justify-content:center',
      'background:rgba(0,0,0,.55)', 'backdrop-filter:blur(6px)',
      'font:inherit', 'color:#fff',
    ].join(';'))

    const box = document.createElement('div')
    box.setAttribute('style', [
      'width:min(78vw,380px)', 'padding:18px', 'border-radius:16px',
      'background:#1b1c22', 'box-shadow:0 18px 48px rgba(0,0,0,.5)',
      'display:flex', 'flex-direction:column', 'gap:12px',
    ].join(';'))

    const input = document.createElement('input')
    input.type = 'text'
    input.value = opts.defaultValue || ''
    input.placeholder = opts.placeholder || ''
    input.maxLength = Math.min(Math.max(Number(opts.maxLength) || 12, 1), 32)
    input.setAttribute('style', [
      'width:100%', 'box-sizing:border-box', 'padding:12px 14px', 'border-radius:10px',
      'border:1px solid rgba(255,255,255,.18)', 'background:rgba(255,255,255,.06)',
      'color:#fff', 'font-size:16px', 'outline:none',
    ].join(';'))

    const row = document.createElement('div')
    row.setAttribute('style', 'display:flex;gap:10px;justify-content:flex-end')

    const mkBtn = (label, primary) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.setAttribute('style', [
        'padding:9px 18px', 'border-radius:10px', 'border:0', 'font-size:15px',
        'cursor:pointer',
        primary ? 'background:#e8637c;color:#fff' : 'background:rgba(255,255,255,.12);color:#e8e8ef',
      ].join(';'))
      return b
    }

    const cancel = mkBtn('取消', false)
    const confirm = mkBtn('确定', true)
    row.append(cancel, confirm)
    box.append(input, row)
    wrap.append(box)
    document.body.append(wrap)
    setTimeout(() => input.focus(), 30)

    const close = (value) => {
      wrap.remove()
      resolve(value)
    }
    cancel.addEventListener('click', () => close(null))
    confirm.addEventListener('click', () => close(input.value))
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') close(input.value)
      if (e.key === 'Escape') close(null)
    })
  })
}
