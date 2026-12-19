# 移动端适配

`webgal/`（官方 WebGAL 4.7.0 运行时 + 创游 Builda 适配）和 `mini/`（自研零依赖引擎）跑在同一个宿主里，屏幕边界、横竖屏、音频格式、字体、调试方式这五件事必须按同一套规则处理。下面所有路径都相对项目根，命令可以直接照抄。

---

## 屏幕与安全区

手机屏幕上不能直接用四边的 0 当边界，原因有三个：

- **刘海 / 挖孔屏**：`top` 是 0，但摄像头会盖住顶部中间 44~50 CSS px，写在上面的标题或返回按钮会被切掉。
- **home indicator / 手势条**：`bottom` 是 0，但底部 34 CSS px 是系统手势区，放在那里的「下一句」「存档」按钮会被上滑手势抢走触摸，或者干脆点不到。
- **平台悬浮胶囊**：创游在**右上角**常驻一个 160×32 的胶囊（关闭 / 更多菜单）。它不是网页 DOM，你无法通过 z-index 盖住它，只能让位。

两个接口都是**同步裸返回**，不返回 Promise，也不需要 `await`：

| 接口 | 返回 | 单位 |
| --- | --- | --- |
| `Builda.runtime.safeArea()` | `{ top, right, bottom, left }` | CSS px |
| `Builda.runtime.capsuleMenuRect()` | `{ top, right, width, height }` | CSS px |

返回值和设备 DPR 无关，不要乘 `devicePixelRatio`；它是 CSS px，直接写进样式即可。

### 原生 JS 取一次，写成 CSS 变量

```js
// 放在布局计算之前调用；没有宿主时保持 0，页面照常渲染
function applyInsets() {
  const root = document.documentElement
  const style = root.style
  let sa = { top: 0, right: 0, bottom: 0, left: 0 }
  let cap = { top: 0, right: 0, width: 0, height: 0 }

  try {
    if (window.Builda && window.Builda.runtime) {
      const r = window.Builda.runtime.safeArea() || {}
      sa = {
        top: Number(r.top) || 0,
        right: Number(r.right) || 0,
        bottom: Number(r.bottom) || 0,
        left: Number(r.left) || 0,
      }
      const c = window.Builda.runtime.capsuleMenuRect() || {}
      cap = {
        top: Number(c.top) || 0,
        right: Number(c.right) || 0,
        width: Number(c.width) || 0,
        height: Number(c.height) || 0,
      }
    }
  } catch (err) {
    console.info('[safe-area] 无宿主，按 0 处理', err && err.message)
  }

  style.setProperty('--sa-top', `${Math.round(sa.top)}px`)
  style.setProperty('--sa-right', `${Math.round(sa.right)}px`)
  style.setProperty('--sa-bottom', `${Math.round(sa.bottom)}px`)
  style.setProperty('--sa-left', `${Math.round(sa.left)}px`)

  style.setProperty('--capsule-w', `${Math.round(cap.width)}px`)
  style.setProperty('--capsule-h', `${Math.round(cap.height)}px`)
  style.setProperty('--capsule-right', `${Math.round(cap.right)}px`)
  style.setProperty('--capsule-top', `${Math.round(cap.top)}px`)
  // 右上角要让出来的总宽度：胶囊本身 + 它到屏幕右缘的距离 + 12px 安全缝
  style.setProperty(
    '--capsule-avoid',
    cap.width > 0 ? `${Math.round(cap.width + cap.right + 12)}px` : '0px',
  )
  root.dataset.capsule = cap.width > 0 ? 'on' : 'off'
}

applyInsets()
// 旋转屏、分屏、软键盘收起都会改变这两块区域，必须重取
window.addEventListener('resize', applyInsets, { passive: true })
window.addEventListener('orientationchange', () => setTimeout(applyInsets, 120), { passive: true })
```

### 用变量排版

