/**
 * 表达式求值器（安全、无 eval）
 *
 * 剧本里的条件分支、变量赋值、"是否已读"判定都走这里。
 * 之所以不用 `new Function`：创游宿主是 WebView，CSP 可能禁止 eval，
 * 而且剧本作者写下的文本属于不可信输入，拼字符串执行等于开一个远程执行口子。
 *
 * 支持的语法（子集，够写分支就行）：
 *   字面量   12  3.5  "文本"  '文本'  true  false  null
 *   变量     score  chapter1  player_name
 *   运算符   || && ! == != < <= > >= + - * / %
 *   括号     ( ... )
 *   函数     len(x) min(a,b) max(a,b) abs(x) clamp(x,a,b) int(x) str(x) num(x)
 *            has(name)  —— 变量存在且为真
 *            rand(n)    —— 0..n-1（注意：会破坏存档回放的确定性，详见 docs/scripting.md）
 *
 * 语义：未定义的变量按 0 处理，便于 `@if score >= 3` 直接写而无需先初始化。
 */

const KEYWORDS = new Set(['true', 'false', 'null', 'undefined'])

const FUNCTIONS = {
  len: (v) => {
    if (Array.isArray(v)) return v.length
    if (typeof v === 'string') return [...v].length
    if (v && typeof v === 'object') return Object.keys(v).length
    return 0
  },
  min: (a, b) => Math.min(numOf(a), numOf(b)),
  max: (a, b) => Math.max(numOf(a), numOf(b)),
  abs: (a) => Math.abs(numOf(a)),
  clamp: (x, a, b) => Math.min(Math.max(numOf(x), numOf(a)), numOf(b)),
  int: (v) => Math.trunc(numOf(v)),
  str: (v) => (v === null || v === undefined ? '' : String(v)),
  num: (v) => numOf(v),
  has: (v) => truthy(v),
  rand: (n) => Math.floor(Math.random() * Math.max(0, numOf(n))),
}

/** 把任意值收敛成数字；未定义/非数字 → 0。 */
export function numOf(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string') {
    const n = Number(v.trim())
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

/** 剧本里的"真"：非空字符串、非 0 数字、true。字符串 "false"/"0" 也算真。 */
export function truthy(v) {
  if (v === undefined || v === null || v === false) return false
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0
  if (typeof v === 'string') return v.length > 0
  if (Array.isArray(v)) return v.length > 0
  return true
}

export class ExpressionError extends Error {
  constructor(message, expr, position) {
    super(`${message}（表达式：${expr}${position != null ? `，位置 ${position}` : ''}）`)
    this.name = 'ExpressionError'
    this.expr = expr
    this.position = position
  }
}

const OPERATORS = [
  '||', '&&', '==', '!=', '<=', '>=',
  '<', '>', '+', '-', '*', '/', '%', '!', '(', ')', ',',
]

function tokenize(src) {
  const tokens = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1
      continue
    }
    // 数字
    if (/[0-9]/.test(ch)) {
      let j = i
      while (j < src.length && /[0-9]/.test(src[j])) j += 1
      if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) {
        j += 1
        while (j < src.length && /[0-9]/.test(src[j])) j += 1
      }
      tokens.push({ type: 'number', value: Number(src.slice(i, j)), pos: i })
      i = j
      continue
    }
    // 字符串
    if (ch === '"' || ch === "'") {
      const quote = ch
      let j = i + 1
      let out = ''
      let closed = false
      while (j < src.length) {
        const c = src[j]
        if (c === '\\' && j + 1 < src.length) {
          const esc = src[j + 1]
          out += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc
          j += 2
          continue
        }
        if (c === quote) {
          closed = true
          j += 1
          break
        }
        out += c
        j += 1
      }
      if (!closed) throw new ExpressionError('字符串没有闭合', src, i)
      tokens.push({ type: 'string', value: out, pos: i })
      i = j
      continue
    }
    // 标识符
    if (/[A-Za-z_$\u4e00-\u9fa5]/.test(ch)) {
      let j = i
      while (j < src.length && /[A-Za-z0-9_$.\u4e00-\u9fa5]/.test(src[j])) j += 1
      tokens.push({ type: 'ident', value: src.slice(i, j), pos: i })
      i = j
      continue
    }
    // 运算符
    const op = OPERATORS.find((o) => src.startsWith(o, i))
    if (op) {
      tokens.push({ type: 'op', value: op, pos: i })
      i += op.length
      continue
    }
    throw new ExpressionError(`无法识别的字符 "${ch}"`, src, i)
  }
  tokens.push({ type: 'eof', value: null, pos: src.length })
  return tokens
}

const BINARY_PRECEDENCE = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
}

