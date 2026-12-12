/**
 * 极简动画调度
 *
 * 移动端上一个 rAF 循环驱动所有补间，而不是每个补间自己开 rAF：
 * 同时有立绘淡入、背景交叉、对话框滑动时也只占一个帧回调，省电、也不容易掉帧。
 * 补间一律只改 transform / opacity / color 这类合成层属性，避免触发频繁重排。
 */

const easings = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => t * (2 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeOutCubic: (t) => 1 - (1 - t) ** 3,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  easeOutBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  easeOutExpo: (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
}

export const ease = easings

const active = new Set()
let rafId = 0
let lastTime = 0

const now = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()

const requestFrame = (cb) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(() => cb(now()), 16)

const cancelFrame = (id) => {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id)
  else clearTimeout(id)
}

function tick(time) {
  const dt = lastTime ? Math.min(time - lastTime, 100) : 16
  lastTime = time
  for (const item of Array.from(active)) {
    if (!item.running) continue
    item.elapsed += dt
    const progress = item.duration <= 0 ? 1 : Math.min(1, item.elapsed / item.duration)
    const eased = item.easing(progress)
    try {
      item.onUpdate(eased, dt)
    } catch (err) {
      item.finish()
      // 单个补间出错不能让整个循环停摆
      if (typeof console !== 'undefined') console.warn('[galgame] 动画回调出错', err)
      continue
    }
    if (progress >= 1) item.finish()
  }
  if (active.size > 0) {
    rafId = requestFrame(tick)
  } else {
    rafId = 0
    lastTime = 0
  }
}

function ensureLoop() {
  if (!rafId) rafId = requestFrame(tick)
}

/**
 * 创建补间。
 * @param {{duration?: number, easing?: keyof easings | Function, onUpdate?: Function, onComplete?: Function}} options
 * @returns {{promise: Promise<void>, cancel: Function, finish: Function}}
 */
export function tween(options = {}) {
  const duration = Math.max(0, Number(options.duration ?? 0.3) * 1000)
  const easing = typeof options.easing === 'function' ? options.easing : easings[options.easing] || easings.easeOutQuad

  let resolveFn
  const promise = new Promise((resolve) => {
    resolveFn = resolve
  })

  const item = {
    duration,
    elapsed: 0,
    easing,
    onUpdate: options.onUpdate || (() => {}),
    running: true,
    finish() {
      if (!item.running) return
      item.running = false
      active.delete(item)
      try {
        options.onUpdate && options.onUpdate(1, 0)
      } catch {
        /* 忽略收尾回调错误 */
      }
      try {
        options.onComplete && options.onComplete()
      } catch {
        /* 忽略完成回调错误 */
      }
      resolveFn()
    },
    cancel() {
      if (!item.running) return
      item.running = false
      active.delete(item)
      resolveFn()
    },
  }

  if (duration === 0) {
    item.finish()
    return { promise, cancel: item.cancel, finish: item.finish }
  }

  active.add(item)
  ensureLoop()
  return { promise, cancel: item.cancel, finish: item.finish }
}

/** 等待若干秒；可被 cancel 提前结束（读档、跳过时用） */
export function sleep(seconds) {
  return tween({ duration: seconds, onUpdate: () => {} })
}

export function cancelAllAnimations() {
  for (const item of Array.from(active)) item.cancel()
  active.clear()
}

export function hasActiveAnimations() {
  return active.size > 0
}

/** 常用的"等待动画结束"包装，读档时统一取消 */
export async function animate(node, keyframes, options = {}) {
  const el = typeof node === 'string' ? document.querySelector(node) : node
  if (!el || typeof el.animate !== 'function') {
    if (options.duration) await sleep(options.duration).promise
    return
  }
  const anim = el.animate(keyframes, {
    duration: Math.max(1, (options.duration ?? 0.3) * 1000),
    easing: options.easing || 'ease-out',
    fill: 'forwards',
  })
  try {
    await anim.finished
  } catch {
    /* 动画被取消 */
  }
  if (options.commit !== false) {
    anim.cancel()
    // fill:forwards 取消后会回弹，所以显式把最终值写进样式
    const last = keyframes[keyframes.length - 1]
    for (const [k, v] of Object.entries(last)) {
      if (k === 'offset' || k === 'easing') continue
      el.style[k] = v
    }
  }
}

export const rafIdle = () =>
  new Promise((resolve) => {
    const cb = () => resolve()
    if (typeof requestIdleCallback === 'function') requestIdleCallback(cb, { timeout: 200 })
    else setTimeout(cb, 1)
  })
