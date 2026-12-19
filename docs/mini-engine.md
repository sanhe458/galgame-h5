# 轻量引擎（mini）

`mini/` 是这个项目里自研的零依赖视觉小说引擎：没有 npm 依赖、没有构建步骤、没有 canvas 框架，纯 DOM + CSS 渲染，入口就是 `mini/src/galgame.js` 一个 ES 模块。

---

## 定位

- **零依赖**：`mini/src` 下 19 个 `.js` + 1 个 `.css`，`import` 关系全在目录内部，不引 Pixi、不引 React、不引任何 polyfill。整个 `mini/src` 源码 245KB（JS 约 154KB、CSS 约 25KB），gzip 后 JS 43KB、CSS 5.8KB，再 minify 能压进 40KB 以内。
- **纯 DOM/CSS**：舞台是 div 层叠（背景层 / 立绘层 / 特效层 / UI 层 / 标题层 / 弹窗层），补间只改 `transform` 和 `opacity`，一个 rAF 循环驱动所有动画。中英日混排、标点挤压、自动换行全部交给浏览器排版引擎。
- **顺序执行 + 语句级回放**：剧本编译成线性指令表，运行时就是一根指针往下走，存档只存一个 `pc`，读档把视觉状态一次摆好再从那句继续，不需要序列化语法树。
- **适合**：包体敏感（创游资源包、小游戏渠道）、只需要基础对话 / 分支 / 立绘 / BGM 的项目、想完全掌控 UI 外观的项目。
- **不适合**：需要 Spine / Live2D、复杂 Pixi 特效、多套成品 UI 模板、流程图与鉴赏模式的项目——那些直接上 `webgal/`。

### 与 WebGAL 的取舍

| 维度 | `webgal/`（WebGAL 4.7.0） | `mini/` |
| --- | --- | --- |
| 体积 | 引擎 `webgal/assets` 2.0MB，示例素材 `webgal/game` 1.9MB | 源码 245KB，无外部依赖 |
| 渲染 | Pixi + React，舞台固定 2560×1440 再 `transform: scale()` | DOM + CSS，流式布局，天然响应式 |
| 剧本 | WebGAL 脚本（`changeBg:school_gate.png -next;`、`雪乃:台词;`） | `.gal` DSL（`@bg school_gate fade 0.6`、`yuki: 台词`） |
| 演出 | Spine、Live2D（需自备许可）、Pixi 特效、视频、全屏演出 | 立绘淡入 / 背景四种转场 / 震屏 / 闪白 / 章节卡 / toast |
| UI | `webgal/game/template/screens/*` 多套模板（title、save、options、textbox…） | 一套，`.gal-root` 上覆盖 CSS 变量换肤 |
| 存档 | localforage（IndexedDB），由 `webgal/builda-cloud.js` 整库搬进 `privateKV` | 直写 `privateKV`，见下文「存档」 |
| 上手 | 要理解 WebGAL 脚本与模板体系 | 读完本文档就能改，源码即文档 |
| 典型选择 | 素材是 16:9、演出复杂、要生态 | 包体敏感、只要基础对话分支、要自己的美术风格 |

两条路线共用同一套宿主约束（`ready()`、`privateKV`、安全区、胶囊、生命周期），差异只在表现层，所以同一个项目可以先用 mini 出可玩版本，再迁到 WebGAL 做完整演出。

---

## 剧本 DSL

解析器在 `mini/src/core/parser.js`，分两个阶段：行扫描成语句树（`if` 用栈维护嵌套），再展平成线性指令，`if/elif/else` 提前编译成 `jumpifnot` + `jump`。

本节是 mini 侧的完整命令表与语义；两套剧本格式（WebGAL `*.txt` 与 mini `*.gal`）的逐条对照和报错排查表见 [剧本语法](scripting.md)。

### 命令表

