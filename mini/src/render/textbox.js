/**
 * 对话框与打字机
 *
 * 几个刻意的选择：
 *   - 用 rAF 按"每秒字数"推进，而不是每个字 setTimeout：一帧只改一次 textContent，
 *     在中低端安卓上稳得多，也不会因为定时器漂移让语速忽快忽慢。
 *   - 文本只走 textContent，不拼 innerHTML：剧本是外部输入，绝不给自己留一个注入口。
 *   - 支持三种内联标记：`{w=300}` 停顿、`{p}` 等一次点击、`{v=变量}` 插值。
 */

const DEFAULT_CPS = 45

export class TextBox {
  constructor(options) {
    this.stage = options.stage
    this.settings = options.settings || {}
    this.textNode = options.textNode || options.stage.textNode
    this.nameNode = options.nameNode || options.stage.nameplate
    this.nextMark = options.nextMark || options.stage.nextMark

    this.typing = false
    this.visible = false
    this.onTyped = null

    this._runId = 0
    this._chunks = []
    this._skipAll = false
    this._clickResolve = null
    this._rafId = 0
    this._flushType = null
    this.paused = false
  }

  get cps() {
    const v = Number(this.settings.textSpeed)
    return Number.isFinite(v) ? v : DEFAULT_CPS
  }

  /** 显示一句台词；返回的 Promise 在"玩家点了继续"时 resolve */
  async show({ who, name, color, text, vars, instant = false }) {
    const runId = ++this._runId
    this._clickResolve = null
    this._skipAll = false
    this.visible = true

    const resolved = expandVars(String(text ?? ''), vars || {})
    this._chunks = parseRich(resolved)

    if (name) {
      this.nameNode.textContent = name
      this.nameNode.style.color = color || ''
      this.nameNode.classList.add('is-visible')
      this.stage.dialogue.classList.add('has-name')
    } else {
      this.nameNode.textContent = ''
      this.nameNode.classList.remove('is-visible')
      this.stage.dialogue.classList.remove('has-name')
    }

    this.nextMark.classList.remove('is-visible')
    this.textNode.textContent = ''
    this.textNode.dataset.who = who || ''
    this.textNode.classList.remove('is-empty')

    if (instant || this.cps <= 0) {
      this.textNode.textContent = this._chunks.map((c) => c.text).join('')
      this.typing = false
    } else {
      this.typing = true
      await this._runChunks(runId)
      if (runId !== this._runId) return new Promise(() => {})
      this.typing = false
    }

    this.nextMark.classList.add('is-visible')
    this._notifyTyped()
    return this._waitClick()
  }

  async _runChunks(runId) {
    let shown = ''
    for (let ci = 0; ci < this._chunks.length; ci += 1) {
      const chunk = this._chunks[ci]
      if (runId !== this._runId) return
      if (chunk.text) {
        const typed = await this._typeChunk(chunk.text, shown, runId)
        if (runId !== this._runId) return
        shown = typed
      }
      if (!chunk.tail) continue
      if (chunk.tail.type === 'wait') {
        await this._sleep(chunk.tail.ms, runId)
      } else if (chunk.tail.type === 'pause') {
        // {p}：等玩家点一下再往下打
        this.nextMark.classList.add('is-visible')
        this.typing = false
        await this._waitClick()
        if (runId !== this._runId) return
        this.typing = true
        this.nextMark.classList.remove('is-visible')
      }
    }
  }

  /** 逐字输出一段文字；点击"立即全显"时直接吐出整段 */
  _typeChunk(text, prefix, runId) {
    return new Promise((resolve) => {
      const chars = Array.from(text)
      let index = 0
      let acc = 0
      let last = 0
      const total = chars.length

      const paint = () => {
        this.textNode.textContent = prefix + chars.slice(0, index).join('')
      }

      // advance() 会直接调这里：不依赖下一帧，页面在后台时也能立刻吐完
      const flush = () => {
        cancelAnimationFrame(this._rafId)
        this._flushType = null
        index = total
        paint()
        resolve(prefix + text)
      }
      this._flushType = flush

      const step = (time) => {
        if (runId !== this._runId) {
          resolve(prefix + text)
          return
        }
        if (this._skipAll) {
          flush()
          return
        }
        if (this.paused) {
          last = time
          this._rafId = requestAnimationFrame(step)
          return
        }
        const dt = last ? Math.min(time - last, 80) : 16
        last = time
        acc += (this.cps * dt) / 1000
        const whole = Math.floor(acc)
        if (whole > 0) {
          acc -= whole
          index = Math.min(total, index + whole)
          paint()
        }
        if (index >= total) {
          this._flushType = null
          resolve(prefix + text)
          return
        }
        this._rafId = requestAnimationFrame(step)
      }
      this._rafId = requestAnimationFrame(step)
    })
  }