```css
:root {
  --sa-top: 0px;
  --sa-bottom: 0px;
  --sa-left: 0px;
  --sa-right: 0px;
  --capsule-avoid: 0px;
}

/* 底部 UI：永远压在 home indicator 之上 */
.hud-bottom {
  margin-bottom: calc(max(14px, var(--sa-bottom)) + 6px);
}

/* 左右内边距：刘海在横屏时会跑到左右两边 */
.hud {
  padding-left: max(16px, calc(var(--sa-left) + 14px));
  padding-right: max(16px, calc(var(--sa-right) + 14px));
}

/* 右上角固定按钮：必须绕开胶囊 */
.top-actions {
  position: fixed;
  top: max(12px, var(--sa-top));
  right: calc(max(12px, var(--sa-right)) + var(--capsule-avoid));
}
```

`mini/` 里这套已经做完了：`mini/src/render/stage.js` 的 `measure()` 每次 resize / orientationchange 都会重新量一遍，把 `--sa-*`、`--capsule-w/h/right/top`、`--capsule-avoid` 写到 `.gal-root` 上，同时在 `data-orientation`、`data-tier`、`data-capsule` 里记下当前状态，样式表直接消费这些变量。自己接新 UI 时**不要重复调 SDK**，读变量就行：

```js
// 这段等价于 mini/index.html 里的启动代码，路径相对 mini/ 页面
import { createGame } from './src/galgame.js'

const game = await createGame({
  mount: '#app',
  configUrl: 'demos/demo/game.json',
  scriptUrl: 'demos/demo/script/main.json',
  showTitle: true,
})
const m = game.stage.getMetrics()
// { width, height, orientation: 'portrait'|'landscape', tier: 'phone'|'tablet',
//   safeArea: {...}, capsule: {...} }
console.log(m.tier, m.safeArea.bottom, m.capsule.width)

// 断点变化时重排（引擎内部已经用它重摆立绘）
const off = game.stage.onResize((metrics) => console.log('resized', metrics.orientation))
```

WebGAL 那条线要注意一件事：`webgal/index.html` 把 `#root` 固定成 2560×1440 再用 `transform: scale()` 缩放到屏幕上，所以 `#root` 内部的 px 不等于屏幕 px，把 `--sa-top` 直接写进 `#root` 里会被缩放系数再乘一次。需要真实物理位置的元素（自建返回键、语言切换、悬浮按钮）挂在 `#root` **外面**的 `position: fixed` 层上，用上面那套变量；WebGAL 自己的控制栏已经在底部留了余量，不要动它。

---

## 横竖屏

### 两个引擎的现状

| | WebGAL（`webgal/`） | mini（`mini/`） |
| --- | --- | --- |
| 舞台 | 固定 2560×1440，`transform: scale()` 适配 | 无固定画布，DOM 流式布局 |
| 声明 | `webgal/manifest.json` 的 `"orientation": "landscape"` | 无声明，横竖屏都吃 |
| 竖屏行为 | Android 走 `rotate(90deg)` 把整个舞台硬转 90°；iOS 分支不旋转，只按窗口宽度缩放 | 重排：立绘 `--char-height: 70%`、`--char-max-w: 84vw`、字号 `clamp(15px, 4.1vw, 18px)` |
| 断点 | 只有「横屏 / 旋转过的竖屏」两态 | `data-tier`：短边 ≥600 算 tablet，否则 phone；`data-orientation`：portrait / landscape |

mini 的断点变量在 `mini/src/styles/galgame.css`：

| 状态 | `--char-height` | `--char-max-w` | 字号 |
| --- | --- | --- | --- |
| 基础（横屏手机） | 88% | 46vw | 16px |
| `[data-orientation="portrait"]` | 70% | 84vw | `clamp(15px, 4.1vw, 18px)` |
| `[data-tier="tablet"]` | 90% | 40vw | 19px |
| `[data-tier="tablet"][data-orientation="portrait"]` | 78% | 40vw | 19px |

### 怎么选

