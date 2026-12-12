# 创游 Builda SDK 接入

本文只写"怎么做"，对应 SDK 版本 **0.38.1**。两条路线的接入点：

| | WebGAL 路线 | 轻量路线 |
|---|---|---|
| 入口 | `webgal/index.html` → `webgal/builda-boot.js` | `mini/src/galgame.js` → `mini/src/sdk/builda.js` |
| 云存档 | `webgal/builda-cloud.js`（IndexedDB ↔ privateKV 整库搬运） | `mini/src/core/save.js`（按槽位读写 privateKV） |
| 降级 | 无 SDK 时 `builda-cloud.js` 直接跳过 | 无 SDK 时自动换成 `mini/src/sdk/local-host.js` |

---

## 1. SDK 从哪来

发布包里**不要**打包 `builda-sdk.js`。创游 App 打开游戏时会按清单把 release 版的 SDK 注入页面，页面里只需要留一个相对路径的引用：

```html
<script src="builda-sdk.js"></script>
```

本地开发时这个文件不存在，浏览器会 404——这是预期的，两条路线都做了降级：

- `webgal/builda-boot.js`：等 1.2 秒仍没有 `window.Builda` 就按普通网页模式启动
- `mini/src/sdk/builda.js`：`waitForSdk()` 超时后 `import('./local-host.js')`

不要自己引 CDN、不要 `await import('builda-sdk.js')` 当模块用，也不要去碰 `window.__cysjHost`。

---

## 2. 启动顺序（最容易被忽略的一条）

```js
// 正确：第一件事，早于读存档、早于加载素材、早于任何交互
await Builda.runtime.ready()
```

宿主的行为：

- 原生加载遮罩会盖住整个 WebView，直到收到 `ready`。遮罩期间你在页面里画的东西玩家既看不见也点不到。
- 页面加载完成开始计时，**30 秒**内一次宿主调用都没有，游戏按 `ready_timeout` 关闭。
- 本地 `builda dev` 没有遮罩也不会关游戏，所以"本地能跑"不代表真机能启动。

两条路线的实现：

```js
// webgal/builda-boot.js
const sdk = await waitForSdk(1200)
if (sdk?.runtime?.ready) await sdk.runtime.ready()   // ①
await window.__buildaCloud?.restore?.()              // ② 云存档
await import('./assets/index-D9DupsMp.js')           // ③ 引擎
window.__buildaCloud?.startAutoPush?.()              // ④ 自动回写
```

```js
// mini/src/galgame.js
const bridge = await createBridge({ forceLocal: options.forceLocal })
await bridge.ready()                                  // 第一件事
const game = new Game({ bridge, config, mount })
await game.boot()                                     // 之后才读存档、建舞台
```

`ready` 只是"我还活着"的心跳，不读网络、不取身份，所以放在最前面没有代价。

---

## 3. 云存档：`privateKV`

### 3.1 硬约束

| 项 | 限制 | 越界后果 |
|---|---|---|
| key 字符集 | `^[A-Za-z0-9_:-]{1,64}$`，新代码建议只用 `[A-Za-z0-9_-]` | `BAD_KEY`，**不要重试** |
| 单值大小 | ≤ 32 KB | 显式报错，不会静默截断 |
| 单批 key 数 | ≤ 32 | `BATCH_TOO_LARGE`，SDK 不会自动分批 |
| 每玩家每游戏 key 总数 | ≤ 100 | 超出报错 |
| 并发 | last write wins，无版本号 | 不要用它做实时同步 |

值是**字节流**（JS 侧默认 `Uint8Array`），文本要自己编码：

```js
const enc = new TextEncoder()
await Builda.privateKV.set('gal_slot_1', enc.encode(JSON.stringify(save)))
```

mini 的做法（`mini/src/sdk/builda.js`）：

```js
// 写：文本 → UTF-8 字节
async kvSet(key, text) {
  const res = await this.sdk.privateKV.set(key, new TextEncoder().encode(text))
  return res.ok === false ? fail(res.error.code) : ok()
}
// 读：字节 → 文本
async kvGet(key) {
  const res = await this.sdk.privateKV.get(key)
  const raw = res.data            // Uint8Array | string | null
  return ok({ value: decodeValue(raw) })
}
```

### 3.2 分片

单值 32 KB 很容易被存档（尤其是带缩略图的存档）撑破，所以两条路线都分片：