  _sleep(ms, runId) {
    return new Promise((resolve) => {
      const started = Date.now()
      const check = () => {
        if (runId !== this._runId) return resolve()
        if (this._skipAll || Date.now() - started >= ms) return resolve()
        setTimeout(check, Math.min(60, ms))
      }
      setTimeout(check, Math.min(60, ms))
    })
  }

  _waitClick() {
    return new Promise((resolve) => {
      this._clickResolve = resolve
    })
  }

  /**
   * 玩家点击 / 按键 / 自动播放调用。
   * 正在打字 → 立即全显（不推进剧情）；已经打完 → 推进到下一句。
   */
  advance() {
    if (this.typing) {
      this._skipAll = true
      // 有正在跑的逐字循环就当场结束它（不用等下一帧），否则只置标记
      if (this._flushType) this._flushType()
      return
    }
    const resolver = this._clickResolve
    this._clickResolve = null
    if (resolver) resolver()
  }

  _notifyTyped() {
    if (typeof this.onTyped === 'function') {
      try {
        this.onTyped()
      } catch {
        /* 自动播放回调出错不影响显示 */
      }
    }
  }

  clear() {
    this._runId += 1
    cancelAnimationFrame(this._rafId)
    this._flushType = null
    this.typing = false
    this.visible = false
    this._clickResolve = null
    this.textNode.textContent = ''
    this.nameNode.textContent = ''
    this.nameNode.classList.remove('is-visible')
    this.stage.dialogue.classList.remove('has-name')
    this.nextMark.classList.remove('is-visible')
  }
}

/** 把 `{v=名字}` 替换成变量值，`{{` / `}}` 是字面量花括号 */
export function expandVars(text, vars) {
  return text
    .replace(/\{\{/g, '\u0000L\u0000')
    .replace(/\}\}/g, '\u0000R\u0000')
    .replace(/\{v=([^}]+)\}/g, (_, key) => {
      const v = vars[String(key).trim()]
      return v == null ? '' : String(v)
    })
    .replace(/\u0000L\u0000/g, '{')
    .replace(/\u0000R\u0000/g, '}')
}

/**
 * 解析内联标记，切成若干 chunk；每个 chunk 末尾可以挂一个动作。
 * 支持：{w=300} / {w=0.3s} 停顿，{p} 等点击。
 */
export function parseRich(text) {
  const chunks = []
  let buffer = ''
  let i = 0

  const pushChunk = (tail) => {
    if (buffer) {
      chunks.push({ text: buffer, tail: tail || null })
      buffer = ''
      return
    }
    if (!tail) return
    if (chunks.length) {
      chunks[chunks.length - 1].tail = mergeTail(chunks[chunks.length - 1].tail, tail)
    } else {
      chunks.push({ text: '', tail })
    }
  }

  while (i < text.length) {
    if (text[i] === '\\' && (text[i + 1] === '{' || text[i + 1] === '}')) {
      buffer += text[i + 1]
      i += 2
      continue
    }
    if (text[i] === '{') {
      const end = text.indexOf('}', i)
      if (end === -1) {
        buffer += text.slice(i)
        break
      }
      const body = text.slice(i + 1, end)
      const waitMatch = body.match(/^(?:w|wait)\s*=\s*([\d.]+)(ms|s)?$/i)
      if (waitMatch) {
        const num = Number(waitMatch[1])
        const ms = waitMatch[2] === 's' || (!waitMatch[2] && num < 10) ? num * 1000 : num
        pushChunk({ type: 'wait', ms })
        i = end + 1
        continue
      }
      if (/^(p|pause)$/i.test(body)) {
        pushChunk({ type: 'pause' })
        i = end + 1
        continue
      }
      // 不认识的标记原样保留，作者能看到自己写错了什么
      buffer += text.slice(i, end + 1)
      i = end + 1
      continue
    }
    buffer += text[i]
    i += 1
  }
  if (buffer) chunks.push({ text: buffer, tail: null })
  if (!chunks.length) chunks.push({ text: '', tail: null })
  return chunks
}

function mergeTail(a, b) {
  if (!a) return b
  if (!b) return a
  if (a.type === 'pause' || b.type === 'pause') return { type: 'pause' }
  return { type: 'wait', ms: (a.ms || 0) + (b.ms || 0) }
}
