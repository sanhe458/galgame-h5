# 剧本语法

本项目有两条路线，剧本是两套格式：

| 路线 | 剧本目录 | 格式 | 谁在解析 |
| --- | --- | --- | --- |
| WebGAL | `webgal/game/scene/*.txt` | WebGAL 剧本语句，`;` 结尾 | WebGAL 4.7.0 运行时（`webgal/assets/`） |
| mini | `mini/demos/demo/script/*.gal` | 自研 `@` 指令 DSL | `mini/src/core/parser.js` |

两套格式表达的是同一件事，写法差别不小。下面先给对照表，再分别详解，最后是能直接跑的 30 秒示例和排查表。

范例剧本：

- `webgal/game/scene/start.txt` —— 序章 + 三个选项分支
- `webgal/game/scene/chapter2.txt` —— 天台 + 两个结局
- `mini/demos/demo/script/main.gal` —— 同一段故事的 mini 版（多了章节卡、震屏、闪白、点击等待）

---

## 1. 两套格式对照总表

| 意图 | WebGAL（`*.txt`） | mini DSL（`*.gal`） |
| --- | --- | --- |
| 语句分隔 | 每条语句 **必须以 `;` 结尾** | 一行一条语句，不写分号 |
| 注释 | 只能写在行尾：`命令; // 说明`；**整行 `//` 会变成台词**，见 §2.5 | 整行 `# 注释` 或 `// 注释`，都被跳过 |
| 显示背景 | `changeBg:school_gate.png -next;` | `@bg school_gate fade 0.5` |
| 显示/切换立绘 | `changeFigure:yuki-smile.png -center -next;` | `@char yuki smile center fade 0.3` |
| 移除立绘 | `changeFigure:none -center -next;` | `@hide yuki fade 0.3`，全部隐藏用 `@hide *` |
| 立绘站位 | `-left` / `-center` / `-right` | `farleft` / `left` / `center`（=`middle`）/ `right` / `farright` |
| BGM | `bgm:summer.mp3 -volume=60 -enter=1500;` | `@bgm bgm/summer.mp3 0.6` |
| 停止 BGM | `bgm:none;` | `@bgmstop` |
| 音效 | `playEffect:step.mp3;` | `@sfx sfx/step.mp3` |
| 角色台词 | `雪乃:台词;` | `yuki: 台词` |
| 旁白 | 直接一行文本 + `;` | 直接一行文本（不以 `@`、不以 `id:` 开头） |
| 变量赋值 | `setVar:trust=trust+1;` | `@set trust = trust + 1` |
| 条件 | `if:trust>=3:ending_good;` | `@if trust >= 3` … `@else` … `@endif` |
| 选择支 | `choose:「好啊」:roof\|「下次吧」:stay;` | `@choice 提示语` 后跟 `- 「好啊」 -> roof {set trust = trust + 1}` |
| 跳转 | `jumpLabel:roof_together;` | `@jump roof_together` |
| 标签 | `label:roof_together;` | `@label roof_together` |
| 输入名字 | `getUserInput:player_name -title=请输入你的名字 -buttonText=确定 -defaultValue=你;` | `@input player_name 请输入你的名字 8` |
| 变量插值 | `{player_name}` | `{v=player_name}` |
| 切场景 | `changeScene:chapter2.txt;` | 没有切文件指令；一个 `.gal` 就是一个剧本，用 `@label` + `@chapter` 分段 |
| 结束 | `end;` | `@end` |
| 停顿/等点击 | 台词本身就要点击推进，无独立指令 | `@wait 0.5`、`@waitclick` |

mini 还有一批 WebGAL 对照场景里用不到的指令：`@shake`、`@flash`、`@chapter`、`@toast`、`@track`、`@hideui`、`@showui`、`@autosave`、`@call` / `@return`、`@clear`、`@voice` / `@voicestop`，详见 §3.2。

---

## 2. WebGAL 语法详解

### 2.1 文件与素材位置