- **手机 + 竖屏** → 用 mini。单手拇指能覆盖对话框，立绘占高 70% 刚好露出上半身，`@input` 拉平台输入框时也不会把整屏顶飞。
- **手机 + 横屏** → 两条都可以。演出素材是 16:9 的（背景、CG、多立绘排位）用 WebGAL 最省事；素材是竖图或不规则的要上 mini。
- **平板** → 横屏优先用 WebGAL（2560×1440 的模板和 UI 都是按横版画的，放大后一像素都不用改）；竖屏优先用 mini，`data-tier="tablet"` 已经给到 19px 字号和 28px 内边距，直接看文档式阅读很舒服。
- **一个游戏只发一个方向**。两种方向都发，等于要维护两套立绘位置和两套 UI 间距，投入产出不成正比。

### 必须横屏时怎么提示

不要指望 `screen.orientation.lock()`：它在创游 WebView 里通常不可用，只有在浏览器全屏 + 允许锁定的环境下才生效。老老实实做一个竖屏遮挡层，让玩家自己转过来：

```html
<div id="rotate-gate" hidden>
  <div class="rotate-gate__icon" aria-hidden="true">⟳</div>
  <p>请把手机横过来</p>
</div>

<style>
  #rotate-gate {
    position: fixed;
    inset: 0;
    z-index: 2147483600;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    background: #08090c;
    color: #f4f0f7;
    font: 16px/1.6 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    padding: max(24px, var(--sa-top, 0px)) 24px max(24px, var(--sa-bottom, 0px));
  }
  #rotate-gate[hidden] { display: none; }
  .rotate-gate__icon { font-size: 44px; opacity: 0.8; }
</style>

<script>
  ;(function () {
    const gate = document.getElementById('rotate-gate')
    const mq = window.matchMedia('(orientation: portrait)')
    const sync = () => {
      gate.hidden = !mq.matches
      // 遮罩出现时把游戏音停掉，避免玩家在竖屏下只听到声音
      if (mq.matches) {
        try {
          window.Builda?.audio?.stopBGM?.()
        } catch (e) {}
      }
    }
    if (mq.addEventListener) mq.addEventListener('change', sync)
    else mq.addListener(sync)
    sync()
  })()
</script>
```

放在 `webgal/index.html` 的 `</body>` 前即可；mini 想强制横屏就把同样的片段放进 `mini/index.html`。

---

## 手势与操作

`mini/src/input/gestures.js` 的判定全部走 pointer events（触摸、笔、鼠标一套代码），阈值是 `SWIPE_MIN = 52`、`TAP_MAX_MOVE = 12`、`LONG_PRESS_MS = 420`。事件目标落在 `button, input, textarea, select, a, .gal-panel, .gal-choices, .gal-toolbar, .gal-local-input, .gal-title-layer, .gal-dialog-layer` 里时手势整体跳过，所以按钮不会被「轻点推进」吃掉。

| 动作 | 判定 | 行为 | 适用引擎 |
| --- | --- | --- | --- |
| 轻点 | 位移 < 12px | 推进对话；正在打字时立即全显（不跳句） | mini |
| 上滑 | dy ≤ −52px | 打开历史记录 | mini |
| 下滑 | dy ≥ 52px | 收起 / 展开 UI（看立绘和 CG） | mini |
| 左滑 | dx ≤ −52px | 打开设置面板 | mini |
| 右滑 | dx ≥ 52px | 打开历史记录 | mini |
| 长按 | 按住 420ms 不动 | 按住快进，松手停；触发时震动 8ms | mini |
| 双指轻点 | 两指同时落下 | 收起 / 展开 UI（不占用单击，连点推进不会误触） | mini |
| Space / Enter / → / PageDown | 键盘 | 推进对话 | mini（平板外接键盘、桌面调试） |
| Esc | 键盘 | 打开设置面板 | mini |
| ↑ | 键盘 | 打开历史记录 | mini |
| h / H | 键盘 | 收起 / 展开 UI | mini |
| 按住 Ctrl | 键盘 | 快进（松开停） | mini |
| 点击屏幕任意处 | — | 引擎自己处理（进游戏 / 推进 / 快进） | WebGAL |
| 底部控制栏 | — | 自动、快进、快存快读、设置 | WebGAL |

mini 刻意**不做**「双击隐藏 UI」：玩家连点跳过对话时太容易误触，收起 UI 只留给下滑和双指。`contextmenu` 被 `preventDefault()` 挡掉了，长按不会弹系统菜单打断快进。

