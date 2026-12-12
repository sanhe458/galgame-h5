/**
 * 音频
 *
 * 全走 builda 桥：真机上是宿主原生声道（不受浏览器自动播放策略影响，所以不需要
 * "点一下才能开声音"的遮罩），本地是 HTMLAudio。这里只维护"当前该响什么"的状态，
 * 好让读档、切后台、静音演出时能正确恢复。
 *
 * 注意：不做音乐/音效开关——平台的暂停页统一管音量，游戏自己再放一个开关会和它对冲。
 */

export class AudioManager {
  constructor(options) {
    this.bridge = options.bridge
    this.assets = options.assets
    this.bgmPath = ''
    this.bgmVolume = 1
    this.ducked = false
    this.paused = false
    this._lastVoice = ''
  }

  async bgm(name, options = {}) {
    const path = this.assets.audioPath(name)
    if (!path) return
    if (path === this.bgmPath && !this.paused) {
      // 同一首继续放，避免每句前面写一遍 @bgm 时反复重启
      if (options.volume != null && Number(options.volume) !== this.bgmVolume) {
        this.bgmVolume = Number(options.volume)
        await this.bridge.bgm(path, { volume: this.bgmVolume, loop: true })
      }
      return
    }
    this.bgmPath = path
    this.bgmVolume = options.volume != null ? Number(options.volume) : 1
    if (this.paused) return
    await this.bridge.bgm(path, { volume: this.bgmVolume, loop: true })
  }

  async stopBgm() {
    this.bgmPath = ''
    await this.bridge.stopBgm()
  }

  async sfx(name, options = {}) {
    const path = this.assets.audioPath(name)
    if (!path) return
    await this.bridge.sfx(path, { volume: options.volume != null ? Number(options.volume) : 1 })
  }

  async voice(name) {
    const path = this.assets.audioPath(name)
    if (!path) return
    this._lastVoice = path
    await this.bridge.sfx(path, { volume: 1, sessionId: 'voice' })
  }

  async stopVoice() {
    this._lastVoice = ''
    // 用一个空 session 打断语音通道
    await this.bridge.sfx('', { sessionId: 'voice' })
  }

  /** 演出用：临时压低 BGM（不是玩家开关）；结束记得 undoDuck */
  async duck(on) {
    this.ducked = Boolean(on)
    await this.bridge.setMuted?.(this.ducked, 'bgm')
  }

  async pause() {
    this.paused = true
    await this.bridge.stopBgm()
  }

  async resume() {
    this.paused = false
    if (this.bgmPath) await this.bridge.bgm(this.bgmPath, { volume: this.bgmVolume, loop: true })
  }

  async vibrate(level = 1) {
    await this.bridge.vibrate(level)
  }
}
