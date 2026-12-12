/**
 * 剧本 DSL 解析器 / 编译器
 *
 * 输入：`.gal` 纯文本剧本
 * 输出：引擎直接执行的指令数组（IR）+ 标签表
 *
 * 分两阶段：
 *   1) 行扫描 → 语句树（if 用栈维护嵌套）
 *   2) 展平 → 线性指令，竞态跳转回填为索引
 *
 * 这么做的原因：把 `if/elif/else` 提前编译成 `jumpifnot` + `jump`，
 * 运行时就是一根指針往下走，存档只要存一个 pc 值，读档就是跳回去重放，
 * 不用序列化半棵语法树。
 */

const OP_ALIASES = {
  goto: 'jump',
  stop: 'end',
  finish: 'end',
  charhide: 'hide',
  stopbgm: 'bgmstop',
  stopvoice: 'voicestop',
}

export const POSITIONS = ['farleft', 'left', 'center', 'middle', 'right', 'farright']
export const TRANSITIONS = [
  'none', 'fade', 'dissolve', 'slide', 'slideleft', 'slideright',
  'up', 'down', 'zoom', 'blur',
]

/** 位置别名 → 标准化位置 */
const POSITION_ALIAS = {
  farleft: 'farleft',
  left: 'left',
  center: 'center',
  middle: 'center',
  right: 'right',
  farright: 'farright',
}

export class ScriptError extends Error {
  constructor(errors, source) {
    const head = errors[0]
    super(
      `${source ? `[${source}] ` : ''}剧本有 ${errors.length} 处错误，第一个：第 ${head.line} 行 ${head.message}`,
    )
    this.name = 'ScriptError'
    this.errors = errors
  }
}

/** 按空白切分参数，支持 "带 空格" 和 '带 空格' 的引号写法 */
export function splitArgs(text) {
  const out = []
  let buf = ''
  let quote = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\' && i + 1 < text.length) {
        buf += text[i + 1]
        i += 1
      } else if (ch === quote) {
        quote = null
      } else {
        buf += ch
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (buf !== '') {
        out.push(buf)
        buf = ''
      }
      continue
    }
    buf += ch
  }
  if (buf !== '') out.push(buf)
  return out
}

const isNumeric = (s) => /^-?\d+(\.\d+)?$/.test(s)

/** 解析 `- 选项文字 -> label [if 条件] {set 赋值}` */
export function parseChoiceOption(raw, line, errors) {
  let s = String(raw).replace(/^\s*[-*+]\s+/, '').trim()
  let set = null
  let cond = null
  let target = null

  let m = s.match(/\s*\{set\s+([^}]*)\}\s*$/i)
  if (m) {
    set = m[1].trim()
    s = s.slice(0, m.index)
  }
  m = s.match(/\s*\[if\s+([^\]]*)\]\s*$/i)
  if (m) {
    cond = m[1].trim()
    s = s.slice(0, m.index)
  }
  m = s.match(/\s*->\s*([^\s]+)\s*$/)
  if (m) {
    target = m[1]
    s = s.slice(0, m.index)
  }

  const text = s.trim()
  if (!text) errors.push({ line, message: '选项没有文字' })
  if (!target) errors.push({ line, message: `选项「${text}」缺少 -> 跳转目标` })

  return { text, target, cond, set }
}

/**
 * 解析剧本源码。
 * @param {string} source 剧本文本
 * @param {{file?: string}} options
 * @returns {{commands: Array, labels: Record<string, number>, meta: Object}}
 */