```
gal_slot_1          -> {"__chunked":3,"bytes":70000}
gal_slot_1_p0       -> 前 30000 字节
gal_slot_1_p1       -> 接下来 30000 字节
gal_slot_1_p2       -> 剩余
```

读的时候看到 `__chunked` 就一次 `getMany` 把分片拼回来。切分按 UTF-8 字节走，保证不会把一个汉字劈成两半。

- mini：`mini/src/core/save.js` 的 `_writeRaw` / `_readRaw`，上限 8 片
- WebGAL：`webgal/builda-cloud.js`，上限 58 片（约 1.7 MB），超出就放弃本次上传并 `warn`，宁可留旧存档也不写坏

### 3.3 写入时机

按事件写，不要按帧写：

- mini：`@autosave` 指令、每次选择支之后、玩家手动存档
- WebGAL：桥在"防抖 1.5 s / 每 10 s 定时 / 页面隐藏 / 页面卸载"四个时机导出

真机对写入有频控，高频写会被拒。批量改多个 key 时用 `setMany` 合并成一次。

### 3.4 记住这几条

- **不要**把 `token`、`requestToken()` 拿到的东西写进存档或日志。
- **不要**在 `getMany` 里塞超过 32 个 key，自己分批并逐批 `await`。
- `BAD_KEY`、`200452`、参数非法、配额超限都是确定性错误，改代码，不要重试。
- 平台重置存档只会清 privateKV 里的东西，所以绕过它的数据（自建 localStorage）会留下来，这是不允许自建存档的真正原因。

---

## 4. 音频

```js
// 背景音乐（循环）
await Builda.audio.playBGM('audio/bgm/summer.mp3', { loop: true, volume: 0.6 })
await Builda.audio.stopBGM()

// 音效；同一个 sessionId 会互相打断（语音就用这个）
await Builda.audio.playSFX('audio/sfx/step.ogg', { volume: 0.8 })
await Builda.audio.playSFX('audio/vocal/yuki_01.mp3', { sessionId: 'voice' })

// 演出用的临时压低（不是玩家开关）
await Builda.audio.setMuted(true, 'bgm')
await Builda.audio.setMuted(false, 'bgm')

// 震动（1 轻 / 2 中 / 3 重）
await Builda.audio.vibrate(1)
```

要点：

- **不要**做"点一下才开声音"的遮罩。真机上 `Builda.audio.*` 走宿主原生声道，不受浏览器自动播放策略限制；只有本地 mock 走 `<audio>` 才会被拦。
- **不要**自建音乐/音效开关。平台暂停页里的音量是**跨会话持久**的玩家偏好，`setMuted(false)` 的语义是"撤回我自己的静音请求"，玩家关掉的音乐不会被你打开。
- 路径是 `assets.zip` 里 `audio/**` 的相对路径，不许写死 CDN 域名。
- iOS 不支持 ogg，素材统一 mp3。

---

## 5. 安全区与胶囊

```js
const sa = Builda.runtime.safeArea()          // 同步裸对象 {top,right,bottom,left}，单位 CSS px
const cap = Builda.runtime.capsuleMenuRect()  // {top,right,width,height}，width=0 表示当前没有悬浮胶囊
```

- 背景可以铺满整屏（包括刘海区），**可点的 HUD 必须避开**四边 inset。
- 右上角那块 160×32 是平台的设置/退出胶囊（多人房间里还会多两个按钮），绝对不要把自己的按钮放进去。要放顶部按钮就贴着它左边对齐。
- 视口被缩放时按比例换算：`inset × 视口宽 ÷ 窗口 CSS 宽`。

mini 的做法（`mini/src/render/stage.js` 的 `measure()`）：

```js
root.style.setProperty('--sa-top', `${sa.top}px`)
root.style.setProperty('--capsule-avoid', cap.width ? `${cap.width + cap.right + 12}px` : '0px')
```

WebGAL 侧：舞台是 2560×1440 等比缩放并 letterbox，顶部按钮本来就在安全区内；`builda-cloud.js` 不涉及布局。

---

## 6. 语言

```js
const lang = Builda.runtime.language()  // 裸字符串：'zh' / 'en' / 'ja' / 'es-419' …
```

- 只有裸语言码，没有 `zh-CN`；唯一的区域码是 `es-419`。
- 匹配顺序：精确匹配 → 语言前缀降级（`es-419` → `es`）→ 游戏默认语言。
- 宿主支持运行时切语言，读一次就够，别轮询；场景切换时再读一次能跟上变化。