```
webgal/game/
├── config.txt          标题、存档 key 等
├── scene/start.txt     入口剧本（WebGAL 默认从 start.txt 开始）
├── scene/chapter2.txt  第二幕
├── background/         changeBg 用的图（1600×900 PNG）
├── figure/             changeFigure 用的立绘（800×1200 透明 PNG）
├── bgm/                bgm 用的音乐（mp3）
└── vocal/              playEffect 用的音效（mp3）
```

命令里的素材只写**文件名**，不写目录：`changeBg:school_gate.png` 对应 `webgal/game/background/school_gate.png`。

`webgal/game/config.txt` 当前内容：

```
Game_name:琥珀之夏;
Game_key:amberSummer2026;
Title_img:title.png;
Title_bgm:summer.mp3;
Enable_Appreciation:true;
Enable_Continue:true;
Enable_flowchart:false;
```

`Title_img` 也落在 `background/` 下（仓库里是 `background/title.png`）。

### 2.2 命令与参数

| 命令 | 写法 | 说明 |
| --- | --- | --- |
| 背景 | `changeBg:xxx.png;` | 换背景图 |
| 立绘 | `changeFigure:xxx.png -center;` | 显示/替换立绘；`none` 表示移除 |
| 音乐 | `bgm:xxx.mp3 -volume=60 -enter=1500;` | 循环 BGM；`bgm:none;` 停止 |
| 音效 | `playEffect:xxx.mp3;` | 一次性音效 |
| 选项 | `choose:文本A:labelA\|文本B:labelB;` | 文本:目标标签，多项用 `\|` 分隔 |
| 标签 | `label:名字;` | 跳转落点 |
| 跳转 | `jumpLabel:名字;` | 无条件跳到标签 |
| 赋值 | `setVar:变量=表达式;` | 见 §2.4 |
| 条件 | `if:表达式:标签;` | 条件成立时跳转到标签 |
| 输入 | `getUserInput:变量 -title=… -buttonText=… -defaultValue=…;` | 弹输入框，结果写进变量 |
| 切场景 | `changeScene:chapter2.txt;` | 路径相对 `webgal/game/scene/` |
| 结束 | `end;` | 结束游戏，回到标题 |

### 2.3 参数含义

| 参数 | 适用命令 | 含义 |
| --- | --- | --- |
| `-next` | `changeBg`、`changeFigure` | 这条演出不单独占一次点击，跟着下一条语句一起生效。范例里的惯用法是「先把背景/立绘换好，再让下一句台词出现」。漏写会让玩家多点一次才看到画面变化。 |
| `-center` | `changeFigure` | 立绘站中间 |
| `-left` | `changeFigure` | 立绘站左侧（chapter2.txt 天台对话用的就是这个） |
| `-right` | `changeFigure` | 立绘站右侧 |
| `-volume=N` | `bgm` | 音量，0–100 的整数（范例用 60、70） |
| `-enter=N` | `bgm` | 淡入时长，单位毫秒（范例用 1500、2000） |
| `-title=文字` | `getUserInput` | 输入框上方标题，如 `请输入你的名字` |
| `-buttonText=文字` | `getUserInput` | 确认按钮文案，如 `确定` |
| `-defaultValue=文字` | `getUserInput` | 输入框预填值，如 `你` |

参数之间用空格分隔、顺序随意，所以 `=` 后面的值不要再带空格（`-title=请输入 名字` 会被截断成两个参数）。中文可以直接写，不需要引号。

### 2.4 变量与条件

```
setVar:trust=trust+1;          // 加一
if:trust>=3:ending_good;       // 满足则跳到 ending_good
```

- 变量不需要声明，第一次用到时是 0 / 空字符串。
- `{变量名}` 在台词里会被替换成当前值，例如 `雪乃:{player_name}，嗯，很好听的名字。;`。
- `getUserInput` 没执行过（或玩家直接确认默认值）时，变量就是 `-defaultValue` 给的值。
- `if` 只是「成立就跳」，不成立就继续往下走，所以 `chapter2.txt` 里的写法是：