export function parse(source, options = {}) {
  const file = options.file || 'script.gal'
  const errors = []
  const lines = String(source).replace(/^\uFEFF/, '').split(/\r?\n/)

  const root = []
  const bodyStack = [root]
  const blockStack = []
  const ifStack = []
  let pendingChoice = null

  const push = (node) => {
    bodyStack[bodyStack.length - 1].push(node)
  }

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1
    const raw = lines[i]
    const trimmed = raw.trim()

    // 空行 / 注释
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue
    }

    // ---------------- 选项行 ----------------
    if (pendingChoice && /^[-*+]\s+/.test(trimmed)) {
      pendingChoice.options.push(parseChoiceOption(trimmed, lineNo, errors))
      continue
    }
    if (pendingChoice) {
      if (pendingChoice.options.length === 0) {
        errors.push({ line: pendingChoice.line, message: '@choice 后面没有任何 "- 选项" 行' })
      }
      pendingChoice = null
    }

    // ---------------- 指令行 ----------------
    if (trimmed.startsWith('@')) {
      const body = trimmed.slice(1).trim()
      const spaceAt = body.search(/\s/)
      const nameRaw = (spaceAt === -1 ? body : body.slice(0, spaceAt)).toLowerCase()
      const rest = spaceAt === -1 ? '' : body.slice(spaceAt + 1).trim()
      const name = OP_ALIASES[nameRaw] || nameRaw

      switch (name) {
        // ---- 流程控制 ----
        case 'label': {
          const labelName = rest.split(/\s+/)[0]
          if (!labelName) errors.push({ line: lineNo, message: '@label 缺少标签名' })
          else push({ type: 'label', name: labelName, line: lineNo })
          break
        }
        case 'jump': {
          const target = rest.split(/\s+/)[0]
          if (!target) errors.push({ line: lineNo, message: '@jump 缺少目标标签' })
          else push({ type: 'jump', target, line: lineNo })
          break
        }
        case 'call': {
          const target = rest.split(/\s+/)[0]
          if (!target) errors.push({ line: lineNo, message: '@call 缺少目标标签' })
          else push({ type: 'call', target, line: lineNo })
          break
        }
        case 'return':
          push({ type: 'return', line: lineNo })
          break
        case 'end':
          push({ type: 'end', line: lineNo })
          break
        case 'if': {
          if (!rest) errors.push({ line: lineNo, message: '@if 缺少条件表达式' })
          const node = {
            type: 'if',
            branches: [{ cond: rest, body: [], line: lineNo }],
            elseBody: null,
            line: lineNo,
          }
          push(node)
          bodyStack.push(node.branches[0].body)
          ifStack.push(node)
          blockStack.push({ kind: 'if', node })
          break
        }
        case 'elif': {
          const top = ifStack[ifStack.length - 1]
          if (!top) {
            errors.push({ line: lineNo, message: '@elif 没有对应的 @if' })
            break
          }
          if (top.elseBody) errors.push({ line: lineNo, message: '@elif 不能写在 @else 之后' })
          bodyStack.pop()
          const branch = { cond: rest, body: [], line: lineNo }
          top.branches.push(branch)
          bodyStack.push(branch.body)
          break
        }
        case 'else': {
          const top = ifStack[ifStack.length - 1]
          if (!top) {
            errors.push({ line: lineNo, message: '@else 没有对应的 @if' })
            break
          }
          if (top.elseBody) errors.push({ line: lineNo, message: '同一个 @if 里出现了两次 @else' })
          bodyStack.pop()
          top.elseBody = []
          bodyStack.push(top.elseBody)
          blockStack[blockStack.length - 1].kind = 'else'
          break
        }
        case 'endif': {
          if (!ifStack.length) {
            errors.push({ line: lineNo, message: '@endif 没有对应的 @if' })
            break
          }
          ifStack.pop()
          bodyStack.pop()
          blockStack.pop()
          break
        }

        // ---- 变量与选项 ----
        case 'set': {
          const m = rest.match(/^([A-Za-z_$\u4e00-\u9fa5][\w$.\u4e00-\u9fa5]*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/s)
          if (!m) {
            errors.push({ line: lineNo, message: '@set 语法应为 "变量 = 表达式"，例如 @set score = score + 1' })
          } else {
            push({ type: 'set', target: m[1], op: m[2], expr: m[3].trim(), line: lineNo })
          }
          break
        }
        case 'choice': {
          const node = { type: 'choice', options: [], prompt: rest || null, line: lineNo }
          push(node)
          pendingChoice = node
          break
        }

        // ---- 台词 ----
        case 'say': {
          const tokens = splitArgs(rest)
          const who = tokens.shift() || null
          let text = tokens.join(' ')
          if (!text && rest.includes('|')) {
            const idx = rest.indexOf('|')
            text = rest.slice(idx + 1).trim()
          }
          if (!text) errors.push({ line: lineNo, message: '@say 缺少台词内容' })
          push({ type: 'say', who, text, line: lineNo })
          break
        }

        // ---- 画面 ----
        case 'bg': {
          const tokens = splitArgs(rest)
          if (!tokens.length) errors.push({ line: lineNo, message: '@bg 缺少背景资源名' })
          const [asset, transition, duration] = tokens
          push({
            type: 'bg',
            asset: asset || '',
            transition: transition || 'fade',
            duration: duration != null ? Number(duration) : 0.4,
            line: lineNo,
          })
          break
        }
        case 'char': {
          const tokens = splitArgs(rest)
          const id = tokens.shift()
          if (!id) {
            errors.push({ line: lineNo, message: '@char 缺少角色 id' })
            break
          }
          const cmd = { type: 'char', id, expr: null, pos: null, transition: 'fade', duration: 0.3, scale: null, line: lineNo }
          for (const tok of tokens) {
            if (POSITIONS.includes(tok.toLowerCase())) cmd.pos = POSITION_ALIAS[tok.toLowerCase()]
            else if (TRANSITIONS.includes(tok.toLowerCase())) cmd.transition = tok.toLowerCase()
            else if (isNumeric(tok)) cmd.duration = Number(tok)
            else if (/^x\d*\.?\d+$/i.test(tok)) cmd.scale = Number(tok.slice(1))
            else if (cmd.expr == null) cmd.expr = tok
            else errors.push({ line: lineNo, message: `@char ${id} 无法识别的参数 "${tok}"` })
          }
          push(cmd)
          break
        }
        case 'hide': {
          const tokens = splitArgs(rest)
          const id = tokens.shift()
          if (!id) errors.push({ line: lineNo, message: '@hide 缺少角色 id（用 * 隐藏全部）' })
          let transition = 'fade'
          let duration = 0.25
          for (const tok of tokens) {
            if (TRANSITIONS.includes(tok.toLowerCase())) transition = tok.toLowerCase()
            else if (isNumeric(tok)) duration = Number(tok)
            else errors.push({ line: lineNo, message: `@hide 无法识别的参数 "${tok}"` })
          }
          push({ type: 'hide', id: id === '*' ? '*' : id, transition, duration, line: lineNo })
          break
        }
        case 'clear':
          push({ type: 'clear', line: lineNo })
          break
        case 'shake': {
          const tokens = splitArgs(rest)
          push({
            type: 'shake',
            intensity: tokens[0] != null ? Number(tokens[0]) : 1,
            duration: tokens[1] != null ? Number(tokens[1]) : 0.35,
            line: lineNo,
          })
          break
        }
        case 'flash': {
          const tokens = splitArgs(rest)
          const isColor = tokens[0] && /^(#|rgb|hsl)/i.test(tokens[0])
          push({
            type: 'flash',
            color: isColor ? tokens[0] : '#ffffff',
            duration: Number(isColor ? tokens[1] ?? 0.3 : tokens[0] ?? 0.3),
            line: lineNo,
          })
          break
        }

        // ---- 音频 ----
        case 'bgm': {
          const tokens = splitArgs(rest)
          if (!tokens.length) errors.push({ line: lineNo, message: '@bgm 缺少音频资源名（用 @bgmstop 停止）' })
          push({
            type: 'bgm',
            asset: tokens[0] || '',
            volume: tokens[1] != null ? Number(tokens[1]) : 1,
            line: lineNo,
          })
          break
        }
        case 'bgmstop':
          push({ type: 'bgmstop', line: lineNo })
          break
        case 'sfx':
        case 'se': {
          const tokens = splitArgs(rest)
          if (!tokens.length) errors.push({ line: lineNo, message: `@${name} 缺少音频资源名` })
          push({
            type: 'sfx',
            asset: tokens[0] || '',
            volume: tokens[1] != null ? Number(tokens[1]) : 1,
            line: lineNo,
          })
          break
        }
        case 'voice': {
          const tokens = splitArgs(rest)
          if (!tokens.length) errors.push({ line: lineNo, message: '@voice 缺少音频资源名' })
          push({ type: 'voice', asset: tokens[0] || '', volume: 1, line: lineNo })
          break
        }
        case 'voicestop':
          push({ type: 'voicestop', line: lineNo })
          break

        // ---- 时间 ----
        case 'wait': {
          const tokens = splitArgs(rest)
          if (!tokens.length) errors.push({ line: lineNo, message: '@wait 缺少秒数' })
          push({ type: 'wait', duration: Number(tokens[0] || 0), line: lineNo })
          break
        }
        case 'waitclick':
          push({ type: 'waitclick', line: lineNo })
          break

        // ---- 交互 ----
        case 'input': {
          const tokens = splitArgs(rest)
          const variable = tokens.shift()
          if (!variable) {
            errors.push({ line: lineNo, message: '@input 缺少变量名' })
            break
          }
          let maxLength = 12
          let placeholder = ''
          for (const tok of tokens) {
            if (isNumeric(tok)) maxLength = Number(tok)
            else placeholder = placeholder ? `${placeholder} ${tok}` : tok
          }
          push({ type: 'input', variable, placeholder, maxLength, line: lineNo })
          break
        }
        case 'chapter':
          push({ type: 'chapter', title: rest, line: lineNo })
          break
        case 'toast':
          push({ type: 'toast', text: rest, line: lineNo })
          break
        case 'track': {
          const tokens = splitArgs(rest)
          const eventName = tokens.shift()
          if (!eventName) {
            errors.push({ line: lineNo, message: '@track 缺少事件名' })
            break
          }
          const attributes = {}
          for (const tok of tokens) {
            const eq = tok.indexOf('=')
            if (eq > 0) attributes[tok.slice(0, eq)] = tok.slice(eq + 1)
          }
          push({ type: 'track', name: eventName, attributes, line: lineNo })
          break
        }
        case 'hideui':
          push({ type: 'ui', visible: false, line: lineNo })
          break
        case 'showui':
          push({ type: 'ui', visible: true, line: lineNo })
          break
        case 'autosave':
          push({ type: 'autosave', line: lineNo })
          break

        default:
          errors.push({ line: lineNo, message: `不认识的指令 "@${nameRaw}"` })
      }
      continue
    }

    // ---------------- 台词简写 `yuki: 台词` ----------------
    const dialogue = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]{0,31})\s*[:：]\s*(.+)$/)
    if (dialogue) {
      push({ type: 'say', who: dialogue[1], text: dialogue[2], line: lineNo })
      continue
    }

    // ---------------- 旁白 ----------------
    push({ type: 'say', who: null, text: trimmed, line: lineNo })
  }

  if (pendingChoice && pendingChoice.options.length === 0) {
    errors.push({ line: pendingChoice.line, message: '@choice 后面没有任何 "- 选项" 行' })
  }
  if (ifStack.length) {
    errors.push({ line: ifStack[ifStack.length - 1].line, message: '@if 没有对应的 @endif' })
  }

  // 收集未闭合的括号类错误，避免编译出诡异的 IR
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].trim()
    if (t.startsWith('@say ') || (t && !t.startsWith('@') && !t.startsWith('#') && !t.startsWith('//'))) {
      const open = (t.match(/\{/g) || []).length
      const close = (t.match(/\}/g) || []).length
      if (open !== close) {
        errors.push({ line: i + 1, message: '台词里的花括号 { } 没有配对' })
      }
    }
  }

  // ---------------- 展平 ----------------
  const commands = []
  const labels = Object.create(null)
  const pendingRefs = []

  const emit = (cmd) => {
    commands.push(cmd)
    return commands.length - 1
  }

  const flatten = (nodes) => {
    for (const node of nodes) {
      switch (node.type) {
        case 'label': {
          if (labels[node.name] != null) {
            errors.push({ line: node.line, message: `标签 "${node.name}" 重复定义` })
          } else {
            labels[node.name] = commands.length
          }
          break
        }
        case 'say':
          emit({ op: 'say', who: node.who, text: node.text, line: node.line })
          break
        case 'set':
          emit({ op: 'set', target: node.target, operator: node.op, expr: node.expr, line: node.line })
          break
        case 'jump': {
          const idx = emit({ op: 'jump', target: -1, line: node.line })
          pendingRefs.push({ index: idx, label: node.target, line: node.line })
          break
        }
        case 'call': {
          const idx = emit({ op: 'call', target: -1, line: node.line })
          pendingRefs.push({ index: idx, label: node.target, line: node.line })
          break
        }
        case 'return':
          emit({ op: 'return', line: node.line })
          break
        case 'end':
          emit({ op: 'end', line: node.line })
          break
        case 'bg':
          emit({
            op: 'bg',
            asset: node.asset,
            transition: node.transition,
            duration: node.duration,
            line: node.line,
          })
          break
        case 'char':
          emit({
            op: 'char',
            id: node.id,
            expr: node.expr,
            pos: node.pos,
            transition: node.transition,
            duration: node.duration,
            scale: node.scale,
            line: node.line,
          })
          break
        case 'hide':
          emit({
            op: 'hide',
            id: node.id,
            transition: node.transition,
            duration: node.duration,
            line: node.line,
          })
          break
        case 'clear':
          emit({ op: 'clear', line: node.line })
          break
        case 'shake':
          emit({ op: 'shake', intensity: node.intensity, duration: node.duration, line: node.line })
          break
        case 'flash':
          emit({ op: 'flash', color: node.color, duration: node.duration, line: node.line })
          break
        case 'bgm':
          emit({ op: 'bgm', asset: node.asset, volume: node.volume, line: node.line })
          break
        case 'bgmstop':
          emit({ op: 'bgmstop', line: node.line })
          break
        case 'sfx':
          emit({ op: 'sfx', asset: node.asset, volume: node.volume, line: node.line })
          break
        case 'voice':
          emit({ op: 'voice', asset: node.asset, volume: node.volume, line: node.line })
          break
        case 'voicestop':
          emit({ op: 'voicestop', line: node.line })
          break
        case 'wait':
          emit({ op: 'wait', duration: node.duration, line: node.line })
          break
        case 'waitclick':
          emit({ op: 'waitclick', line: node.line })
          break
        case 'input':
          emit({
            op: 'input',
            variable: node.variable,
            placeholder: node.placeholder,
            maxLength: node.maxLength,
            line: node.line,
          })
          break
        case 'chapter':
          emit({ op: 'chapter', title: node.title, line: node.line })
          break
        case 'toast':
          emit({ op: 'toast', text: node.text, line: node.line })
          break
        case 'track':
          emit({ op: 'track', name: node.name, attributes: node.attributes, line: node.line })
          break
        case 'ui':
          emit({ op: 'ui', visible: node.visible, line: node.line })
          break
        case 'autosave':
          emit({ op: 'autosave', line: node.line })
          break
        case 'choice': {
          if (!node.options.length) {
            errors.push({ line: node.line, message: '@choice 没有任何选项' })
            break
          }
          const idx = emit({
            op: 'choice',
            prompt: node.prompt,
            options: node.options.map((o) => ({
              text: o.text,
              target: -1,
              targetLabel: o.target,
              cond: o.cond,
              set: o.set,
              line: o.line,
            })),
            line: node.line,
          })
          node.options.forEach((o) => {
            pendingRefs.push({ index: idx, label: o.target, line: o.line, option: o.text })
          })
          break
        }
        case 'if': {
          const endJumps = []
          for (let i = 0; i < node.branches.length; i += 1) {
            const branch = node.branches[i]
            const jfIndex = emit({ op: 'jumpifnot', cond: branch.cond, target: -1, line: branch.line })
            flatten(branch.body)
            const isLastBranch = i === node.branches.length - 1
            if (!isLastBranch || node.elseBody) {
              endJumps.push(emit({ op: 'jump', target: -1, line: branch.line }))
            }
            commands[jfIndex].target = commands.length
          }
          if (node.elseBody) flatten(node.elseBody)
          for (const idx of endJumps) commands[idx].target = commands.length
          break
        }
        default:
          break
      }
    }
  }

  flatten(root)

  // ---------------- 回填跳转目标 ----------------
  for (const ref of pendingRefs) {
    const target = labels[ref.label]
    if (target == null) {
      const where = ref.option ? `选项「${ref.option}」` : `第 ${ref.line} 行`
      errors.push({ line: ref.line, message: `${where} 跳转到了一个不存在的标签 "${ref.label}"` })
      continue
    }
    if (commands[ref.index].op === 'choice') {
      const option = commands[ref.index].options.find((o) => o.targetLabel === ref.label)
      if (option) option.target = target
      // 同名选项指向同一标签时，上面的 find 只会命中第一个，因此按标签再兜底一次
      for (const o of commands[ref.index].options) {
        if (o.targetLabel === ref.label && o.target === -1) o.target = target
      }
    } else {
      commands[ref.index].target = target
    }
  }

  if (errors.length) {
    errors.sort((a, b) => a.line - b.line)
    throw new ScriptError(errors, file)
  }

  const sayCount = commands.filter((c) => c.op === 'say').length
  const choiceCount = commands.filter((c) => c.op === 'choice').length

  return {
    commands,
    labels: { ...labels },
    meta: {
      formatVersion: 1,
      source: file,
      stats: {
        lines: lines.length,
        commands: commands.length,
        labels: Object.keys(labels).length,
        say: sayCount,
        choices: choiceCount,
      },
    },
  }
}

/** 不抛异常的版本，给 CLI 和测试用 */
export function parseSafe(source, options) {
  try {
    return { ok: true, data: parse(source, options), errors: [] }
  } catch (err) {
    if (err instanceof ScriptError) return { ok: false, data: null, errors: err.errors }
    return {
      ok: false,
      data: null,
      errors: [{ line: 0, message: err.message }],
    }
  }
}