WebGAL 的手势由引擎内部处理，你不要在同一层再挂 `touchstart` 做推进，会和它自己的 click 判定打架；要加自建按钮就放在 `position: fixed` 的安全区层里，并给按钮加 `pointer-events: auto`。

---

## 性能

### DPR 上限

宿主会按机型在启动 URL 上追加 `?dpr=1|2|3`，页面必须在**任何渲染发生之前**把 `devicePixelRatio` 覆写掉——等首帧画完再改就晚了，WebView 已经按物理分辨率分配了渲染内存。`mini/index.html` 里这段是唯一的正确位置（`<head>` 里，模块脚本之前）：

```html
<script>
  ;(function () {
    try {
      var m = (location.search || '').match(/[?&]dpr=(-?[0-9.]+)/)
      if (!m) return
      var cap = parseFloat(m[1])
      if (!(cap > 0)) return
      var real = window.devicePixelRatio || 1
      if (real > cap) {
        Object.defineProperty(window, 'devicePixelRatio', {
          configurable: true,
          get: function () {
            return cap
          },
          set: function () {},
        })
      }
    } catch (e) {}
  })()
</script>
```

关键点：只在真实值大于上限时才覆写；不改 `innerWidth` / `innerHeight`，所以 CSS px 布局完全不受影响，被降的只是栅格化分辨率。3x 屏上 `dpr=2` 大约省 55% 的渲染像素，文字边缘略软，但帧率明显稳。

`webgal/index.html` 目前没有这段。WebGAL 的画布是 Pixi，把 `dpr` 掐掉收益比 mini 更大，需要的话把同样的脚本插到 `webgal/index.html` 的 `<head>` 最前面（必须在 `<script type="module" src="./builda-boot.js">` 之前，因为引擎是在那个模块里 `import` 进来的）。

### 图片预加载

mini 的资源层（`mini/src/core/assets.js`）同一张图只解码一次，`preload()` 返回的 Promise 会缓存：

```js
// 提前把下一章要用的图推下去：preload / preloadMany 收的是拼好的 URL，
// 逻辑名先过 guessUrl 或 resolveUrl
await game.assets.preloadMany([
  game.assets.guessUrl('rooftop', 'bg'),
  game.assets.guessUrl('yuki-blush', 'char'),
])

// 单张，需要探测扩展名时用 resolveUrl（会真的发请求试 webp/png/jpg…）
await game.assets.preload(await game.assets.resolveUrl('classroom', 'bg'))
```

`url` 也可以是完整外链或 `/` 开头的绝对路径，`candidates()` 会原样返回。给逻辑名时按 `game.json` 的 `assets.dirs` + `imageExt` 拼。默认的扩展名探测顺序是 `webp → png → jpg → jpeg → svg`，会逐个发请求——**生产环境在 `game.json` 里写死 `"imageExt": "webp"`**，把探测请求全部省掉：

```json
{ "assets": { "base": "demos/demo/assets/", "imageExt": "webp" } }
```

立绘用 `<img decoding="async">` 异步解码（`stage.js` 里已经设了），换表情时是新图叠上去淡入、旧图淡出，不会出现 `src` 替换那一帧的空白闪烁。

### 手机上不要用的 CSS

| 别用 | 为什么 | 换成 |
| --- | --- | --- |
| 大面积 `backdrop-filter: blur()` | 每帧都要重算背后整层的模糊，中低端安卓直接掉到 20fps | 半透明纯色 + `linear-gradient` 底 |
| 对 `box-shadow` 做动画 | 阴影不参与合成层，逐帧重绘 | 只动 `opacity` / `transform` |
| `filter: blur()` 大半径 | 全图离屏渲染，内存翻倍 | 预先把模糊烘焙进图片 |
| 动画 `width` / `height` / `top` / `left` | 触发 layout，整页重排 | `transform: scale()` / `translate3d()` |
| `100vh` | iOS Safari 的地址栏会吃掉一截，元素被顶出屏幕 | `height: 100%`（`mini/index.html` 的做法）或 `100dvh` |