| 指令 | 语法示例 | 说明 |
| --- | --- | --- |
| `@label` | `@label start` | 定义跳转锚点。同名重复定义会报错。 |
| `@jump` | `@jump roof_together` | 无条件跳转。别名 `@goto`。 |
| `@call` | `@call common_fade` | 把下一条指令位置压进调用栈后跳转，配合 `@return`。 |
| `@return` | `@return` | 从调用栈弹回。栈空时等同于结束剧本。 |
| `@if` | `@if trust >= 3` | 条件分支开始。条件走安全表达式求值，未定义变量按 0。 |
| `@elif` | `@elif trust == 2` | 上一个 `@if` 的 else-if 分支，不能写在 `@else` 之后。 |
| `@else` | `@else` | 兜底分支。 |
| `@endif` | `@endif` | 结束分支块，漏写会报「@if 没有对应的 @endif」。 |
| `@set` | `@set trust = trust + 2` | 赋值，支持 `=` `+=` `-=` `*=` `/=`。变量名允许中文。`+=` 遇到字符串是拼接。 |
| `@say` | `@say yuki 我带你去教室吧。` | 显式写角色 id 的台词。带空格的台词用引号：`@say yuki "带 空格 的台词"`。 |
| `@bg` | `@bg classroom fade 0.5` | 背景。第二参是转场名，第三参是秒数（默认 `fade` / 0.4）。 |
| `@char` | `@char yuki smile center fade 0.4` | 显示立绘。参数任意顺序：表情名、位置、转场、秒数、缩放（`x1.2`）。 |
| `@hide` | `@hide yuki fade 0.3` | 收起一个立绘；`@hide *` 收起全部。 |
| `@clear` | `@clear` | 立即清空所有立绘，不播动画、不等待。 |
| `@bgm` | `@bgm bgm/summer 0.8` | 播放 BGM。同一首重复调用不会重启；第二参是音量。 |
| `@bgmstop` | `@bgmstop` | 停止 BGM。别名 `@stopbgm`。 |
| `@sfx` | `@sfx sfx/step` | 播放音效，第二参音量。别名 `@se`。 |
| `@voice` | `@voice voice/yuki_001` | 播放语音，走独立的 `voice` session，新语音会打断旧的。 |
| `@voicestop` | `@voicestop` | 打断语音通道。别名 `@stopvoice`。 |
| `@wait` | `@wait 0.4` | 等待若干秒（可小数），期间不响应推进。 |
| `@waitclick` | `@waitclick` | 只等一次点击，不显示台词（用于空镜、特效停顿）。 |
| `@choice` | `@choice 要一起上天台吗？` | 选择支，后面紧跟 `- ` 行。见下方「选项行」。 |
| `@shake` | `@shake 1 0.3` | 震屏，第一参强度（内部 ×6 并钳到 1~20px），第二参秒数。 |
| `@flash` | `@flash #ffe6a8 0.4` | 闪白 / 闪色，第一参以 `#`/`rgb`/`hsl` 开头才算颜色，否则只写一个数当秒数。 |
| `@input` | `@input player_name 请输入你的名字 8` | 拉平台原生输入框写进变量。`变量名 [上限] [提示文字]`，上限 1~32，默认 12。 |
| `@chapter` | `@chapter 序章 · 蝉鸣之前` | 章节卡（1.6 秒）+ 触发 `onChapter` 回调 + 自动存档。 |
| `@toast` | `@toast 已保存` | 右下角飘一条提示，1.8 秒后自动消失。 |
| `@track` | `@track ending.good trust=trust` | 埋点，`名字 key=value ...`。桥接层失败也不阻断剧情。 |
| `@hideui` | `@hideui` | 收起全部 UI（对话框 + 快捷栏），用于纯画面演出。 |
| `@showui` | `@showui` | 恢复 UI。 |
| `@autosave` | `@autosave` | 写一次自动存档槽（`auto`）。 |
| `@end` | `@end` | 结束剧本，触发 `onEnd`。别名 `@stop`、`@finish`。 |

补充别名：`@goto`→`@jump`、`@stop`/`@finish`→`@end`、`@charhide`→`@hide`、`@stopbgm`→`@bgmstop`、`@stopvoice`→`@voicestop`、`@se`→`@sfx`。

### 台词与旁白

不以 `@` 开头的行有三种：

```gal
yuki: 啊，找到了。你就是今天转来的那位吧？
夏天的尾巴黏在皮肤上，蝉声像一层薄薄的网。
@say ren 我先去占位子。
```

- `id: 台词` 是简写，**id 必须是 ASCII**（`^[A-Za-z_][A-Za-z0-9_]{0,31}$`），显示名由 `game.json` 的 `characters.<id>.name` 决定。写 `雪乃: 台词` 不会被识别成台词行，会整行当成旁白。
- 不带冒号的整行是旁白。
- `#` 和 `//` 开头的行是注释，可以写在选择支中间。

### 选项行

```gal
@choice 要一起上天台吗？
- 「好啊，一起去。」 -> roof_together {set trust = trust + 2}
- 「我想先整理一下东西。」 -> stay_classroom
- 「你平时都一个人去？」 -> ask_alone [if met_ren >= 1]
```

