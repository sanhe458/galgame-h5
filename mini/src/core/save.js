/**
 * 存档层
 *
 * 所有落盘走动 `privateKV`（真机）或 localStorage（本地降级），key 只用
 * `[A-Za-z0-9_-]`，符合创游新代码的推荐子集。
 *
 * 单值上限 32KB，所以这里做了自动分片：先写一个 `{__chunked:n}` 头，再把正文切成
 * 多块存到 `<key>_p0..<key>_pn`。读的时候看到头就一次 getMany 拼回来。
 * 一般存档只有几 KB，只有"已读记录"这种会长大的数据才会真用到分片。
 */

export const SLOT_IDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'auto', 'quick']

export const SLOT_LABELS = {
  auto: '自动存档',
  quick: '快速存档',
}

const CHUNK_BYTES = 30000
const MAX_CHUNKS = 8

export const DEFAULT_SETTINGS = {
  textSpeed: 45, // 每秒字数，0 表示瞬间显示
  autoDelay: 1.6, // 自动播放时每句停留秒数
  autoEnabled: false,
  skipReadOnly: true,
  showHistory: true,
  fontSize: 16,
  uiHidden: false,
  brightness: 1,
}

export class SaveStore {
  constructor(bridge, options = {}) {
    this.bridge = bridge
    this.prefix = options.prefix || 'gal'
    this.lastError = null
  }

  slotKey(slot) {
    return `${this.prefix}_slot_${slot}`
  }

  get metaKey() {
    return `${this.prefix}_meta`
  }

  get seenKey() {
    return `${this.prefix}_seen`
  }

  // ---------------- 底层读写 ----------------

  async _writeRaw(key, text) {
    const bytes = utf8Length(text)
    if (bytes <= CHUNK_BYTES) {
      const res = await this.bridge.kvSet(key, text)
      if (!res.ok) {
        this.lastError = res.error
        return res
      }
      return res
    }
    const parts = splitText(text, CHUNK_BYTES)
    if (parts.length > MAX_CHUNKS) {
      const error = { code: 'TOO_LARGE', message: `数据 ${bytes} 字节，超过 ${MAX_CHUNKS} 片上限` }
      this.lastError = error
      return { ok: false, error }
    }
    const batch = { [key]: JSON.stringify({ __chunked: parts.length, bytes }) }
    parts.forEach((part, i) => {
      batch[`${key}_p${i}`] = part
    })
    const res = await this.bridge.kvSetMany(batch)
    if (!res.ok) this.lastError = res.error
    return res
  }

  async _readRaw(key) {
    const res = await this.bridge.kvGet(key)
    if (!res.ok) {
      this.lastError = res.error
      return null
    }
    const text = res.data.value
    if (text == null) return null
    let header = null
    try {
      header = JSON.parse(text)
    } catch {
      return text
    }
    if (!header || typeof header !== 'object' || !header.__chunked) return text
    const keys = Array.from({ length: header.__chunked }, (_, i) => `${key}_p${i}`)
    const many = await this.bridge.kvGetMany(keys)
    if (!many.ok) {
      this.lastError = many.error
      return null
    }
    let out = ''
    for (const k of keys) {
      const v = many.data.entries[k]
      if (v == null) return null
      out += v
    }
    return out
  }

  async _readJSON(key) {
    const text = await this._readRaw(key)
    if (text == null) return null
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  async _removeRaw(key) {
    // 注意：这里必须直接读主键，不能走 _readRaw——后者遇到分片头会把正文拼回来，
    // 拼回来的 JSON 里当然没有 __chunked，分片就删不干净了。
    const res = await this.bridge.kvGet(key)
    const head = res.ok ? res.data.value : null
    let chunked = 0
    try {
      const parsed = JSON.parse(head)
      if (parsed && parsed.__chunked) chunked = parsed.__chunked
    } catch {
      chunked = 0
    }
    const keys = [key, ...Array.from({ length: chunked }, (_, i) => `${key}_p${i}`)]
    if (keys.length === 1) return this.bridge.kvRemove(key)
    // 没有批量删除能力时逐个删（removeMany 只有 Godot 侧包装不同，JS 侧统一走 remove）
    for (const k of keys) await this.bridge.kvRemove(k)
    return { ok: true, data: {} }
  }

  // ---------------- 全局 meta ----------------

  async loadMeta() {
    const meta = (await this._readJSON(this.metaKey)) || {}
    return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS, ...(meta.settings || {}) },
      lastSlot: meta.lastSlot || null,
      lastPlayedAt: meta.lastPlayedAt || null,
      completed: Boolean(meta.completed),
      title: meta.title || '',
      ...meta,
      settings: { ...DEFAULT_SETTINGS, ...(meta.settings || {}) },
    }
  }

  async saveMeta(meta) {
    return this._writeRaw(this.metaKey, JSON.stringify(meta))
  }

  // ---------------- 已读 ----------------

  async loadSeen(encodeFromState) {
    const text = await this._readRaw(this.seenKey)
    return text == null ? null : text
  }

  async saveSeen(encoded) {
    return this._writeRaw(this.seenKey, encoded)
  }

  // ---------------- 槽位 ----------------

  async saveSlot(slot, payload) {
    const record = {
      version: 1,
      slot,
      savedAt: Date.now(),
      ...payload,
    }
    const res = await this._writeRaw(this.slotKey(slot), JSON.stringify(record))
    return res.ok ? { ok: true, data: record } : res
  }

  async readSlot(slot) {
    const data = await this._readJSON(this.slotKey(slot))
    if (!data || data.version == null) return null
    return data
  }

  async deleteSlot(slot) {
    const res = await this._removeRaw(this.slotKey(slot))
    return res.ok ? { ok: true } : res
  }

  /** 一次读回所有槽位的摘要（≤ 11 个 key，远低于 32 个一批的上限） */
  async listSlots() {
    const keys = SLOT_IDS.map((s) => this.slotKey(s))
    const res = await this.bridge.kvGetMany(keys)
    const out = {}
    if (!res.ok) {
      this.lastError = res.error
      return out
    }
    for (let i = 0; i < SLOT_IDS.length; i += 1) {
      const raw = res.data.entries[keys[i]]
      if (raw == null) continue
      try {
        const data = JSON.parse(raw)
        if (!data || data.version == null) continue
        out[SLOT_IDS[i]] = {
          slot: SLOT_IDS[i],
          savedAt: data.savedAt || 0,
          chapter: data.chapter || '',
          preview: data.preview || null,
          playTime: data.snapshot?.playTime || 0,
          hasThumb: Boolean(data.thumb),
        }
      } catch {
        /* 坏档不展示，也不删——留给玩家自己判断 */
      }
    }
    return out
  }
}

function utf8Length(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length
  return unescape(encodeURIComponent(text)).length
}

/** 按 UTF-8 字节数切分，切点保证不落在多字节字符中间 */
function splitText(text, maxBytes) {
  const parts = []
  let current = ''
  let bytes = 0
  for (const ch of text) {
    const size = utf8Length(ch)
    if (bytes + size > maxBytes && current) {
      parts.push(current)
      current = ch
      bytes = size
    } else {
      current += ch
      bytes += size
    }
  }
  if (current) parts.push(current)
  return parts
}
