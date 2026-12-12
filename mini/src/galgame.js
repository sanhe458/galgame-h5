/**
 * galgame-h5 入口
 *
 * 用法：
 *   import { createGame } from './src/galgame.js'
 *   const game = await createGame({ configUrl: 'demos/demo/game.json', scriptUrl: 'demos/demo/script/main.json' })
 *
 * 启动顺序是硬要求：先把创游 SDK 的 ready 打出去（宿主 30 秒没收到会直接关游戏），
 * 再读存档、建舞台、加载剧本。
 */

import { createBridge } from './sdk/builda.js'
import { Game } from './core/engine.js'
import { parse, parseSafe } from './core/parser.js'

export { parse, parseSafe }
export { compileExpression, evaluate } from './core/expression.js'
export { SaveStore, DEFAULT_SETTINGS, SLOT_IDS } from './core/save.js'
export { GameState } from './core/state.js'
export { Stage } from './render/stage.js'
export { TextBox, parseRich, expandVars } from './render/textbox.js'
export { Game } from './core/engine.js'

export const VERSION = '0.2.0'

/** 读 JSON，失败给一条能看懂的错 */
export async function loadJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`加载失败 ${url}（HTTP ${res.status}）`)
  return res.json()
}

/**
 * 创建一个游戏实例。
 * @param {{
 *   mount?: HTMLElement|string,
 *   config?: object,
 *   configUrl?: string,
 *   script?: object,
 *   scriptUrl?: string,
 *   autoStart?: boolean,
 *   startLabel?: string,
 *   forceLocal?: boolean,
 *   onError?: Function,
 *   onEnd?: Function,
 *   onChapter?: Function,
 *   showTitle?: boolean,
 * }} options
 */
export async function createGame(options = {}) {
  const mount =
    typeof options.mount === 'string'
      ? document.querySelector(options.mount)
      : options.mount || document.getElementById('app') || document.body

  const bridge = await createBridge({ forceLocal: options.forceLocal })

  // 第一件事：告诉宿主"我活着"
  await bridge.ready()

  let config = options.config
  if (!config && options.configUrl) config = await loadJSON(options.configUrl)
  if (!config) throw new Error('缺少游戏配置：传 config 或 configUrl')

  const game = new Game({
    bridge,
    config,
    mount,
    onError: options.onError,
    onEnd: options.onEnd,
    onChapter: options.onChapter,
  })

  await game.boot()
  game.startPlayTimer()

  let script = options.script
  if (!script && options.scriptUrl) script = await loadJSON(options.scriptUrl)
  if (!script && options.scriptSource) script = parse(options.scriptSource, { file: 'inline.gal' })
  if (!script) throw new Error('缺少剧本：传 script、scriptUrl 或 scriptSource')

  await game.loadScript(script)

  if (options.autoStart !== false) {
    if (options.showTitle) {
      // 标题画面：开始 / 继续 / 设置（参考 WebGAL 的 title 界面）
      await game.showTitle()
    } else {
      game.stage.setDialogueVisible(false)
      const started = options.resume ? await game.continueFromLast() : false
      // 注意不要 await：start() 返回的是"整部剧跑完"的 Promise，
      // 这里 await 会让 createGame 一直挂到结局。
      if (!started) game.start(options.startLabel || 'start').catch((err) => showError(mount, err))
    }
  }

  return game
}

/** 统一的错误面板，别让玩家对着白屏 */
export function showError(mount, err) {
  const node =
    typeof mount === 'string' ? document.querySelector(mount) : mount || document.getElementById('app')
  if (!node) return
  const box = document.createElement('div')
  box.className = 'gal-fatal'
  box.innerHTML = ''
  const title = document.createElement('h1')
  title.textContent = '启动失败'
  const msg = document.createElement('pre')
  msg.textContent = String((err && (err.stack || err.message)) || err)
  const hint = document.createElement('p')
  hint.textContent = '检查剧本语法（npm run build:check）或 game.json 路径是否正确。'
  box.append(title, msg, hint)
  node.append(box)
}