一行的结构是 `- 文字 -> 目标标签 [if 条件] {set 赋值}`，`-`/`*`/`+` 都行，后缀顺序固定：先 `[if]`，再 `{set}`。条件不满足的选项直接不显示；所有选项都不满足时会警告并跳到第一个选项的标签。`{set}` 支持 `=` `+=` `-=` `*=` `/=`。

### 立绘位置与转场

```gal
@char yuki normal farleft
@char ren smile right x1.15
@hide ren dissolve 0.4
```

位置：`farleft` `left` `center`（别名 `middle`） `right` `farright`。竖屏时内部换成收窄的一套百分比（`POSITION_X_PORTRAIT`），避免两个立绘压脸。

转场名：`none` `fade` `dissolve` `slide` `slideleft` `slideright` `up` `down` `zoom` `blur`。**名字都能写、都能通过校验**，但 `stage.js` 只对 `none` / `fade` / `slide`+`slideleft` / `zoom`+`blur` 有独立实现，`dissolve`、`slideright`、`up`、`down` 会走默认的交叉淡入——想要侧滑就用 `slideleft`。

### 内联标记

台词、toast 里可以夹标记：

```gal
yuki: 我叫雪乃，{w=260}三年级。{p}……名字，可以告诉我吗？
yuki: 好久不见，{v=player_name}。
```

| 标记 | 含义 |
| --- | --- |
| `{w=300}` / `{w=0.3s}` / `{wait=300}` | 停在当前位置 300 毫秒。**没写单位且数字 <10 时按秒算**：`{w=3}` 是 3 秒不是 3 毫秒。 |
| `{p}` / `{pause}` | 停在这里，等玩家点一下再继续打字。 |
| `{v=变量名}` | 插入变量值，变量不存在时替换成空串。 |
| `{{` / `}}` | 转义成字面量的花括号。 |
| `\{` | 转义花括号，不参与标记解析。 |

不认识的标记原样显示（方便作者看到自己写错了），连续的空标记会合并（`{p}` 优先于 `{w}`）。

---

## JS API

### createGame(options)

入口是 `mini/src/galgame.js` 的 `createGame()`，返回 `Promise<Game>`。下面几段脚本按 `mini/index.html` 的位置写，路径相对 `mini/`——`configUrl` 之类是 `fetch` 的地址，跟着页面走，跟源码文件在哪无关。启动顺序是硬要求：建桥接 → `bridge.ready()` → 读配置 → 建 Game 并 `boot()` → 加载剧本 → 按 `showTitle / autoStart` 决定进标题还是直接开跑。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `mount` | `HTMLElement \| string` | 挂载点，选择器字符串也行；省略时退回 `#app`，再退回 `body`。 |
| `config` | `object` | 直接给配置对象，优先于 `configUrl`。 |
| `configUrl` | `string` | 配置 JSON 地址，`fetch` 时带 `cache: 'no-cache'`。 |
| `script` | `object` | 已编译的剧本 IR（`{ commands, labels, meta }`），优先于 `scriptUrl`。 |
| `scriptUrl` | `string` | 编译产物 `.json` 的地址。 |
| `scriptSource` | `string` | 直接喂 `.gal` 源码，内部调 `parse()`。 |
| `autoStart` | `boolean` | 默认 `true`；传 `false` 就只建实例不启动剧情。 |
| `startLabel` | `string` | 直接启动时从哪个标签开始，默认 `'start'`。 |
| `showTitle` | `boolean` | `true` 时先显示标题画面（开始 / 继续 / 设置）。 |
| `resume` | `boolean` | 不显示标题时，先尝试 `continueFromLast()`，没有存档才从头开始。**JSDoc 里没列这个参数，是 `createGame` 实现里直接读的（`options.resume`）。** |
| `forceLocal` | `boolean` | 强制走 `LocalHost`（localStorage + HTMLAudio），不看有没有宿主。 |
| `onError` | `(err) => void` | 剧本执行期异常回调，默认 `console.error`。 |
| `onEnd` | `() => void` | 剧本跑完（`@end` 或指针走到底）时触发。 |
| `onChapter` | `(title) => void` | `@chapter` 触发，参数是章节标题。 |

注意 `createGame` 里启动剧情时用的是 `game.start(...).catch(...)`，**没有** `await`——因为 `start()` 返回的是「整部剧跑完」的 Promise，`await` 会让 `createGame` 一直挂到结局。