```
if:trust>=3:ending_good;
jumpLabel:ending_normal;

label:ending_good;
...
```

也就是「条件成立走好结局，否则落到下一行的无条件跳转」。

### 2.5 最大的坑：整行 `//` 会被当成台词

WebGAL 没有独立的注释语句。它的切分规则是「按 `;` 切段，**第一个 `;` 之前算语句，之后的内容整体丢弃**」。所以「注释」只能挂在分号后面：

```
changeBg:school_gate.png -next;   // 校门，下一句生效时切背景
bgm:summer.mp3 -volume=60 -enter=1500;   // 序章主题
```

而整行注释前面没有分号，这一整行就成了一条语句——它不匹配任何命令，于是被当成旁白台词显示出来：

```
// 这一段是校门场景        ← 错：游戏里会把这一整行显示成旁白
changeBg:school_gate.png -next;
```

屏幕上冒出一行 `// xxx` 就是这个原因。要留大段说明，写到 `docs/` 里，别放进 `.txt`；脚本里的临时注释一律跟在 `;` 后面。

其他容易踩的点：

- 语句末尾丢了 `;`，会和下一行粘成一条，报错信息通常很难懂。
- 一行里不要塞两条语句，即使都有分号也保持一行一条。
- `changeScene:chapter2.txt;` 只写文件名，不要写 `scene/chapter2.txt`。
- `changeFigure:none -center -next;` 里的 `none` 就是移除，不需要写成 `none.png`。

---

## 3. mini DSL 详解

### 3.1 基本规则

剧本文件：`mini/demos/demo/script/main.gal`，编译：

```bash
node tools/galc-mini.mjs mini/demos/demo/script/main.gal -o mini/demos/demo/script/main.json
# 只检查语法、不写文件：
node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check
```

`mini/index.html` 默认加载 `demos/demo/script/main.json`，所以**改完 `.gal` 必须重新编译**，否则页面还是旧剧情。

行的分类（`mini/src/core/parser.js`）：

| 行 | 处理 |
| --- | --- |
| 空行、`# 开头`、`// 开头` | 跳过（整行注释在这里是合法的） |
| `@指令 …` | 指令 |
| `yuki: 台词` / `yuki：台词` | 角色台词，`id` 必须是 `game.json` 里 `characters` 的键（`yuki`、`ren`），半角/全角冒号都行 |
| 其它 | 旁白 |

指令名大小写不敏感（内部统一转小写）。参数按空白切分；`@say`、`@char`、`@hide`、`@bg`、`@bgm`、`@sfx`、`@input`、`@track`、`@wait`、`@shake`、`@flash` 的参数支持引号包住空格（如 `@say yuki "你 好"`），而 `@toast`、`@chapter` 直接吃整行剩余文本，加引号会连引号一起显示。

### 3.2 指令表

流程控制：

| 指令 | 说明 |
| --- | --- |
| `@label 名字` | 标签 |
| `@jump 名字` | 无条件跳转（别名 `@goto`） |
| `@call 名字` / `@return` | 调用子段落 / 返回（有返回栈） |
| `@if 表达式` / `@elif` / `@else` / `@endif` | 条件块，可嵌套；`@if` 必须有 `@endif` |
| `@end` | 结束（别名 `@stop`、`@finish`） |

变量与选项：

| 指令 | 说明 |
| --- | --- |
| `@set 变量 = 表达式` | 支持 `=` `+=` `-=` `*=` `/=`，例如 `@set trust = trust + 1`、`@set name += "酱"` |
| `@choice 提示语` | 下一行起每行一个 `- 选项 -> 标签`，见 §3.4 |

台词：

| 指令 | 说明 |
| --- | --- |
| `@say 角色id 台词` | 显式写法，等价于 `角色id: 台词` |
| `id: 台词` | 简写，最常用 |

画面：