mini 全部尺寸走 CSS 变量，补间只改 `transform` / `opacity`，一个 rAF 循环驱动所有补间（`mini/src/core/tween.js`），同时跑立绘淡入 + 背景交叉 + 对话框滑动也只占一个帧回调。

### 低端机降级

`mini/index.html` 用核数和内存做一次粗判：

```js
const cores = navigator.hardwareConcurrency || 4
const mem = navigator.deviceMemory || 4
if (cores <= 4 && mem <= 4) document.documentElement.classList.add('gal-lite')
```

真正生效的类名是**引擎加在舞台根节点上的那个**：`game.stage.root` 上的 `is-lite`（`mini/index.html` 创建完游戏后补的一行）。HTML 根节点上的 `gal-lite` 只是页面自己的标记位，CSS 里没有它。

```js
const game = await createGame({ mount: '#app', configUrl: 'demos/demo/game.json', showTitle: true })
if (document.documentElement.classList.contains('gal-lite')) {
  game.stage.root.classList.add('is-lite')
}
```

`mini/src/styles/galgame.css` 里对应的规则：

```css
.gal-root.is-lite .gal-dialogue,
.gal-root.is-lite .gal-choice,
.gal-root.is-lite .gal-tool,
.gal-root.is-lite .gal-panel {
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.gal-root.is-lite .gal-bg,
.gal-root.is-lite .gal-char-img {
  filter: none;
}
```

自己在手机上跑真机时，可以直接给 `.gal-root` 加 `is-lite` 对比两种观感，不用改代码。

---

## 音频

**iOS / Safari 不支持 ogg。** 只要目标里有 iPhone，音频必须是 mp3（或 m4a/aac）。这一条在两条路线上都要守：

WebGAL 侧，`webgal/game/` 下的 BGM 和音效都放 mp3，剧本里按文件名引用：

```text
bgm:summer.mp3 -volume=60 -enter=1500;
playEffect:step.mp3;
```

mini 侧，剧本写逻辑名，`audio/` 前缀和 `.mp3` 后缀由 `AssetResolver.audioPath()` 补：

```text
@bgm bgm/summer
@bgm bgm/amber 0.6
@sfx sfx/step
@bgmstop
```

拼出来的路径是 `audio/bgm/summer.mp3`、`audio/sfx/step.mp3`。**显式带扩展名就不会被补后缀**，所以不要写 `@bgm bgm/summer.ogg`（会原样去要 ogg，在 iOS 上哑掉）。示例素材与剧本都已经是 mp3；自己换素材时如果手上只有 ogg，转一下：

```bash
for f in 你的素材/*.ogg; do
  ffmpeg -hide_banner -loglevel error -y -i "$f" -codec:a libmp3lame -qscale:a 4 "${f%.ogg}.mp3"
done
```

播放通道：真机上 `AudioManager` 全部走 `Builda.audio.playBGM` / `playSFX`，也就是宿主原生声道，**不受浏览器自动播放策略约束**，不需要「点一下才能出声」的遮罩；普通浏览器里 `LocalHost` 降级成 `HTMLAudio`，这时才需要一次用户交互解锁。语音用 `sessionId: 'voice'` 复用同一个通道，保证「同时只有一句语音」；`stopVoice()` 是靠往同一个 session 推空音频打断的。

**不要自己做音乐 / 音效开关。** 平台的暂停页统一管理音量与静音，游戏里再放一个开关会和它对不上。桥接层只留了演出用的 `setMuted(group)`（临时压低 BGM），不是给玩家点的。

切前后台和暂停页时，`Game._syncPauseState()` 会 `stopBgm()` / `resume()`，`appVisibility` 与 `pausePanel` 两路信号只要有一路是「不可见 / 已暂停」，`get paused` 就为 `true`，打字机也会停：

```js
// 游戏实例上直接读
console.log(game.paused) // true 表示两路信号里至少一路要求暂停
```

---

## 字体

WebGAL 发行版自带中文字体（资源圆体 / 思源宋体），光字体文件就有 37MB，手机上首次打开要等它下完才不闪字。本项目已经把这部分去掉了：`webgal/assets/index-D7I98d3d.css` 末尾的三条 `@font-face` 被改成只用系统字体：

