/**
 * 资源定位与预加载
 *
 * 剧本里只写逻辑名（`@bg classroom`、`@char yuki smile`），真实 URL 在这里拼：
 *   - 真机：统一走 `Builda.assets.url('res/img/...')`，CDN 地址每次上传都会变，绝不能写死；
 *   - 本地：按 config.assets.base 拼相对路径。
 *
 * 图片扩展名支持自动探测（webp → png → jpg → svg），方便作者混用素材；
 * 生产环境建议在 game.json 里写死 `imageExt`，省掉探测请求。
 */

const DEFAULT_EXTS = ['webp', 'png', 'jpg', 'jpeg', 'svg']

export class AssetResolver {
  constructor(options = {}) {
    this.bridge = options.bridge
    this.base = options.base || 'assets/'
    this.dirs = {
      bg: options.dirs?.bg || 'res/img/bg/',
      char: options.dirs?.char || 'res/img/char/',
      ui: options.dirs?.ui || 'res/img/ui/',
      cg: options.dirs?.cg || 'res/img/cg/',
      audio: options.dirs?.audio || 'audio/',
    }
    this.exts = options.imageExt ? [].concat(options.imageExt) : options.exts || DEFAULT_EXTS
    this._urlCache = new Map()
    this._imageCache = new Map()
  }

  /** 拼出候选 URL 列表（不含探测结果） */
  candidates(name, dir) {
    const raw = String(name || '').trim()
    if (!raw) return []
    if (/^(https?:)?\/\//.test(raw) || raw.startsWith('/') || raw.startsWith('data:')) return [raw]
    const folder = this.dirs[dir] || ''
    if (/\.[a-z0-9]{2,5}$/i.test(raw)) return [this._abs(folder + raw)]
    return this.exts.map((ext) => this._abs(`${folder}${raw}.${ext}`))
  }

  _abs(path) {
    const rel = `${this.base}${path}`
    if (this.bridge && typeof this.bridge.assetUrl === 'function') {
      // 真机上 assets.url 是相对 assets.zip 根的路径；本地降级会按页面地址解析
      const url = this.bridge.assetUrl(rel.replace(/^assets\//, ''))
      if (url) return url
    }
    return rel
  }

  /** 同步取一个"最可能对"的 URL，用于立即上屏（真正的探测在 preload 里做） */
  guessUrl(name, dir) {
    const key = `${dir}:${name}`
    if (this._urlCache.has(key)) return this._urlCache.get(key)
    const list = this.candidates(name, dir)
    return list[0] || ''
  }

  /** 探测并返回可用 URL；全部失败时返回第一个候选（交给 onerror 展示占位） */
  async resolveUrl(name, dir) {
    const key = `${dir}:${name}`
    if (this._urlCache.has(key)) return this._urlCache.get(key)
    const list = this.candidates(name, dir)
    if (!list.length) return ''
    for (const url of list) {
      if (this._imageCache.has(url)) {
        this._urlCache.set(key, url)
        return url
      }
      try {
        await this.preload(url)
        this._urlCache.set(key, url)
        return url
      } catch {
        /* 换下一个扩展名 */
      }
    }
    this._urlCache.set(key, list[0])
    return list[0]
  }

  /** 图片预加载：同一 URL 只解码一次 */
  preload(url) {
    if (!url) return Promise.reject(new Error('空 URL'))
    if (this._imageCache.has(url)) return this._imageCache.get(url)
    const task = new Promise((resolve, reject) => {
      if (typeof Image === 'undefined') {
        reject(new Error('无 Image 环境'))
        return
      }
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => {
        this._imageCache.delete(url)
        reject(new Error(`图片加载失败：${url}`))
      }
      img.src = url
    })
    this._imageCache.set(url, task)
    return task
  }

  /** 批量预加载，失败的跳过，不阻塞主线 */
  preloadMany(urls) {
    return Promise.all(
      urls.filter(Boolean).map((u) =>
        this.preload(u).catch(() => null),
      ),
    )
  }

  audioPath(name) {
    const raw = String(name || '').trim()
    if (!raw) return ''
    if (/^(https?:)?\/\//.test(raw) || raw.startsWith('/')) return raw
    const folder = this.dirs.audio || ''
    const path = /\.[a-z0-9]{2,5}$/i.test(raw) ? `${folder}${raw}` : `${folder}${raw}.mp3`
    // 音频走 assets.zip 的 audio/** 子树，不能带本地 assets/ 前缀
    return path
  }
}

/** 给 CSS 用的百分比位置 */
export const POSITION_X = {
  farleft: '10%',
  left: '22%',
  center: '50%',
  right: '78%',
  farright: '90%',
}

/** 竖屏时位置收窄，避免两个立绘互相压脸 */
export const POSITION_X_PORTRAIT = {
  farleft: '16%',
  left: '31%',
  center: '50%',
  right: '69%',
  farright: '84%',
}