| 指令 | 说明 |
| --- | --- |
| `@bg 资源名 [转场] [秒数]` | 如 `@bg rooftop fade 0.7`；转场默认 `fade`、时长默认 0.4。转场可选值：`none` `fade` `dissolve` `slide` `slideleft` `slideright` `up` `down` `zoom` `blur` |
| `@char 角色 [表情] [位置] [转场] [秒数] [x缩放]` | 参数顺序随意。位置：`farleft` `left` `center`(= `middle`) `right` `farright`；缩放写成 `x1.2`；例：`@char yuki smile left fade 0.4`、`@char ren serious x0.8` |
| `@hide 角色 [转场] [秒数]` | `@hide *` 隐藏全部；别名 `@charhide`；默认 `fade 0.25` |
| `@clear` | 清空所有立绘（无动画） |
| `@shake [强度] [秒数]` | 震屏，默认 `1 0.35` |
| `@flash [颜色] [秒数]` | 闪白/闪色，默认 `#ffffff 0.3`；`@flash #ffe6a8 0.4` |

音频：

| 指令 | 说明 |
| --- | --- |
| `@bgm 资源名 [音量]` | 音量 0–1，默认 1；同一首重复调用不会重启 |
| `@bgmstop` | 停止 BGM（别名 `@stopbgm`） |
| `@sfx 资源名 [音量]` / `@se` | 一次性音效 |
| `@voice 资源名` / `@voicestop` | 语音通道（同时只响一条，别名 `@stopvoice`） |

资源名相对 `game.json` 的 `assets.dirs.audio`（即 `mini/demos/demo/assets/audio/`），所以 `@bgm bgm/summer.mp3` 指向 `assets/audio/bgm/summer.mp3`。不带扩展名时引擎会补 `.mp3`，但建议一律写全。

> 注意：音频名**不写扩展名时会默认拼 `.mp3`**（`mini/src/core/assets.js` 的 `audioPath`）。示例素材就是 `.mp3`，但建议一律写全 `bgm/summer.mp3`、`sfx/step.mp3`——手头只有 ogg 时容易忘。图片则相反：不写扩展名时会按 `webp → png → jpg → jpeg → svg` 依次探测（`game.json` 用 `imageExt: "svg"` 固定住了）。

时间与交互：

| 指令 | 说明 |
| --- | --- |
| `@wait 秒数` | 纯等待，如 `@wait 0.4` |
| `@waitclick` | 停下等玩家点一下（用于不想配台词的演出段） |
| `@input 变量 [提示词] [最大长度]` | 输入框，最大长度默认 12；例：`@input player_name 请输入你的名字 8` |

其它：

| 指令 | 说明 |
| --- | --- |
| `@chapter 标题` | 演出章节卡（同时自动存档），如 `@chapter 序章 · 蝉鸣之前` |
| `@toast 文字` | 角落气泡提示 |
| `@track 事件名 [k=v ...]` | 埋点，交给创游 SDK，如 `@track ending.good trust=trust` |
| `@hideui` / `@showui` | 隐藏 / 显示对话框等 UI |
| `@autosave` | 立刻存一次自动存档 |

别名：`@goto`=`@jump`、`@stop`/`@finish`=`@end`、`@charhide`=`@hide`、`@stopbgm`=`@bgmstop`、`@stopvoice`=`@voicestop`。写错的指令会直接编译报错 `不认识的指令 "@xxx"`，不会静默忽略。

### 3.3 内联标记

写在台词文字里，由 `mini/src/render/textbox.js` 处理：

| 标记 | 作用 |
| --- | --- |
| `{w=300}` | 打字停顿 300 毫秒；`{w=0.3s}` 同样是 300 毫秒。不带单位且数值 < 10 时按秒算（`{w=2}` = 2 秒） |
| `{p}` | 停在这里，等玩家点一下再继续打完这一句（别名 `{pause}`） |
| `{v=变量名}` | 插入变量值，如 `{v=player_name}`，变量不存在时插空字符串 |

字面量花括号写 `{{` 和 `}}`。`\{` 是转义的花括号。不认识的标记会原样显示出来——这正好能帮你发现写错的地方。

例：