```js
import { createGame, parse, showError } from './mini/src/galgame.js'

try {
  const game = await createGame({
    mount: '#app',
    configUrl: 'demos/demo/game.json',
    scriptUrl: 'demos/demo/script/main.json',
    showTitle: true,
    onChapter: (title) => console.log('进入章节', title),
    onEnd: () => console.log('剧本结束'),
    onError: (err) => console.error('[galgame]', err),
  })
  window.__game = game
} catch (err) {
  showError('#app', err)
}
```

只吃源码、不编译也能跑：

```js
const game = await createGame({
  mount: '#app',
  configUrl: 'demos/demo/game.json',
  scriptSource: `@label start
@bg classroom fade 0.4
yuki: 直接跑源码，不用先编译。
@end`,
})
```

### Game 实例

| 成员 | 说明 |
| --- | --- |
| `boot()` | 建 `store` / `assets` / `stage` / `textbox` / `choices` / `audio` / `state` / `menu` / `title` / `gestures`，挂生命周期与 resize。`createGame` 已经调过，自己 new `Game` 才需要手动调。 |
| `loadScript(ir)` | 吃 `parse()` 的产物，初始化 `pc`。 |
| `start(label = 'start')` | 从标签开始跑，返回**整部剧跑完**才 resolve 的 Promise。 |
| `advance()` | 推进：正在打字就立即全显，打完就下一句，`@waitclick` 就放行。标题/选项面板打开时无效。 |
| `setAuto(enabled)` | 自动播放开关，打开时自动关掉快进。 |
| `setSkip(enabled)` | 快进开关，打开时自动关掉自动播放。开了 `skipReadOnly` 时遇到未读内容会自己停下并 toast 提示。 |
| `showTitle()` | 显示标题画面（会先关对话、关 UI、清工具栏状态）。 |
| `hideTitle()` | 收起标题层，恢复 UI。 |
| `startFromTitle(label)` | 新游戏：重置变量、调用栈、历史、计时，保留已读记录。 |
| `continueFromTitle()` | 读上次的槽位，没有存档就退回新游戏。 |
| `quitToTitle()` | 中止当前循环（`runId` 自增让旧循环退出）、清对话、关面板、取消动画、清背景立绘，回标题。 |
| `saveToSlot(slot)` | 手动存到 `'1'`~`'9'`。选项面板开着时返回 `BUSY`。返回 `{ ok, data }` 或 `{ ok: false, error: { code, message } }`。 |
| `saveAuto()` | 写 `auto` 槽，`@chapter` / `@autosave` / 选项选完都会自动调。 |
| `loadFromSlot(slot)` | 读槽位并 `restore()`；槽位空时返回 `{ ok: false, error: { code: 'EMPTY' } }`。 |
| `restore(record)` | 直接按存档记录摆好视觉状态并从 `pc` 继续。**不会**重建对象，也不 await 剧情 Promise。 |
| `continueFromLast()` | 按 `meta.lastSlot` 恢复，成功返回 `true`。 |
| `snapshot(extra)` | 生成存档用的快照（`pc`、`bg`、立绘数组、`bgm`、`playTime`…）。 |
| `startPlayTimer()` | 开始 1 秒一跳的游玩计时，`createGame` 已经启动过。 |

常用属性：`script`、`pc`、`flags.{auto,skip}`、`lifecycle.{appVisible,pausePanel}`、`paused`（两路信号任一为暂停即 `true`）、`state`（变量 / 已读 / 历史）、`stage`、`textbox`、`choices`、`audio`、`menu`、`title`、`gestures`、`store`、`assets`、`meta`、`settings`、`config`。

```js
// 存档、读档、快进、自动
await game.saveToSlot('3')
await game.loadFromSlot('3')
game.setAuto(true)
game.setSkip(false)

// 读变量与历史
console.log(game.state.vars.trust)
console.log(game.state.history.slice(-3))

// 暂停状态（appVisibility 与 pausePanel 任一为暂停就是 true）
console.log(game.paused)
```

### 事件回调

只有三个构造参数是回调，其余状态靠读实例属性或订阅 `stage.onResize`：

- `onError(err)`：`exec` 里抛出的异常，交给它之后主循环停下（`_running = false`），不会继续往下跑。
- `onEnd()`：指针走到末尾、或执行到 `@end`。
- `onChapter(title)`：`@chapter` 打出章节卡之后、自动存档之前触发。

---

## 配置

配置文件是 `game.json`，`createGame` 用 `configUrl` 读它。字段全部可选，缺的走默认值。

