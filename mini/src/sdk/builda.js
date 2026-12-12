/**
 * 创游（Builda）SDK 适配层
 *
 * 整个框架里只有这一个文件允许接触 `window.Builda`。游戏业务代码、渲染层、存档层
 * 全部只调 `bridge.*`，这样：
 *   - 在创游 App 里跑真实 SDK（宿主注入 builda-sdk.js）；
 *   - 在普通浏览器里跑本地降级实现（localStorage + HTMLAudio），方便调试和 demo；
 *   - 以后要换平台（微信小游戏、Steam H5）只换这一个文件。
 *
 * 硬性约束（来自创游 SDK 0.38.1 文档）：
 *   1. `runtime.ready()` 必须是游戏启动的第一件事，30 秒内没调用宿主会直接关掉游戏；
 *   2. 存档只能走 `privateKV`，key 只允许 `[A-Za-z0-9_:-]{1,64}`（新代码建议只用字母数字下划线短横线）；
 *   3. 单值 ≤ 32KB、单批 ≤ 32 个 key、每玩家每游戏 ≤ 100 个 key；
 *   4. 不自己建音乐/音效开关，平台的暂停/设置页统一管理；
 *   5. 不直接调 `window.__cysjHost`。
 */

const SDK_POLL_INTERVAL = 60
const SDK_MAX_WAIT = 4000

/** 统一的 Result 包装，失败也只往下传，不抛异常打断剧情 */
const fail = (code, message) => ({ ok: false, error: { code, message } })
const ok = (data = {}) => ({ ok: true, data })

export class BuildaHost {
  constructor(sdk) {
    this.sdk = sdk
    this.kind = 'builda'
    this._unsubs = []
  }

  get available() {
    return true
  }

  async ready() {
    try {
      return await this.sdk.runtime.ready()
    } catch (err) {
      return fail('READY_FAILED', String(err && err.message))
    }
  }

  async quit() {
    try {
      return await this.sdk.runtime.quit()
    } catch (err) {
      return fail('QUIT_FAILED', String(err && err.message))
    }
  }

  safeArea() {
    try {
      const r = this.sdk.runtime.safeArea()
      return normRect(r)
    } catch {
      return { top: 0, right: 0, bottom: 0, left: 0 }
    }
  }

  capsule() {
    try {
      const r = this.sdk.runtime.capsuleMenuRect()
      return {
        top: Number(r?.top) || 0,
        right: Number(r?.right) || 0,
        width: Number(r?.width) || 0,
        height: Number(r?.height) || 0,
      }
    } catch {
      return { top: 0, right: 0, width: 0, height: 0 }
    }
  }

  language() {
    try {
      return String(this.sdk.runtime.language() || 'zh')
    } catch {
      return 'zh'
    }
  }

  appVersion() {
    try {
      return String(this.sdk.runtime.appVersion() || '')
    } catch {
      return ''
    }
  }

  appVersionAtLeast(target) {
    try {
      return Boolean(this.sdk.runtime.appVersionAtLeast(target))
    } catch {
      return false
    }
  }

  // ---------------- 存档（privateKV） ----------------

  async kvGet(key) {
    try {
      const res = await this.sdk.privateKV.get(key)
      if (!res || res.ok === false) return fail(res?.error?.code || 'KV_GET_FAILED', res?.error?.message || '')
      return ok({ value: decodeValue(res.data) })
    } catch (err) {
      return fail('KV_GET_FAILED', String(err && err.message))
    }
  }

  async kvGetMany(keys) {
    try {
      const res = await this.sdk.privateKV.getMany(keys)
      if (!res || res.ok === false) {
        return fail(res?.error?.code || 'KV_GET_FAILED', res?.error?.message || '')
      }
      const entries = res.data?.entries || {}
      const out = {}
      for (const key of keys) out[key] = decodeValue(entries[key])
      return ok({ entries: out })
    } catch (err) {
      return fail('KV_GET_FAILED', String(err && err.message))
    }
  }