```
yuki: 我叫雪乃，{w=160}三年级。{p}……名字，可以告诉我吗？
yuki: {v=player_name}，{w=200}嗯，很好听的名字。
```

### 3.4 选择支、`[if]` 与 `{set}`

```
@choice 要一起上天台吗？
- 「好啊，一起去。」 -> roof_together {set trust = trust + 2}
- 「你平时都一个人去？」 -> ask_alone
- 「其实我有喜欢的人了。」 -> confess [if trust >= 5] {set heart = heart + 1}
```

规则（`parseChoiceOption`）：

1. 每行以 `- `（`* `、`+ ` 也行）开头；
2. `-> 标签` 必须有，缺了报错 `选项「…」缺少 -> 跳转目标`；
3. `[if 条件]` 写在 `-> 标签` 之后、`{set …}` 之前，条件不成立则该选项不出现在列表里；
4. `{set 变量 = 表达式}` 写在最后，玩家选了这一项就执行一次（可以同时用 `+=` 等写法）；
5. `@choice` 后面至少要有一个选项，`@choice` 与选项行之间不能夹别的东西（注释和空行可以）。

选择支本身不会自动跳到别处：每个分支最后自己写 `@jump`，否则会顺序执行到下一段。

### 3.5 表达式

`mini/src/core/expression.js`，安全求值（不用 `eval`），可用于 `@if`、`@set`、`@choice` 的 `[if]`、`{set}`。

| 类别 | 内容 |
| --- | --- |
| 字面量 | `12`、`3.5`、`"文本"`、`'文本'`、`true`、`false`、`null` |
| 变量 | `score`、`player_name`、`chapter1`（支持 `a.b` 形式取子字段） |
| 运算符 | `\|\|` `&&` `!` `==` `!=` `<` `<=` `>` `>=` `+` `-` `*` `/` `%`，括号 `( )` |
| 函数 | `len(x)`、`min(a,b)`、`max(a,b)`、`abs(x)`、`clamp(x,a,b)`、`int(x)`、`str(x)`、`num(x)`、`has(x)`、`rand(n)` |

语义细节：

- 未定义的变量当 **0** 处理，所以 `@if score >= 3` 不用先初始化。
- `+` 有一侧是字符串时做拼接，否则数值相加；`/` 和 `%` 除数为 0 时返回 0（不会报错也不会 NaN）。
- 真值判断：`0`、`""`、`false`、`null`、空数组为假；字符串 `"0"`、`"false"` 算**真**。
- `len()` 对字符串按字符数（中文按 1 个字算）、数组按长度、对象按键数。
- `has(x)` 就是真值判断的封装；`rand(n)` 返回 `0..n-1`。
- **`rand()` 会破坏存档回放的确定性**：读档是从头重放到当前位置，随机数会重新摇。想「随机但不翻车」，就在分支前用 `@set seed = rand(100)` 存一次，之后只读 `seed`。

---

## 4. 剧本组织建议

**分文件**

- WebGAL：一幕一个 `.txt`，放 `webgal/game/scene/`，用 `changeScene:` 串联；`start.txt` 当入口，不要改名（WebGAL 默认从它开始）。
- mini：一个 `.gal` 一个剧本文件；内部用 `@label` + `@chapter` 分段。要做多幕、多文件，就在引擎层换整份剧本（`createGame({ scriptUrl })` 或 `{ scriptSource }` 直接喂 `.gal` 源码），不要指望 DSL 自己切文件。

**命名规范**

- 文件名小写 + 下划线：`chapter3_rain.txt`、`main.gal`、`route_yuki.gal`。
- 素材名带角色和表情：`yuki-blush.png`、`yuki-normal.png`（仓库现状，两套路线共用这套命名，方便 `tools/sync-webgal-assets.sh` 互转）。
- label 用小写 + 下划线，语义化：`roof_together`、`stay_classroom`、`ending_good`、`ending_normal`；结局统一 `ending_*`，收尾统一叫 `fin`，一眼能扫出结构。
- 变量一律 `snake_case`：`trust`、`player_name`、`met_ren`、`chapter1_done`。`game.json` 的 `initialVars` 里把变量**全部列出初值**，比指望「未定义当 0」更可控。

