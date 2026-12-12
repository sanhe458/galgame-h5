import test from 'node:test'
import assert from 'node:assert/strict'

import { SaveStore, SLOT_IDS, DEFAULT_SETTINGS } from '../mini/src/core/save.js'

/** 内存版 privateKV，行为对齐创游：单值 32KB、未知 key 返回 null */
function memoryBridge(options = {}) {
  const store = new Map()
  const maxBytes = options.maxBytes || 32768
  const bytes = (s) => new TextEncoder().encode(s).length
  return {
    kind: 'memory',
    store,
    calls: { get: 0, set: 0, getMany: 0, setMany: 0, remove: 0 },
    async kvGet(key) {
      this.calls.get += 1
      return { ok: true, data: { value: store.has(key) ? store.get(key) : null } }
    },
    async kvGetMany(keys) {
      this.calls.getMany += 1
      const entries = {}
      for (const k of keys) entries[k] = store.has(k) ? store.get(k) : null
      return { ok: true, data: { entries } }
    },
    async kvSet(key, value) {
      this.calls.set += 1
      if (bytes(value) > maxBytes) return { ok: false, error: { code: 'VALUE_TOO_LARGE' } }
      store.set(key, value)
      return { ok: true, data: { key } }
    },
    async kvSetMany(entries) {
      this.calls.setMany += 1
      for (const [k, v] of Object.entries(entries)) {
        if (bytes(v) > maxBytes) return { ok: false, error: { code: 'VALUE_TOO_LARGE', key: k } }
      }
      for (const [k, v] of Object.entries(entries)) store.set(k, v)
      return { ok: true, data: { keys: Object.keys(entries) } }
    },
    async kvRemove(key) {
      this.calls.remove += 1
      store.delete(key)
      return { ok: true, data: { key } }
    },
  }
}

test('小存档直接写单键', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  const res = await save.saveSlot('1', { chapter: '序章', snapshot: { pc: 3 } })
  assert.equal(res.ok, true)
  assert.ok(bridge.store.has('gal_slot_1'))
  const record = JSON.parse(bridge.store.get('gal_slot_1'))
  assert.equal(record.chapter, '序章')
  assert.equal(record.slot, '1')
  assert.ok(record.savedAt > 0)
})

test('存档可以读回', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  await save.saveSlot('2', { chapter: '第一章', snapshot: { pc: 12, vars: { trust: 2 } } })
  const record = await save.readSlot('2')
  assert.equal(record.chapter, '第一章')
  assert.equal(record.snapshot.pc, 12)
  assert.equal(record.snapshot.vars.trust, 2)
})

test('空槽位返回 null', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  assert.equal(await save.readSlot('9'), null)
})

test('超过单值上限时自动分片，并能拼回来', async () => {
  const bridge = memoryBridge() // 32KB 上限，逐片 30000 字节
  const save = new SaveStore(bridge, { prefix: 'gal' })
  const bigText = '汉'.repeat(40000) // ≈120KB UTF-8
  await save.saveSlot('3', { chapter: '大存档', snapshot: { pc: 1 }, text: bigText })
  const record = await save.readSlot('3')
  assert.equal(record.chapter, '大存档')
  assert.equal(record.text.length, bigText.length)
  // 应该有头 + 多个分片
  const keys = [...bridge.store.keys()].filter((k) => k.startsWith('gal_slot_3'))
  assert.ok(keys.length > 2, `分片数应该 > 2，实际 ${keys.length}`)
  const head = JSON.parse(bridge.store.get('gal_slot_3'))
  assert.ok(head.__chunked >= 2)
})

test('删除分片存档会把所有分片一起清掉', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  await save.saveSlot('4', { text: '字'.repeat(30000) })
  assert.ok([...bridge.store.keys()].some((k) => k.startsWith('gal_slot_4_p')))
  await save.deleteSlot('4')
  assert.equal([...bridge.store.keys()].filter((k) => k.startsWith('gal_slot_4')).length, 0)
})

test('listSlots 一次读回所有槽位摘要', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  await save.saveSlot('1', {
    chapter: '第一章',
    preview: { who: 'yuki', name: '雪乃', text: '早上好。' },
    snapshot: { playTime: 120 },
  })
  await save.saveSlot('auto', { chapter: '自动存档', snapshot: {} })
  const before = bridge.calls.getMany
  const slots = await save.listSlots()
  assert.equal(bridge.calls.getMany, before + 1) // 只读一次
  assert.ok(slots['1'])
  assert.equal(slots['1'].chapter, '第一章')
  assert.equal(slots['1'].preview.name, '雪乃')
  assert.ok(slots.auto)
  assert.equal(SLOT_IDS.length, 11)
})

test('坏档不会让 listSlots 崩掉', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  bridge.store.set('gal_slot_5', '{坏掉的 JSON')
  const slots = await save.listSlots()
  assert.equal(slots['5'], undefined)
})

test('设置项合并默认值', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  await save.saveMeta({ settings: { textSpeed: 80 }, lastSlot: '2' })
  const meta = await save.loadMeta()
  assert.equal(meta.settings.textSpeed, 80)
  assert.equal(meta.settings.autoDelay, DEFAULT_SETTINGS.autoDelay)
  assert.equal(meta.lastSlot, '2')
})

test('已读记录单独一个 key', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'gal' })
  await save.saveSeen('AAAA')
  assert.equal(bridge.store.get('gal_seen'), 'AAAA')
  assert.equal(await save.loadSeen(), 'AAAA')
})

test('前缀可配置，key 始终是合法字符集', async () => {
  const bridge = memoryBridge()
  const save = new SaveStore(bridge, { prefix: 'amber' })
  await save.saveSlot('1', { chapter: 'x' })
  const keys = [...bridge.store.keys()]
  assert.ok(keys.includes('amber_slot_1'))
  for (const k of keys) assert.match(k, /^[A-Za-z0-9_-]+$/)
})
