/**
 * WebGAL 启动引导（创游版）
 *
 * index.html 里原本直接 <script type="module" src="./assets/index-xxx.js">，
 * 这里改成由本文件顺序接管，目的只有一个：把 WebGAL 的启动时间往后压一两百毫秒，
 * 好在它读 IndexedDB 之前把创游云存档灌回去。
 *
 * 顺序是硬要求：
 *   1. Builda.runtime.ready()   —— 创游 App 的加载遮罩等这个信号，30 秒不调用会被直接关掉
 *   2. 云存档 restore()          —— 让引擎启动时就能看到"继续游戏"
 *   3. import 引擎主 chunk       —— WebGAL 自己起来
 *   4. 启动存档自动推送
 */

const SDK_WAIT_MS = 1200

async function waitForSdk(timeoutMs) {
  if (window.Builda) return window.Builda
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 30))
    if (window.Builda) return window.Builda
  }
  return null
}

async function main() {
  const sdk = await waitForSdk(SDK_WAIT_MS)

  // 1. 第一件事：告诉宿主"我活着"
  if (sdk && sdk.runtime && typeof sdk.runtime.ready === 'function') {
    try {
      await sdk.runtime.ready()
    } catch (err) {
      console.warn('[builda-boot] ready 调用失败', err && err.message)
    }
  } else {
    console.info('[builda-boot] 未检测到创游 SDK，按本地网页模式运行')
  }

  // 2. 恢复云存档（没有 SDK / 没有存档时是空操作）
  try {
    await window.__buildaCloud?.restore?.()
  } catch (err) {
    console.warn('[builda-boot] 云存档恢复失败，继续启动', err && err.message)
  }

  // 3. 启动引擎
  try {
    await import('./assets/index-D9DupsMp.js')
  } catch (err) {
    console.error('[builda-boot] WebGAL 引擎加载失败', err)
    document.body.innerHTML =
      '<div style="color:#fff;font-family:sans-serif;padding:24px">引擎加载失败，请检查 assets 目录是否完整。</div>'
    return
  }

  // 4. 存档自动推送
  try {
    window.__buildaCloud?.startAutoPush?.()
  } catch (err) {
    console.warn('[builda-boot] 自动推送启动失败', err && err.message)
  }
}

main()