**已读记录与文本哈希**

mini 的「已读」不是按句子序号记的，而是按 `FNV-1a(who + "\0" + text)` 的哈希值（`mini/src/core/state.js` 的 `hashText` / `markSeen`）。好处是插入、删除、重排句子都不会让已读记录整体错位；代价是：

- **改一个字，那句话就重新变成未读**（连「的/了」都算）；
- 改角色 id（`yuki:` 改成 `雪乃:`）同样会让整段重新算未读；
- 只改表情、位置、BGM 不影响已读。

所以定稿后再润色文本，或者接受「改过的句子玩家会重读一遍」。`@track`、`@chapter`、演出类指令不进已读记录。

---

## 5. 从 0 写 30 秒剧情

两段都只用到仓库里已有的素材，复制替换掉示例文件即可跑。

### 5.1 WebGAL 版

把下面内容存成 `webgal/game/scene/thirty.txt`，再在 `start.txt` 末尾用 `changeScene:thirty.txt;` 跳过去（WebGAL 固定从 `start.txt` 开始，入口剧本名不能改）：

```
changeBg:school_gate.png -next;
bgm:summer.mp3 -volume=60 -enter=1500;

夏天的尾巴黏在皮肤上，蝉声像一层薄薄的网。;

changeFigure:yuki-smile.png -center -next;
雪乃:啊，找到了。你就是今天转来的那位吧？;

getUserInput:player_name -title=请输入你的名字 -buttonText=确定 -defaultValue=你;

雪乃:{player_name}，嗯，很好听的名字。;

playEffect:step.mp3;
changeFigure:none -center -next;

changeBg:rooftop.png -next;
changeFigure:yuki-normal.png -left -next;

天台的风比想象中大。;

choose:「去栏杆那边看看。」:roof_rail|「先回去吧。」:go_home;

label:roof_rail;
setVar:trust=trust+1;
changeFigure:yuki-blush.png -center -next;
雪乃:……你看，那边是河。;
jumpLabel:fin;

label:go_home;
changeFigure:none -center -next;
雪乃:那……明天见。;

label:fin;
bgm:none;
end;
```

### 5.2 mini 版

写成 `mini/demos/demo/script/thirty.gal`，编译后把 `mini/index.html` 里的 `scriptUrl` 指到 `demos/demo/script/thirty.json`：

```bash
node tools/galc-mini.mjs mini/demos/demo/script/thirty.gal -o mini/demos/demo/script/thirty.json
```

```
# 30 秒最小示例
@label start
@chapter 序章 · 校门

@bg school_gate fade 0.5
@bgm bgm/summer.mp3 0.6

夏天的尾巴黏在皮肤上，蝉声像一层薄薄的网。

@char yuki smile center fade 0.3
yuki: 啊，找到了。{w=200}你就是今天转来的那位吧？

@input player_name 请输入你的名字 8

yuki: {v=player_name}，{w=150}嗯，很好听的名字。

@sfx sfx/step.mp3
@hide yuki fade 0.3
@bg rooftop fade 0.6
@char yuki normal left fade 0.4

天台的风比想象中大。

@choice 要一起上天台吗？
- 「去栏杆那边看看。」 -> roof_rail {set trust = trust + 1}
- 「先回去吧。」 -> go_home

@label roof_rail
@char yuki blush center fade 0.3
yuki: ……你看，{w=200}那边是河。
@jump fin

@label go_home
@hide yuki fade 0.3
yuki: 那……明天见。
@jump fin

@label fin
@hide * fade 0.4
@bgmstop
未完待续。
@end
```

这段在 `node tools/galc-mini.mjs … --check` 下是通过的（4 个标签、1 个选择支）。

---

## 6. 常见错误排查表