```css
@font-face{font-family:资源圆体;src:local("PingFang SC"),local("Noto Sans CJK SC"),local("Source Han Sans SC"),local("Microsoft YaHei"),local("Heiti SC")}
@font-face{font-family:思源宋体;src:local("Songti SC"),local("Noto Serif CJK SC"),local("Source Han Serif SC"),local("SimSun"),serif}
@font-face{font-family:WebgalUI;src:local("PingFang SC"),local("Noto Sans CJK SC"),local("Microsoft YaHei"),local("Roboto")}
```

`src` 里只有 `local()`，字体族名不变，所以 WebGAL 自己的样式（`font-family: 资源圆体, serif` 这类）一行都不用改，落到系统字体上。

### 加回官方字体

1. 把字体文件放进 `webgal/assets/fonts/`（建议 woff2；整套 ttf 是 37MB 的量级，一次冷启动会明显变慢，woff2 通常能压到几 MB 级）。
2. 把 `src` 改成「系统字体优先、自带字体兜底」，不给 `local()` 匹配不上的机型留空档：

```css
@font-face {
  font-family: 资源圆体;
  src: local("PingFang SC"), local("Noto Sans CJK SC"), url("./fonts/ResourceHanRoundedCN-Bold.woff2") format("woff2");
  font-display: swap;
}

@font-face {
  font-family: 思源宋体;
  src: local("Songti SC"), local("Noto Serif CJK SC"), url("./fonts/SourceHanSerifCN-Regular.woff2") format("woff2");
  font-display: swap;
}
```

3. `font-display: swap` 必须留：字体没下完时先用系统字体渲染，到了再换，避免首屏出现一段空白文字。
4. 只要某一个界面用官方字形（比如标题 logo），就用子集字体单独挂一个 `font-family`，别让整包字体影响正文首屏。

---

## 真机调试

### 局域网访问

仓库自带零依赖静态服务器，启动时会把局域网地址打出来：

```bash
# 服务项目根，mini 在 http://<LAN_IP>:5173/mini/
node tools/serve.mjs

# 只服务 webgal，端口 5174
node tools/serve.mjs 5174 webgal
```

手机连同一个 Wi-Fi，浏览器打开 `http://192.168.x.x:5174/` 即可。更完整的本地预览与联调流程见 [快速上手](quickstart.md)。两个坑：

- 走 http 局域网地址时 `window.isSecureContext` 是 `false`，`webgal/index.html` 里那段注册 Service Worker 的逻辑会直接 `return`，所以**改了文件刷新就生效**，不会出现「改了没反应、其实读到的是 SW 缓存」。
- `tools/serve.mjs` 已经给所有响应加了 `cache-control: no-cache` 和 `access-control-allow-origin: *`，跨端口联调不用再开代理。

### Android Chrome 远程调试

```bash
adb devices            # 确认设备已授权
# 手机 Chrome 打开 http://<LAN_IP>:5174/ ，电脑 Chrome 访问
# chrome://inspect → 找到页面 → inspect
```

- 手机端要先在「开发者选项」里打开 USB 调试。
- 创游 App 的 WebView 是别人的壳，`setWebContentsDebuggingEnabled` 是否开启不由我们控制，走 `chrome://inspect` 不一定能抓到；要调创游内的真实表现，优先用 `builda dev` 的本地测试壳。
- 用 `chrome://inspect` 的 Screencast 面板能直接在电脑上点手机屏幕，配合 Console 抓 `[galgame]` / `[builda-boot]` 前缀的日志最快。

### iOS 的四个坑