function createParser(tokens, src) {
  let pos = 0
  const peek = () => tokens[pos]
  const next = () => tokens[pos++]
  const expect = (value) => {
    const t = next()
    if (t.type !== 'op' || t.value !== value) {
      throw new ExpressionError(`期望 "${value}"`, src, t.pos)
    }
    return t
  }

  function parseExpression(minPrec = 0) {
    let left = parseUnary()
    for (;;) {
      const t = peek()
      if (t.type !== 'op') break
      const prec = BINARY_PRECEDENCE[t.value]
      if (prec === undefined || prec < minPrec) break
      next()
      // 左结合：右侧用 prec + 1
      const right = parseExpression(prec + 1)
      left = { type: 'binary', op: t.value, left, right }
    }
    return left
  }

  function parseUnary() {
    const t = peek()
    if (t.type === 'op' && (t.value === '!' || t.value === '-')) {
      next()
      return { type: 'unary', op: t.value, arg: parseUnary() }
    }
    return parsePrimary()
  }

  function parsePrimary() {
    const t = next()
    if (t.type === 'number') return { type: 'literal', value: t.value }
    if (t.type === 'string') return { type: 'literal', value: t.value }
    if (t.type === 'op' && t.value === '(') {
      const inner = parseExpression(0)
      expect(')')
      return inner
    }
    if (t.type === 'ident') {
      if (KEYWORDS.has(t.value)) {
        return {
          type: 'literal',
          value: t.value === 'true' ? true : t.value === 'false' ? false : null,
        }
      }
      // 函数调用
      if (peek().type === 'op' && peek().value === '(') {
        next()
        const args = []
        if (!(peek().type === 'op' && peek().value === ')')) {
          args.push(parseExpression(0))
          while (peek().type === 'op' && peek().value === ',') {
            next()
            args.push(parseExpression(0))
          }
        }
        expect(')')
        return { type: 'call', name: t.value, args }
      }
      return { type: 'variable', name: t.value }
    }
    throw new ExpressionError('表达式不完整', src, t.pos)
  }

  const ast = parseExpression(0)
  if (peek().type !== 'eof') {
    throw new ExpressionError(`多余的内容 "${peek().value}"`, src, peek().pos)
  }
  return ast
}

function evalNode(node, scope) {
  switch (node.type) {
    case 'literal':
      return node.value
    case 'variable': {
      const name = node.name
      if (name.includes('.')) {
        const parts = name.split('.')
        let cur = scope
        for (const p of parts) {
          if (cur == null) return 0
          cur = cur[p]
        }
        return cur === undefined ? 0 : cur
      }
      const v = scope[name]
      return v === undefined ? 0 : v
    }
    case 'unary': {
      if (node.op === '!') return !truthy(evalNode(node.arg, scope))
      return -numOf(evalNode(node.arg, scope))
    }
    case 'binary': {
      const { op } = node
      if (op === '&&') {
        const l = evalNode(node.left, scope)
        return truthy(l) ? evalNode(node.right, scope) : l
      }
      if (op === '||') {
        const l = evalNode(node.left, scope)
        return truthy(l) ? l : evalNode(node.right, scope)
      }
      const a = evalNode(node.left, scope)
      const b = evalNode(node.right, scope)
      switch (op) {
        case '==':
          return looseEqual(a, b)
        case '!=':
          return !looseEqual(a, b)
        case '<':
          return numOf(a) < numOf(b)
        case '<=':
          return numOf(a) <= numOf(b)
        case '>':
          return numOf(a) > numOf(b)
        case '>=':
          return numOf(a) >= numOf(b)
        case '+':
          if (typeof a === 'string' || typeof b === 'string') {
            return `${a === null || a === undefined ? '' : a}${b === null || b === undefined ? '' : b}`
          }
          return numOf(a) + numOf(b)
        case '-':
          return numOf(a) - numOf(b)
        case '*':
          return numOf(a) * numOf(b)
        case '/': {
          const d = numOf(b)
          return d === 0 ? 0 : numOf(a) / d
        }
        case '%': {
          const d = numOf(b)
          return d === 0 ? 0 : numOf(a) % d
        }
        default:
          return 0
      }
    }
    case 'call': {
      const fn = FUNCTIONS[node.name]
      if (!fn) throw new ExpressionError(`没有这个函数 "${node.name}"`, '', null)
      return fn(...node.args.map((a) => evalNode(a, scope)))
    }
    default:
      return 0
  }
}

function looseEqual(a, b) {
  if (typeof a === 'string' && typeof b === 'number') return numOf(a) === b || a === String(b)
  if (typeof a === 'number' && typeof b === 'string') return a === numOf(b) || String(a) === b
  return a === b
}

const cache = new Map()

/** 编译表达式，返回 (scope) => value。编译结果带缓存，剧本里重复条件不会重复解析。 */
export function compileExpression(expr) {
  const src = String(expr ?? '').trim()
  if (src === '') return () => true
  if (cache.has(src)) return cache.get(src)
  const ast = createParser(tokenize(src), src)
  const fn = (scope) => evalNode(ast, scope || {})
  if (cache.size > 512) cache.clear()
  cache.set(src, fn)
  return fn
}

/** 一次性求值，主要给测试和调试用。 */
export function evaluate(expr, scope) {
  return compileExpression(expr)(scope)
}

/** 语法校验：返回 null 表示合法，否则返回错误消息。 */
export function validateExpression(expr) {
  try {
    compileExpression(expr)
    return null
  } catch (err) {
    return err.message
  }
}

export const expressionFunctions = Object.keys(FUNCTIONS)
