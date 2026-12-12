import test from 'node:test'
import assert from 'node:assert/strict'

import { GameState, hashText } from '../mini/src/core/state.js'
import { expandVars, parseRich } from '../mini/src/render/textbox.js'

test('赋值运算符', () => {
  const s = new GameState({ vars: { score: 1 } })
  s.assign('score', '=', 5)
  assert.equal(s.vars.score, 5)
  s.assign('score', '+=', 3)
  assert.equal(s.vars.score, 8)
  s.assign('score', '-=', 2)
  assert.equal(s.vars.score, 6)
  s.assign('score', '*=', 4)
  assert.equal(s.vars.score, 24)
  s.assign('score', '/=', 6)
  assert.equal(s.vars.score, 4)
})

test('字符串变量用 += 是拼接', () => {
  const s = new GameState({ vars: { name: '雪' } })
  s.assign('name', '+=', '"乃"')
  assert.equal(s.vars.name, '雪乃')
})

test('条件判定', () => {
  const s = new GameState({ vars: { trust: 3 } })
  assert.equal(s.test('trust >= 3'), true)
  assert.equal(s.test('trust > 3'), false)
  assert.equal(s.test('flag'), false)
})

test('已读记录可以编码解码往返', () => {
  const s = new GameState()
  s.markSeen('yuki', '早上好。')
  s.markSeen(null, '旁白。')
  assert.equal(s.isSeen('yuki', '早上好。'), true)
  assert.equal(s.isSeen('yuki', '别的话。'), false)

  const encoded = s.encodeSeen()
  const restored = GameState.decodeSeen(encoded)
  assert.equal(restored.size, 2)
  assert.ok(restored.has(hashText('yuki\u0000早上好。')))
})

test('坏掉的已读数据不会抛错', () => {
  const set = GameState.decodeSeen('不是 base64 的东西!!!')
  assert.equal(set.size, 0)
})

test('历史记录有上限', () => {
  const s = new GameState()
  for (let i = 0; i < 400; i += 1) s.pushHistory({ who: 'yuki', name: '雪乃', text: `第${i}句` })
  assert.ok(s.history.length <= 300)
  assert.equal(s.history[s.history.length - 1].text, '第399句')
})

test('存档序列化只带必要的状态', () => {
  const s = new GameState({ vars: { trust: 2 } })
  s.chapter = '第一章'
  s.callStack.push(12)
  const json = s.toJSON()
  assert.deepEqual(json.vars, { trust: 2 })
  assert.equal(json.chapter, '第一章')
  assert.deepEqual(json.callStack, [12])

  const s2 = new GameState()
  s2.loadJSON(json)
  assert.equal(s2.vars.trust, 2)
  assert.equal(s2.chapter, '第一章')
})

test('变量插值', () => {
  assert.equal(expandVars('你好，{v=name}。', { name: '小夏' }), '你好，小夏。')
  assert.equal(expandVars('缺变量：{v=none}', {}), '缺变量：')
  assert.equal(expandVars('字面量 {{x}}', {}), '字面量 {x}')
})

test('内联标记切成 chunk', () => {
  const chunks = parseRich('第一段{w=300}第二段{p}第三段')
  assert.equal(chunks.length, 3)
  assert.equal(chunks[0].text, '第一段')
  assert.deepEqual(chunks[0].tail, { type: 'wait', ms: 300 })
  assert.equal(chunks[1].text, '第二段')
  assert.deepEqual(chunks[1].tail, { type: 'pause' })
  assert.equal(chunks[2].text, '第三段')
})

test('秒为单位的停顿会被换算成毫秒', () => {
  const chunks = parseRich('等一下{w=0.5s}继续')
  assert.deepEqual(chunks[0].tail, { type: 'wait', ms: 500 })
})

test('不认识的标记原样保留', () => {
  const chunks = parseRich('文本{unknown}后续')
  assert.equal(chunks[0].text, '文本{unknown}后续')
})

test('转义花括号', () => {
  const chunks = parseRich('转义 \\{w=300\\}')
  assert.equal(chunks[0].text, '转义 {w=300}')
})