1. **`100vh` 不等于可视高度**。Safari 的地址栏会吃掉一截，`height: 100vh` 的元素底部会被裁掉。用 `height: 100%`（`html, body { height: 100% }`，`mini/index.html` 就是这么写的）或 `100dvh`。
2. **软键盘会改 `innerHeight`**。`@input` 拉起平台输入面板、或本地降级里那个自绘输入框聚焦时，`resize` 会连着触发好几次。`mini/src/render/stage.js` 的处理是：宽度没变就只重算 CSS 变量、不回调 `onResize`，避免立绘跟着抖一下。
3. **文本选中和长按菜单**。必须给游戏根节点加 `-webkit-user-select: none; user-select: none;` 和 `-webkit-tap-highlight-color: transparent;`，否则长按快进会选中文字、弹出「拷贝 / 查询」菜单。`mini` 的 `.gal-root` 已经加了；WebGAL 侧 `webgal/assets/index-D7I98d3d.css` 的 `body` 规则里也有 `user-select: none`。
4. **`touch-action`**。`mini` 的 `.gal-root` 上是 `touch-action: none`，禁掉双指缩放和页面回弹；如果你在同一个页面里要放可以滚动的历史面板，记得在面板上单独写回 `touch-action: pan-y`。

---

## 上线前移动端检查清单

- [ ] `Builda.runtime.ready()` 是游戏启动的第一件事（宿主 30 秒收不到就关游戏），`mini` 里在 `createGame()` 内、读配置之前；`webgal` 里在 `builda-boot.js` 的 `main()` 第 1 步。
- [ ] 所有落盘只走 `privateKV`，key 只含 `[A-Za-z0-9_-]`，长度 ≤64。
- [ ] 单值 ≤32KB、单批 ≤32 个 key、每玩家每游戏 ≤100 个 key（存档槽位 11 个 + `_meta` + `_seen` + 分片，靠 `listSlots()` 的批量读而不是逐个 `get`）。
- [ ] 底部 UI 避开了 `safeArea().bottom`，左右避开了 `left/right`（横屏刘海在侧面）。
- [ ] 右上角 160×32 的胶囊区域里没有任何可点元素；`--capsule-avoid` 算的是 `width + right + 12`。
- [ ] 旋转屏、分屏尺寸变化后重新取了 `safeArea()` 与 `capsuleMenuRect()`，立绘按新断点重排了。
- [ ] `?dpr=N` 的覆写脚本在任何渲染之前执行，且只在 `real > cap` 时才覆写。
- [ ] 音频全部是 mp3，iPhone Safari 上 BGM / 音效 / 语音都能出声，`@bgm` 没有留 ogg 后缀的引用。
- [ ] 游戏里没有自建的音乐 / 音效开关，音量统一交给平台暂停页。
- [ ] 所有文本输入走 `Builda.input.showInputPanel()`，没有用 `window.prompt`（移动端会被静默拦截）。
- [ ] `appVisibility` 与 `pausePanel` 两路信号都会停 BGM、停打字机、锁自动播放；恢复时 BGM 能续上。
- [ ] 低端机 `is-lite` 生效：对话框、选项、按钮、面板的 `backdrop-filter` 关掉了，背景和立绘的 `filter` 也关掉了。
- [ ] 首屏用了 `font-display: swap`，字体没下完时不会出现空白文字。
- [ ] 手机竖屏 / 手机横屏 / 平板横屏三种尺寸各真机走一遍，没有文字被挖孔切、没有按钮被手势条挡。
- [ ] 存档写入失败时有 toast 提示，不会白屏；`TOO_LARGE`（分片超上限）有兜底。
- [ ] 长按不弹系统菜单，手势在按钮 / 面板 / 输入框上不误触。

---

## 低版本 WebView 兼容（mini 路线）

现象：在新版 Chrome 里正常，但在系统 WebView / X5 内核比较旧（Chrome 80 一档）的机型上，
对话框看起来是「透明的」——文字浮在背景上，没有深色底板；或者按钮挤成一团。

原因不在底色没写，而是旧内核不认这些写法：

| 写法 | 最低 Chrome | 旧内核的表现 |
|---|---|---|
| `inset: 0` | 87 | 整条定位失效，元素塌掉 |
| flex `gap` | 84 | 间距为 0，工具栏和按钮挤在一起 |
| `backdrop-filter` | 76（带前缀 76，无前缀 76+） | 底色和模糊全丢（旧 X5 上最容易看到「透明对话框」） |
| `:focus-visible` | 86 | 写在逗号选择器列表里时，**整条规则**被丢弃 |
| `min() / max() / clamp()` | 79 | 声明整条失效 |
| `?.` 和 `??`（JS） | 80 | 脚本直接语法错误、白屏 |