---

## 7. 生命周期

```js
const off1 = Builda.events.on('appVisibility', ({ visible }) => { /* false=切后台/锁屏 */ })
const off2 = Builda.events.on('pausePanel', ({ visible }) => { /* 平台“已暂停”面板 */ })
```

两路信号**正交**，按"任一为暂停就暂停"合并：

```js
let appVisible = true, panelOpen = false
const paused = () => !appVisible || panelOpen
```

- `visible=false` 时不要写网络、不要弹窗、停掉计时与 BGM。
- 不要自己监听 `document.visibilitychange` 再写一套逻辑（SDK 已经归一化了 host 推送和浏览器回落，并按状态去重）。
- 面板打开时宿主只暂停音频，游戏逻辑还在跑，有计时的玩法必须订阅它。

mini 的实现见 `mini/src/core/engine.js` 的 `_bindLifecycle()` 与 `_syncPauseState()`。

---

## 8. 文本输入

```js
const res = await Builda.input.showInputPanel({
  placeholder: '请输入名字',
  defaultValue: '你',
  maxLength: 8,
})
if (res.ok && res.data.confirmed) name = res.data.text   // 已过敏感词与长度截断
```

- 在 WebView 里自绘输入框拿不到系统输入法（没有候选词、没有光标），必须用平台面板。
- 同一时刻只能开一个，重复调用返回 `BUSY`。
- 返回的文本已经审过、截过，直接用，不要二次提交审核。

mini 的 `@input player_name 请输入名字 8` 就是调这个；本地降级时用自绘面板（`mini/src/sdk/local-host.js` 的 `openLocalInputPanel`）。

---

## 9. 埋点

```js
Builda.trackEvent('choice.pick', { label: 'chapter1', option: 1 })     // 业务动作，按次计数
Builda.logEvent('save.load_failed', '云端存档读失败', { retry: 2 }, 'warn')  // 诊断日志，1 秒内相同会合并
```

- 事件名 1–128 字符，`A-Za-z0-9_.:-`，用点号分层（`ending.good`）。改名等于开新的统计。
- 属性最多 16 个扁平 key，值只能 string/number/boolean；不要塞 token、存档全文、支付信息、聊天文本。
- 客户端预算：突发 60 条，之后 3 条/秒；超了返回 `accepted:false, reason:"rate_limited"`，不会报错。
- 需要按维度统计的值，优先放进**事件名**（`tutorial.step_1`），属性只留细节（`duration_ms`）。

---

## 10. 资源

```js
Builda.assets.url('res/models/car.glb')   // 始终是绝对 URL，每次上传后 base 会变
Builda.assets.baseUrl
```

- 不要写死 CDN 地址。
- `audio/**` 由宿主播放，`res/**` 由游戏自己 fetch。
- 加载失败要有可感知的提示与重试入口，不能白屏干等。

---

## 11. 版本判断

```js
if (Builda.runtime.appVersionAtLeast('1.84.0')) { /* 支持 keepScreenOn */ }
```

不要自己拿 `appVersion()` 字符串比大小（`1.9.0` vs `1.10.0` 会翻车）。没有宿主或版本过老时 `appVersionAtLeast` 一律返回 `false`，按不支持处理即可。

---

## 12. 排错对照表

| 现象 | 原因 | 处理 |
|---|---|---|
| 真机上一进游戏就退出 | 没调 `ready` 或调用太晚 | 放到入口第一行，`await` 掉 |
| 遮罩一直不消 | `ready` 在某个 `await` 之后才执行 | 检查启动链的前置 await |
| 存档读不到 | key 里有 `.`/空格/中文 | 只用 `[A-Za-z0-9_-]` |
| 存档写失败 | 单值超 32 KB | 打开分片（两条路线默认开） |
| 存档丢了 | 只在本地写了 localStorage | 必须走 privateKV |
| 没有声音 | 素材是 ogg 在 iOS | 转 mp3 |
| 按钮点不到 | 压到右上角胶囊区 | 按 `capsuleMenuRect()` 避让 |
| 输入法没候选词 | 自绘输入框 | 用 `showInputPanel` |
| 埋点没数据 | 没在真机跑 / 版本 < 1.87.2 | 真机 + 新版本验证 |
| `UNSUPPORTED_CMD` | 宿主版本不支持该能力 | 按不支持降级，别重试 |