```json
{
  "title": "琥珀之夏",
  "version": "0.1.0",
  "savePrefix": "gal",
  "theme": "default",
  "assets": {
    "base": "demos/demo/assets/",
    "imageExt": "svg",
    "dirs": {
      "bg": "res/img/bg/",
      "char": "res/img/char/",
      "ui": "res/img/ui/",
      "cg": "res/img/cg/",
      "audio": "audio/"
    }
  },
  "initialVars": {
    "trust": 0,
    "player_name": "你",
    "met_ren": 0
  },
  "characters": {
    "yuki": {
      "name": "雪乃",
      "color": "#ffd0e2",
      "sprites": {
        "normal": "yuki-normal",
        "smile": "yuki-smile",
        "blush": "yuki-blush",
        "sad": "yuki-sad"
      }
    },
    "ren": {
      "name": "莲",
      "color": "#a9d6ff",
      "sprites": { "normal": "ren-normal", "smile": "ren-smile", "serious": "ren-serious" }
    }
  },
  "titleScreen": {
    "kicker": "VISUAL NOVEL",
    "title": "琥珀之夏",
    "subtitle": "A SUMMER SEALED IN AMBER",
    "background": "rooftop",
    "footer": "galgame-h5 · 手机 / 平板 · 创游 Builda 适配"
  }
}
```

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `title` | — | 游戏名。章节卡的副标题、标题画面的兜底文字、错误面板都可能用到。 |
| `version` | `'0.1.0'` | 标题画面右下角版本号，`titleScreen.version` 不给时用它。 |
| `savePrefix` | `'gal'` | 存档 key 前缀，最终 key 是 `gal_slot_1`、`gal_meta`、`gal_seen`。改成 `xx` 就是 `xx_slot_1`。同一账号下多部游戏必须换前缀，否则会撞 key、超 100 个 key 的上限。 |
| `theme` | `'default'` | 写到 `.gal-root` 的 `data-theme` 上，配合 CSS 变量换肤。 |
| `assets.base` | `'assets/'` | 资源根。真机上会去掉开头的 `assets/` 再交给 `Builda.assets.url()`（CDN 地址每次上传都变，绝不能写死）。 |
| `assets.imageExt` | 不设时探测 `webp→png→jpg→jpeg→svg` | 写死一个扩展名就只拼一条候选，省掉探测请求。生产环境建议写死。 |
| `assets.dirs.bg` | `'res/img/bg/'` | 背景子目录。 |
| `assets.dirs.char` | `'res/img/char/'` | 立绘子目录。 |
| `assets.dirs.ui` | `'res/img/ui/'` | 标题 logo 这类 UI 图（`titleScreen.logo` 走这个目录）。 |
| `assets.dirs.cg` | `'res/img/cg/'` | CG 预留目录。 |
| `assets.dirs.audio` | `'audio/'` | 音频子目录；`@bgm bgm/summer` 会拼成 `audio/bgm/summer.mp3`。 |
| `initialVars` | `{}` | 初始变量。`startFromTitle()` 会把变量整体重置成这份，但已读记录保留，快进体验不受影响。 |
| `characters.<id>.name` | id 本身 | 对话框名牌显示的名字。中文名写这里，剧本里只用 ASCII id。 |
| `characters.<id>.color` | — | 名牌文字颜色（CSS 颜色值）。 |
| `characters.<id>.sprites` | — | `表情名 → 资源名` 的映射。直接给字符串（`"sprite": "yuki-normal"`）就是单表情。`@char yuki smile` 找不到 `smile` 时退回 `normal`，再退回第一个键。 |
| `characters.<id>.scale` | `1` | 这个角色的默认缩放，被 `@char ... x1.2` 覆盖。 |
| `titleScreen.background` | — | 标题背景逻辑名（拼到 `bg` 目录）。 |
| `titleScreen.title` | `config.title` | 标题主字。 |
| `titleScreen.kicker` / `subtitle` / `rule` / `jp` | — | 主视觉上下的装饰文字（英文引导语、副标题、上下短线里的字、日文副标）。 |
| `titleScreen.logo` | — | 指向一张透明 PNG，给了就不画文字 logo，改贴图（走 `ui` 目录）。 |
| `titleScreen.particles` | `10` | 标题层浮尘粒子数量，低端机可以调小或设 0。 |
| `titleScreen.footer` / `copyright` / `version` | — | 底部一行文字；不给 `copyright` 时用 `© 年份 author`。 |

---

## 存档

存档层在 `mini/src/core/save.js`，所有落盘都走桥接：真机是 `Builda.privateKV`，普通浏览器降级成 `localStorage`。