  async kvSet(key, text) {
    try {
      const res = await this.sdk.privateKV.set(key, encodeValue(text))
      if (!res || res.ok === false) return fail(res?.error?.code || 'KV_SET_FAILED', res?.error?.message || '')
      return ok(res.data || {})
    } catch (err) {
      return fail('KV_SET_FAILED', String(err && err.message))
    }
  }

  async kvSetMany(entries) {
    try {
      const payload = {}
      for (const [key, text] of Object.entries(entries)) payload[key] = encodeValue(text)
      const res = await this.sdk.privateKV.setMany(payload)
      if (!res || res.ok === false) return fail(res?.error?.code || 'KV_SET_FAILED', res?.error?.message || '')
      return ok(res.data || {})
    } catch (err) {
      return fail('KV_SET_FAILED', String(err && err.message))
    }
  }

  async kvRemove(key) {
    try {
      const res = await this.sdk.privateKV.remove(key)
      if (!res || res.ok === false) return fail(res?.error?.code || 'KV_REMOVE_FAILED', res?.error?.message || '')
      return ok(res.data || {})
    } catch (err) {
      return fail('KV_REMOVE_FAILED', String(err && err.message))
    }
  }

  // ---------------- 音频 ----------------

  async bgm(path, opts = {}) {
    try {
      const res = await this.sdk.audio.playBGM(path, {
        loop: opts.loop !== false,
        volume: clamp01(opts.volume ?? 1),
      })
      return res && res.ok !== false ? ok(res.data || {}) : fail(res?.error?.code || 'AUDIO_FAILED', res?.error?.message || '')
    } catch (err) {
      return fail('AUDIO_FAILED', String(err && err.message))
    }
  }

  async stopBgm() {
    try {
      const res = await this.sdk.audio.stopBGM()
      return res && res.ok !== false ? ok(res.data || {}) : fail('AUDIO_FAILED', '')
    } catch (err) {
      return fail('AUDIO_FAILED', String(err && err.message))
    }
  }

  async sfx(path, opts = {}) {
    try {
      const res = await this.sdk.audio.playSFX(path, {
        volume: clamp01(opts.volume ?? 1),
        sessionId: opts.sessionId,
      })
      return res && res.ok !== false ? ok(res.data || {}) : fail(res?.error?.code || 'AUDIO_FAILED', res?.error?.message || '')
    } catch (err) {
      return fail('AUDIO_FAILED', String(err && err.message))
    }
  }

  /** 演出用的临时静音（不是玩家开关：平台的设置页管音量，这里只负责压一下背景乐） */
  async setMuted(muted, group = 'bgm') {
    try {
      const res = await this.sdk.audio.setMuted(Boolean(muted), group)
      return res && res.ok !== false ? ok(res.data || {}) : fail('MUTED_FAILED', '')
    } catch (err) {
      return fail('MUTED_FAILED', String(err && err.message))
    }
  }

  async vibrate(level = 1) {
    try {
      const res = await this.sdk.audio.vibrate(level)
      return res && res.ok !== false ? ok(res.data || {}) : fail('VIBRATE_FAILED', '')
    } catch (err) {
      return fail('VIBRATE_FAILED', String(err && err.message))
    }
  }

  // ---------------- 资源 ----------------

  assetUrl(path) {
    try {
      return String(this.sdk.assets.url(path))
    } catch {
      return ''
    }
  }

  // ---------------- 埋点 ----------------

  track(name, attributes) {
    try {
      const p = this.sdk.trackEvent(name, attributes || {})
      // 埋点不能阻断剧情，也不看结果
      if (p && typeof p.catch === 'function') p.catch(() => {})
      return ok({})
    } catch {
      return fail('TRACK_FAILED', '')
    }
  }

  log(name, message, attributes, level = 'info') {
    try {
      const p = this.sdk.logEvent(name, message, attributes || {}, level)
      if (p && typeof p.catch === 'function') p.catch(() => {})
      return ok({})
    } catch {
      return fail('LOG_FAILED', '')
    }
  }

