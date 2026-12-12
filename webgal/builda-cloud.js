/**
 * 创游 Builda 云存档桥（WebGAL 版）
 *
 * WebGAL 4.x 用 localforage 存存档，localforage 在浏览器里优先落到 IndexedDB
 * （库名 localforage、表 keyvaluepairs）。创游规定游戏自己的存档必须走 privateKV，
 * 所以这里做一层"搬运"：
 *
 *   restore()  启动时把 privateKV 里的快照写回 IndexedDB（WebGAL 读档前完成）
 *   push()     把 IndexedDB 整个导出成 JSON，分片写回 privateKV
 *   自动推送   防抖 + 定时 + 页面隐藏时各触发一次
 *
 * 为什么是"整库搬运"而不是逐键同步：WebGAL 的存档结构由引擎自己决定，
 * 我们不去理解它，只保证字节级一致地往返，这样升级 WebGAL 也不会失配。
 *
 * privateKV 限制（创游 0.38.1）：单值 ≤ 32KB、单批 ≤ 32 key、每玩家每游戏 ≤ 100 key。
 * 这里每片 30KB、最多 58 片（约 1.7MB），超出就放弃这次写入并告警——
 * 宁可让云端是上一次的旧存档，也不要写一半把存档写坏。
 */

(function () {
  'use strict'

  const DB_NAME = 'localforage'
  const STORE = 'keyvaluepairs'
  const KEY_HEAD = 'gal_wg_meta'
  const KEY_PREFIX = 'gal_wg_'
  const CHUNK_BYTES = 30000
  const MAX_CHUNKS = 58
  const PUSH_DEBOUNCE = 1500
  const PUSH_INTERVAL = 10000

  let sdk = null
  let lastPushed = ''
  let pushTimer = 0
  let intervalTimer = 0
  let busy = false

  const log = (...args) => console.log('[builda-cloud]', ...args)
  const warn = (...args) => console.warn('[builda-cloud]', ...args)

  function getSdk() {
    if (sdk) return sdk
    sdk = window.Builda && window.Builda.privateKV ? window.Builda : null
    return sdk
  }

  function b64(bytes) {
    let bin = ''
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
  }

  function utf8(text) {
    return new TextEncoder().encode(text)
  }

  async function kvGet(key) {
    const api = getSdk()
    if (!api) return null
    try {
      const res = await api.privateKV.get(key)
      if (!res || res.ok === false) return null
      const value = res.data
      if (value == null) return null
      if (typeof value === 'string') return value
      if (value instanceof Uint8Array) return new TextDecoder().decode(value)
      if (value instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(value))
      return String(value)
    } catch (err) {
      warn('读 privateKV 失败', key, err && err.message)
      return null
    }
  }

  async function kvSetMany(entries) {
    const api = getSdk()
    if (!api) return false
    try {
      const payload = {}
      for (const [k, v] of Object.entries(entries)) payload[k] = utf8(v)
      const res = await api.privateKV.setMany(payload)
      return Boolean(res && res.ok !== false)
    } catch (err) {
      warn('写 privateKV 失败', err && err.message)
      return false
    }
  }

  async function kvRemoveMany(keys) {
    const api = getSdk()
    if (!api) return
    try {
      await api.privateKV.removeMany(keys)
    } catch (err) {
      warn('清理 privateKV 失败', err && err.message)
    }
  }

  // ---------------- IndexedDB ----------------

  async function dbExists() {
    try {
      if (!indexedDB.databases) return true // 老实现没有 databases()，交给 open 兜底
      const list = await indexedDB.databases()
      return list.some((db) => db.name === DB_NAME)
    } catch {
      return true
    }
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME)
      req.onupgradeneeded = (e) => {
        const db = e.target.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
      req.onblocked = () => warn('IndexedDB 被其它标签页占用')
    })
  }

  function readAll(db) {
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(STORE)) return resolve({})
      const out = {}
      const tx = db.transaction(STORE, 'readonly')
      const store = tx.objectStore(STORE)
      const req = store.openCursor()
      req.onsuccess = (e) => {
        const cursor = e.target.result
        if (!cursor) return
        out[cursor.key] = cursor.value
        cursor.continue()
      }
      req.onerror = () => reject(req.error)
      tx.oncomplete = () => resolve(out)
      tx.onerror = () => reject(tx.error)
    })
  }

  function writeAll(db, data) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      for (const [key, value] of Object.entries(data)) {
        try {
          store.put(value, key)
        } catch (err) {
          warn('写入存档项失败', key, err && err.message)
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }

  // ---------------- 分片 ----------------

  function split(text) {
    const bytes = utf8(text)
    if (bytes.length <= CHUNK_BYTES) return [text]
    const parts = []
    let current = ''
    let size = 0
    for (const ch of text) {
      const n = utf8(ch).length
      if (size + n > CHUNK_BYTES && current) {
        parts.push(current)
        current = ch
        size = n
      } else {
        current += ch
        size += n
      }
    }
    if (current) parts.push(current)
    return parts
  }

  // ---------------- 对外 ----------------

  async function restore() {
    if (!getSdk()) {
      log('没有创游 SDK，跳过云存档恢复（本地浏览器模式）')
      return false
    }
    const head = await kvGet(KEY_HEAD)
    if (!head) {
      log('云端还没有存档，按新游戏启动')
      return false
    }
    let meta
    try {
      meta = JSON.parse(head)
    } catch {
      warn('云端存档头损坏，忽略')
      return false
    }
    const count = Number(meta.chunks) || 0
    if (!count) return false

    const keys = Array.from({ length: count }, (_, i) => `${KEY_PREFIX}${i}`)
    const api = getSdk()
    const res = await api.privateKV.getMany(keys)
    if (!res || res.ok === false) {
      warn('读取分片失败，按新游戏启动')
      return false
    }
    let text = ''
    for (const k of keys) {
      const v = res.data.entries[k]
      if (v == null) {
        warn('分片缺失', k)
        return false
      }
      text += typeof v === 'string' ? v : new TextDecoder().decode(v)
    }
    let data
    try {
      data = JSON.parse(text)
    } catch {
      warn('云端存档解析失败，忽略')
      return false
    }
    const db = await openDb()
    try {
      if (!db.objectStoreNames.contains(STORE)) {
        // 空库：localforage 自己会建表，这里补一个不会伤害它
        db.close()
      }
      await writeAll(db, data)
      lastPushed = text
      log(`已恢复 ${Object.keys(data).length} 项存档（${Math.round(text.length / 1024)} KB）`)
    } finally {
      db.close()
    }
    return true
  }

  async function push(force) {
    if (!getSdk() || busy) return
    if (!(await dbExists())) return
    busy = true
    try {
      const db = await openDb()
      let data
      try {
        data = await readAll(db)
      } finally {
        db.close()
      }
      const text = JSON.stringify(data)
      if (!force && text === lastPushed) return
      const parts = split(text)
      if (parts.length > MAX_CHUNKS) {
        warn(`存档 ${Math.round(text.length / 1024)}KB 超过 ${MAX_CHUNKS} 片上限，本次不上传`)
        return
      }
      const entries = {}
      parts.forEach((p, i) => {
        entries[`${KEY_PREFIX}${i}`] = p
      })
      entries[KEY_HEAD] = JSON.stringify({
        chunks: parts.length,
        bytes: utf8(text).length,
        savedAt: Date.now(),
        engine: 'webgal',
      })
      const ok = await kvSetMany(entries)
      if (ok) {
        lastPushed = text
        log(`已上传存档 ${Object.keys(data).length} 项 / ${Math.round(text.length / 1024)} KB`)
      }
    } catch (err) {
      warn('上传存档失败', err && err.message)
    } finally {
      busy = false
    }
  }

  function schedulePush() {
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => push(false), PUSH_DEBOUNCE)
  }

  function startAutoPush() {
    if (intervalTimer) return
    intervalTimer = setInterval(() => push(false), PUSH_INTERVAL)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') push(true)
    })
    window.addEventListener('pagehide', () => push(true))
    // 存档动作最终都会走到 IndexedDB 事务完成，这里再兜一层：
    // 玩家点"存档"后 600ms 触发一次，比等定时器更及时
    document.addEventListener('click', (e) => {
      const target = e.target
      if (!target || !target.closest) return
      if (target.closest('[class*="Save"], [class*="save"]')) schedulePush()
    }, true)
    log('云存档自动推送已启动')
  }

  window.__buildaCloud = { restore, push, startAutoPush }
})()