### 槽位

`SLOT_IDS = ['1','2','3','4','5','6','7','8','9','auto','quick']`，共 11 个。`auto` 和 `quick` 在面板里显示成「自动存档」「快速存档」（`SLOT_LABELS`）。

### key 命名

| 用途 | key | 备注 |
| --- | --- | --- |
| 存档槽 | `gal_slot_1` … `gal_slot_9`、`gal_slot_auto`、`gal_slot_quick` | `${savePrefix}_slot_${slot}` |
| 全局元信息 | `gal_meta` | 设置项、`lastSlot`、`lastPlayedAt`、`completed`、`title` |
| 已读记录 | `gal_seen` | 编码后的 base64 |

前缀全部是 `[A-Za-z0-9_-]`，落在创游推荐的子集里（老规则 `[A-Za-z0-9_:-]{1,64}` 也满足）。

### 分片规则

`privateKV` 单值上限 32KB，所以 `_writeRaw()` 按 **UTF-8 字节数**判断：

- `≤ 30000` 字节：直接 `kvSet(key, text)`。
- `> 30000` 字节：先写头 `key = JSON.stringify({ __chunked: n, bytes })`，正文按 UTF-8 边界切成 `n` 段（切点不会落在多字节字符中间），存到 `key_p0` … `key_p{n-1}`，然后用**一次** `kvSetMany` 批量写。
- 最多 8 片（约 240KB），超了返回 `{ ok: false, error: { code: 'TOO_LARGE' } }`，宁可不写也不写坏。
- 读的时候 `_readRaw()` 先 `kvGet(key)`，`JSON.parse` 出 `__chunked` 就 `kvGetMany` 一次拼回来；解析不出 JSON 就原样当旧格式返回。
- 删除会连分片一起删：`_removeRaw()` 读出头部算片数，逐个 `kvRemove`（JS 侧没有批量删接口）。

一般存档只有几 KB，真正会用到分片的是 `gal_seen`。

`listSlots()` 用一次 `kvGetMany` 把 11 个槽位摘要读回来（11 个 key，远低于单批 32 个的上限），坏档跳过不删。

### 已读记录的编码

`markSeen(who, text)` 的 key 是 `hashText(`${who}\u0000${text}`)`——**FNV-1a 32 位**哈希，取 `who` 与 `text` 用 `\u0000` 拼起来的字符串。用内容哈希而不是「行号 + 剧本 id」的好处是：剧本重排、插句子之后已读记录不会整体错位。

`encodeSeen()` 把整个 `Set<number>` 塞进 `Uint32Array`（每条 4 字节），再 base64：

```js
// 大致形状（不是对外 API，读源码 save.js / state.js 更准）
"AAAAgP///38AAABh"
```

几千条已读也只有几十 KB 的零头。写入有 4 秒防抖（`SEEN_SAVE_DEBOUNCE`），存档、`@chapter`、剧本结束时会强制 flush。解码失败一律退回空集合，不会因为一条坏档让游戏起不来。

### 存档记录结构

```js
{
  version: 1,
  slot: '3',
  savedAt: 1728740000000,
  chapter: '序章 · 蝉鸣之前',
  preview: { who: 'yuki', name: '雪乃', text: '我叫雪乃，三年级。……名字，可以' }, // 截 60 字
  snapshot: {
    pc: 42,
    scriptSource: 'main.gal',
    chapter: '序章 · 蝉鸣之前',
    preview: { who: 'yuki', name: '雪乃', text: '…' },
    bg: 'demos/demo/assets/res/img/bg/classroom.webp',
    bgName: 'classroom',
    characters: [{ id: 'yuki', expr: 'smile', pos: 'center', scale: 1 }],
    bgm: 'audio/bgm/summer.mp3',
    bgmVolume: 1,
    playTime: 137,
  },
}
```

`snapshot()` 出来的就是上面这 10 个字段，**没有 `vars` 和 `callStack`**。而 `restore()` 是用 `this.state.loadJSON(snap)` 还原状态的，`loadJSON` 读的是 `snap.vars` / `snap.callStack`——所以默认存档不带变量。要把变量一起存，用 `snapshot(extra)` 的合并口：

```js
// 自己存：把 state.toJSON() 合进快照
const snap = game.snapshot(game.state.toJSON())
await game.store.saveSlot('3', { chapter: game.state.chapter, preview: game.snapshot().preview, snapshot: snap })
// 读的时候 vars 就能被 state.loadJSON() 拿回来
```