  // ---------------- 生命周期 ----------------

  async keepScreenOn(enabled) {
    try {
      const res = await this.sdk.runtime.setKeepScreenOn(Boolean(enabled))
      if (!res || res.ok === false) {
        return fail(res?.error?.code || 'KEEP_SCREEN_ON_FAILED', res?.error?.message || '')
      }
      return ok({ enabled: Boolean(res.data?.enabled) })
    } catch (err) {
      return fail('KEEP_SCREEN_ON_FAILED', String(err && err.message))
    }
  }

  on(event, handler) {
    try {
      const off = this.sdk.events.on(event, handler)
      if (typeof off === 'function') this._unsubs.push(off)
      return off
    } catch {
      return () => {}
    }
  }

  // ---------------- 平台原生输入框 ----------------

  async input(opts = {}) {
    try {
      const res = await this.sdk.input.showInputPanel({
        placeholder: opts.placeholder || '',
        defaultValue: opts.defaultValue || '',
        maxLength: Math.min(Math.max(Number(opts.maxLength) || 12, 1), 32),
      })
      if (!res || res.ok === false) {
        return fail(res?.error?.code || 'INPUT_FAILED', res?.error?.message || '')
      }
      return ok({ confirmed: Boolean(res.data?.confirmed), text: String(res.data?.text ?? '') })
    } catch (err) {
      return fail('INPUT_FAILED', String(err && err.message))
    }
  }

  async whoami() {
    try {
      const res = await this.sdk.whoami()
      if (!res || res.ok === false) return fail(res?.error?.code || 'WHOAMI_FAILED', '')
      return ok(res.data || {})
    } catch (err) {
      return fail('WHOAMI_FAILED', String(err && err.message))
    }
  }
}

function normRect(r) {
  return {
    top: Number(r?.top) || 0,
    right: Number(r?.right) || 0,
    bottom: Number(r?.bottom) || 0,
    left: Number(r?.left) || 0,
  }
}

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0))

/** 文本 ↔ privateKV 字节流。用 UTF-8 编码，保证中文存档在真机不被截断。 */
function encodeValue(text) {
  const str = String(text ?? '')
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str)
  const arr = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i += 1) arr[i] = str.charCodeAt(i) & 0xff
  return arr
}

function decodeValue(raw) {
  if (raw == null) return null
  if (typeof raw === 'string') return raw
  if (raw instanceof Uint8Array) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(raw)
    let s = ''
    for (let i = 0; i < raw.length; i += 1) s += String.fromCharCode(raw[i])
    return s
  }
  if (raw instanceof ArrayBuffer) return decodeValue(new Uint8Array(raw))
  if (Array.isArray(raw)) return decodeValue(new Uint8Array(raw))
  if (raw && typeof raw === 'object' && raw.data != null) return decodeValue(raw.data)
  return String(raw)
}

/**
 * 等待宿主注入 SDK。宿主有时把 sdk 脚本注入得比页面脚本晚，
 * 所以这里短轮询一次，超时就当没有宿主（走降级）。
 */
async function waitForSdk() {
  if (typeof window === 'undefined') return null
  const deadline = Date.now() + SDK_MAX_WAIT
  while (Date.now() < deadline) {
    if (window.Builda) return window.Builda
    await new Promise((r) => setTimeout(r, SDK_POLL_INTERVAL))
  }
  return window.Builda || null
}

/**
 * 创建桥接对象。
 * @param {{forceLocal?: boolean, onMode?: (mode: string) => void}} options
 * @returns {Promise<BuildaHost|LocalHost>}
 */
export async function createBridge(options = {}) {
  if (options.forceLocal) {
    const { LocalHost } = await import('./local-host.js')
    return new LocalHost()
  }
  const sdk = await waitForSdk()
  if (sdk) return new BuildaHost(sdk)
  const { LocalHost } = await import('./local-host.js')
  return new LocalHost()
}

export { BuildaHost as BuildaBridge }