| 现象 | 最可能的原因 | 怎么查 / 怎么改 |
| --- | --- | --- |
| WebGAL 屏幕上冒出一行命令似的文字 | 漏了语句末尾的 `;`，或整行 `//` 注释被当成旁白 | 检查该行是否有分号；把 `//` 移到行尾 |
| WebGAL 报语法错但看不出哪条 | 两行粘成了一条 | 打开 `webgal/game/scene/*.txt` 逐行看行尾分号，一行只留一条语句 |
| 编译报 `跳转到了一个不存在的标签 "xxx"` | label 拼错、或 label 定义在别的文件里 | mini 一个文件一份剧本，跨文件跳转不成立；`node tools/galc-mini.mjs … --check` 会指出行号和选项文字 |
| 编译报 `@if 没有对应的 @endif` | 条件块没闭合，或 `@endif` 写成了 `@end` | 补 `@endif`；注意 `@end` 是结束游戏 |
| 编译报 `不认识的指令 "@xxx"` | 指令名拼错（如 `@bgm_stop`） | 对照 §3.2 的指令表；`@bgmstop` 没有下划线 |
| 编译报 `选项「…」缺少 -> 跳转目标` | 选项行漏了 `-> label` | 写成 `- 文字 -> 标签` |
| 编译报 `台词里的花括号 { } 没有配对` | 想写字面量 `{` 却忘了转义 | 用 `{{` `}}` 或 `\{` |
| 背景/立绘 404、画面一片黑 | 文件名或目录不对；WebGAL 不写目录、mini 写资源名不带目录 | 浏览器 F12 → Network 看 404 的路径；WebGAL 图放 `background/`、`figure/`，mini 图放 `demos/demo/assets/res/img/{bg,char}/` |
| mini 里背景 404 但文件明明在 | `game.json` 写死了 `imageExt: "svg"`，实际是 png | 改 `imageExt`，或删掉让它按 `webp→png→jpg→jpeg→svg` 探测 |
| 立绘不显示 | `@char` 的表达式名在 `game.json` 的 `characters.<id>.sprites` 里没定义；或先 `@hide` 后忘了再 `@char`；WebGAL 是 `changeFigure:none` 之后忘记重新显示 | mini 检查 `game.json` 的 `sprites` 映射（`smile` → `yuki-smile`）；WebGAL 检查文件名大小写 |
| 立绘站位没变 | 位置写在表情前面导致被当成表情名 | 位置关键字（`left`/`center`/…）与表情名不要重名；不确定就按「表情 + 位置 + 转场 + 时长」顺序写 |
| BGM 没声音 | 素材是 ogg（iOS 不支持），或剧本里的文件名与素材不一致 | 统一用 mp3，mini 写 `@bgm bgm/summer.mp3`、WebGAL 写 `bgm:summer.mp3`；Network 面板看是否 404 |
| 选择支点了没反应 | 选项 `->` 指到了不存在的标签（编译期会报，但热重载时可能吃到旧 `main.json`）；或选项条件 `[if]` 不成立整条被隐藏 | 重新编译 `main.json`；检查 `[if 条件]` 用的变量当前值 |
| 改完 `.gal` 剧情没变 | 页面加载的是编译产物 `main.json` | 重跑 `node tools/galc-mini.mjs mini/demos/demo/script/main.gal -o mini/demos/demo/script/main.json`，再强刷页面 |
| WebGAL 每句台词都要点两次才换画面 | `changeBg` / `changeFigure` 漏了 `-next` | 补 `-next`，让演出跟着下一句一起生效 |
| 变量插值显示成 `{player_name}` 原文 | WebGAL 用了 `{v=…}` 写法，或 mini 用了裸 `{player_name}` | WebGAL 写 `{player_name}`，mini 写 `{v=player_name}` |
| 玩家反馈「这段我读过，怎么又算未读」 | 改动了台词文本或角色 id，哈希变了 | 见 §4「已读记录与文本哈希」 |
| 读档后剧情和随机数对不上 | 分支里用了 `rand()` | 把随机结果先 `@set` 进变量再用，见 §3.5 |