### mini 已经改掉的写法

- 全部 `inset` 展开成 `top/right/bottom/left`（17 处）
- 全部 flex `gap` 改成相邻子项的 `margin`（24 处）；grid 用 `grid-gap`（兼容写法）
- `backdrop-filter` 从基础样式里拿掉，统一放进
  `@supports (backdrop-filter: blur(2px)) or (-webkit-backdrop-filter: blur(2px))`
  块里；同时把基础底色提高到近乎不透明：
  - 对话框 `rgba(24,25,33,.94) → rgba(12,13,18,.97)`
  - 选项 `rgba(20,21,28,.94)`、工具栏按钮 `.84`、面板遮罩 `.80`
  所以**没有模糊时照样是一块清晰的深色底板**——模拟不支持 backdrop-filter 时的实际效果见 `docs/screenshots/mini-no-backdrop.png`
- `min()/max()/clamp()`：字号写「固定 px + 下一行 clamp」渐进覆盖；
  `width: min(…)` 改成 `width + max-width`；安全区派生的内边距（`--ui-pad-x / --ui-pad-right / --dialogue-bottom`）
  改由 `mini/src/render/stage.js` 的 `measure()` 用 JS 算好写入 CSS 变量，CSS 只留固定默认值
- `:focus-visible` 从合并选择器里拆成独立规则；`place-items` 改成 `align-items + justify-items`
- 立绘尺寸：高度 `calc(var(--char-height) * 1vh)`，宽度 = 高度 × 图片真实宽高比
  （`--char-ratio`，图片 `load` 后由 JS 写入）。绝对定位 + `left:50%` 的 shrink-to-fit 会把立绘在竖屏压成
  215px 宽的小图、被对话框挡得只剩头顶，这个模型把竖屏也修好了（`--char-height: 58`）
- `mini/src/sdk/builda.js` 的宿主探测等待从 4 s 缩到 1.5 s，本地无宿主时首屏不用干等

### 兼容范围

| 环境 | 能不能跑 | 说明 |
|---|---|---|
| Chrome / WebView ≥ 84 | 完整 | 有毛玻璃、flex gap |
| Chrome / WebView 80–83 | 完整（无毛玻璃） | 对话框为不透明深色底，其它一致 |
| Chrome / WebView 61–79 | 需转译 JS | `?.`、`??` 会让旧内核报语法错误；用 esbuild 一次性转译即可（见下） |
| 内置 X5 / QQ 浏览器极速内核 | 按内核版本对照 | 同上三档 |
| WebGAL 路线 | Chrome 90+ 建议 | React 18 + PixiJS + WebGL2，低版本设备请用 mini 路线 |

如果目标机型低于 Chrome 80，在发布前加一步esbuild（只对 `mini/src` 做，不改源码）：

```bash
npx esbuild mini/src/galgame.js --bundle --format=esm --target=chrome61 --outfile=mini/legacy/galgame.js
# 把 legacy/galgame.js 连同 index.html 一起发，src/ 可不带
```

### 怎么验证

1. 在 DevTools 里把 `galgame.css` 的 `@supports … { … backdrop-filter … }` 整块删掉，刷新：
   对话框应仍是一块清晰的深色底板（与截图里的观感一致）。
2. 用 `CSS.supports` 逐条自查：

   ```js
   CSS.supports('inset', '0')      // 现代为 true；旧内核 false —— 我们的 CSS 已经不依赖它
   CSS.supports('backdrop-filter', 'blur(1px)')
   ```
3. 手机上用「桌面版站点」关掉，或者直接在目标旧设备的内置浏览器里打开
   `http://<电脑IP>:5173/`（mini 路线）。

上线前清单追加两条：

- [ ] 在目标最低版本的 WebView 上打开，对话框有深色底板、选项不挤在一起
- [ ] 竖屏下立绘的脸和上身露在对话框上方（不是只剩头顶）
