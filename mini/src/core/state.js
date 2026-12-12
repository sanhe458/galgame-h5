/**
 * 运行时游戏状态：变量、已读标记、历史记录、调用栈
 *
 * 这里刻意不持有 DOM 和音频对象——状态和表现分开，
 * 存档只要序列化这一坨就够了（视觉状态由 engine 另外合成）。
 */

import { compileExpression, numOf, truthy } from './expression.js'

/** FNV-1a 32 位，用来给台词生成稳定 id，剧本重排后已读记录不会整体错位 */
export function hashText(text) {
  let h = 0x811c9dc5
  const s = String(text)
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

const HISTORY_LIMIT = 300

export class GameState {
  constructor(options = {}) {
    this.vars = { ...(options.vars || {}) }
    this.seen = options.seen instanceof Set ? options.seen : new Set()
    this.history = []
    this.callStack = []
    this.chapter = options.chapter || ''
    this.startedAt = Date.now()
    this.playTime = 0
    this.visitedChoices = new Set(options.visitedChoices || [])
  }

  getVar(name) {
    return this.vars[name]
  }

  hasVar(name) {
    return Object.prototype.hasOwnProperty.call(this.vars, name)
  }

  /** 执行 `@set` 的赋值：支持 = += -= *= /= */
  assign(target, operator, expr) {
    const value = compileExpression(expr)(this.vars)
    switch (operator) {
      case '+=':
        this.vars[target] =
          typeof this.vars[target] === 'string' || typeof value === 'string'
            ? `${this.vars[target] ?? ''}${value}`
            : numOf(this.vars[target]) + numOf(value)
        break
      case '-=':
        this.vars[target] = numOf(this.vars[target]) - numOf(value)
        break
      case '*=':
        this.vars[target] = numOf(this.vars[target]) * numOf(value)
        break
      case '/=': {
        const d = numOf(value)
        this.vars[target] = d === 0 ? 0 : numOf(this.vars[target]) / d
        break
      }
      default:
        this.vars[target] = value
    }
    return this.vars[target]
  }

  test(expr) {
    return truthy(compileExpression(expr)(this.vars))
  }

  pushHistory(entry) {
    this.history.push({
      who: entry.who || null,
      name: entry.name || entry.who || '',
      text: entry.text || '',
      at: Date.now(),
    })
    if (this.history.length > HISTORY_LIMIT) this.history.shift()
  }

  markSeen(who, text) {
    this.seen.add(hashText(`${who || ''}\u0000${text || ''}`))
  }

  isSeen(who, text) {
    return this.seen.has(hashText(`${who || ''}\u0000${text || ''}`))
  }

  /** 已读记录打包成 base64（每条约 4 字节，几千条也只有几十 KB 的零头） */
  encodeSeen() {
    const ids = Array.from(this.seen)
    const buf = new Uint32Array(ids.length)
    for (let i = 0; i < ids.length; i += 1) buf[i] = ids[i] >>> 0
    const bytes = new Uint8Array(buf.buffer)
    return base64FromBytes(bytes)
  }

  static decodeSeen(b64) {
    if (!b64) return new Set()
    try {
      const bytes = bytesFromBase64(b64)
      const buf = new Uint32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
      return new Set(Array.from(buf))
    } catch {
      return new Set()
    }
  }

  toJSON() {
    return {
      vars: { ...this.vars },
      chapter: this.chapter,
      callStack: this.callStack.slice(),
      playTime: Math.round(this.playTime),
    }
  }

  loadJSON(data) {
    if (!data) return
    this.vars = { ...(data.vars || {}) }
    this.chapter = data.chapter || ''
    this.callStack = Array.isArray(data.callStack) ? data.callStack.slice() : []
    this.playTime = Number(data.playTime) || 0
  }
}

function base64FromBytes(bytes) {
  if (typeof btoa === 'function') {
    let bin = ''
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
  }
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64')
  return ''
}

function bytesFromBase64(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
    return out
  }
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'))
  return new Uint8Array(0)
}