`restore()` 之后视觉状态一次性摆好（背景直设、立绘无动画上屏、BGM 续上），然后从 `pc` 继续跑，不重建任何对象。

### 返回值约定

所有存档操作都返回 Result 包装，不抛异常打断剧情：

```js
const res = await game.saveToSlot('1')
if (!res.ok) console.warn(res.error.code, res.error.message) // NO_SCRIPT / BUSY / TOO_LARGE / KV_SET_FAILED
```

`loadFromSlot` 槽位空时是 `{ ok: false, error: { code: 'EMPTY', message: '这个位置还没有存档' } }`。

---

## 编译

CLI 是 `tools/galc-mini.mjs`（`package.json` 里 `build:script` / `build:check` 用的就是它）：

```bash
# 编译成 JSON
node tools/galc-mini.mjs mini/demos/demo/script/main.gal -o mini/demos/demo/script/main.json

# 只检查语法，不写文件
node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check

# 不给 -o 就在同目录生成同名 .json
node tools/galc-mini.mjs mini/demos/demo/script/main.gal

# 安静模式（CI 里只关心退出码）
node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check -q
```

输出形如：

```text
✓ mini/demos/demo/script/main.gal  79 条指令 · 37 句台词 · 9 个标签 · 1 个选择支
  → /.../mini/demos/demo/script/main.json  (5.7 KB)
```

语法错误会带行号和原文，一次最多列 20 条，其余折叠：

```text
✗ mini/demos/demo/script/main.gal
  第 42 行  选项「留下来」缺少 -> 跳转目标
    - 「留下来。」
```

失败时进程退出码是 1，可以直接挂到 CI 上。产物是 `{ meta, labels, commands }`，`meta.stats` 里有指令数、台词数、标签数、选择支数。

**运行时也能直接吃 `.gal` 源码**——`parse()` 就在 `mini/src/core/parser.js`，`createGame({ scriptSource })` 内部就调它。编译成 JSON 只做两件事：省掉手机上的解析时间、让语法错误在提交前暴露。

```bash
npm run build:script   # 编 main.gal
npm run build:check    # 只检查
```

---

## 示例与扩展

### 换素材

三条路，按「改得最少」选：

1. **同结构替换**：把 `mini/demos/demo/assets/` 里的文件换成自己的素材，保持文件名（`res/img/bg/rooftop.webp`、`res/img/char/yuki-normal.webp`），`game.json` 一个字都不用改。音频是 mp3（`audio/bgm/summer.mp3`）：`audioPath()` 对不带扩展名的资源名补 `.mp3`，但剧本里建议写全。
2. **换尺寸与格式**：改 `game.json` 的 `assets.base`、`assets.dirs.*`、`assets.imageExt`，剧本里的逻辑名不动。
   ```json
   { "assets": { "base": "assets/", "imageExt": "webp", "dirs": { "bg": "img/bg/", "char": "img/char/", "audio": "audio/" } } }
   ```
   这时 `@bg classroom` 会去找 `assets/img/bg/classroom.webp`，`@bgm bgm/summer` 会去找 `audio/bgm/summer.mp3`。
3. **换角色**：改 `characters`，剧本里仍然只写 id 和表情名。加角色就是加一个键：
   ```json
   { "characters": { "mio": { "name": "澪", "color": "#c6ffd9", "sprites": { "normal": "mio-normal", "cry": "mio-cry" }, "scale": 1.05 } } }
   ```
   ```gal
   @char mio normal left fade 0.3
   mio: 我从今天开始也是这个班的。
   ```

真机上资源不在当前目录，会统一过 `Builda.assets.url(path)`：`assets.base` 以 `assets/` 开头时前缀会被去掉再交给 SDK，所以写 `base: "assets/"` + `dirs.bg: "res/img/bg/"` 对应的就是资源包里的 `res/img/bg/xxx`。

### 渲染层职责

要加 UI 就改这几处，别绕开它们另起一套 DOM：

| 文件 | 负责 | 加东西时改这里 |
| --- | --- | --- |
| `mini/src/render/stage.js` | 舞台壳：背景双缓冲交叉淡入、立绘增删与表情切换、震屏 / 闪白、章节卡、toast、`measure()` 量安全区与断点、底部快捷栏 | 新的全屏层、新的画面特效、新的 CSS 变量 |
| `mini/src/render/textbox.js` | 对话框与打字机：rAF 按字数推进、`{w}`/`{p}` 内联标记、`advance()` 的「先全显再推进」 | 文字排版、字色、打字动效 |
| `mini/src/render/choices.js` | 选项面板，一次一组，返回选中项在原始选项数组里的下标 | 选项样式、多列布局、选项图标 |
| `mini/src/render/menu.js` | 存档 / 读档 / 历史 / 设置四个面板，全部画在 `stage.overlayLayer` 里 | 新增设置项、改槽位网格、加「回到标题」 |
| `mini/src/render/title.js` | 标题画面：主视觉、文字 logo、竖排菜单、版权行 | 标题排版、换 logo 图、改菜单项 |
| `mini/src/render/dialog.js` | 自绘确认框（覆盖存档、退出确认），不用 `window.confirm` | 新增二次确认 |

下层各管一段：

| 目录 | 职责 |
| --- | --- |
| `core/parser.js` | `.gal` → 指令表 + 标签表，`parse()` / `parseSafe()` / `ScriptError` |
| `core/engine.js` | 顺序执行器、`exec()` 指令分发、自动 / 快进、暂停同步、存档快照 |
| `core/state.js` | 变量、已读集合（FNV-1a）、历史（上限 300 条）、调用栈、游玩计时 |
| `core/expression.js` | 安全表达式求值（不用 `eval` / `new Function`），`len/min/max/abs/clamp/int/str/num/has/rand` |
| `core/save.js` | `privateKV` 读写、分片、槽位、`DEFAULT_SETTINGS` |
| `core/assets.js` | 逻辑名 → URL、扩展名探测、图片预加载与缓存、立绘百分比位置 |
| `core/tween.js` | 一个 rAF 驱动所有补间，只动 `transform` / `opacity` / `color` |
| `core/dom.js` | `el()` / `on()`，CSS 自定义属性走 `setProperty` |
| `audio/audio.js` | BGM / SFX / 语音的状态机，管「当前该响什么」以便读档和切后台恢复 |
| `input/gestures.js` | 手势与键盘表，阈值 52 / 12 / 420ms |
| `sdk/builda.js` | **唯一**允许碰 `window.Builda` 的文件，统一 Result 包装 |
| `sdk/local-host.js` | 无宿主时的降级实现：localStorage + HTMLAudio + 自绘输入框 + Wake Lock |
| `styles/galgame.css` | 主题变量、安全区消费、断点、`is-lite` 降级 |

### 加一个自定义 UI

以「右上角加一个章节标题条」为例，只碰 `stage.js` 的层和 CSS 变量，不动引擎：

```js
// 章节变化时同步徽标：用 createGame 的 onChapter，别去监听 DOM
let badge = null
const game = await createGame({
  mount: '#app',
  configUrl: 'demos/demo/game.json',
  onChapter: (title) => {
    if (badge) badge.textContent = title
  },
})
const stage = game.stage

badge = document.createElement('div')
badge.className = 'my-chapter-badge'
badge.textContent = game.state.chapter || ''
badge.style.cssText = [
  'position:absolute',
  'top:calc(max(12px, var(--sa-top)) + var(--capsule-h, 0px) + 8px)',
  'right:max(12px, var(--sa-right))',
  'padding:4px 10px',
  'border-radius:999px',
  'background:rgba(18,19,26,.72)',
  'color:#f4f0f7',
  'font-size:12px',
  'pointer-events:none',
  'z-index:12',
].join(';')
stage.uiLayer.append(badge)

// 读档后 state.chapter 会变，但 onChapter 不会重放；loadFromSlot 调的就是实例上的 restore，
// 所以包一层最省事
const rawRestore = game.restore.bind(game)
game.restore = async (record) => {
  const res = await rawRestore(record)
  badge.textContent = game.state.chapter || ''
  return res
}
```

三条约束：

- **不要新开页面 / 新开窗口**。手机上换页会丢掉 WebView 的音频会话，BGM 会断。
- **不要在 `button` / `input` / `.gal-panel` / `.gal-choices` / `.gal-toolbar` / `.gal-title-layer` / `.gal-dialog-layer` 上做手势判定**——`gestures.js` 会跳过这些区域，你在里面挂 playable 元素不会和「轻点推进」打架；反过来，想让元素吃点击就必须落在这些选择器里，或者给元素自己加 `pointer-events: auto`。
- **尺寸只用 CSS 变量**：`--sa-*`（安全区）、`--capsule-*`（胶囊）、`--gal-accent`（主题色）、`--dialogue-font-size`（字号，设置面板会改它）。写死 px 在断点切换时会错位。
