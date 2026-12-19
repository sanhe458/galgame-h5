# 快速开始

仓库里有两条能跑的路线，选一条开始：

- **WebGAL 路线**：官方 WebGAL 4.7.0 运行时（`webgal/`），功能全、剧本用 WebGAL 语法。
- **mini 路线**：自研零依赖轻量引擎（`mini/`），一个 `.gal` 剧本 + 一个 JSON 配置就能跑。

两条路线共用同一套示例故事「琥珀之夏」，素材也是同一份母版转出来的。

---

## 1. 环境要求

| 东西 | 要求 | 什么时候需要 |
| --- | --- | --- |
| Node.js | **≥ 18**（`package.json` 的 `engines`） | 跑任何路线都要（`tools/serve.mjs`、`tools/galc-mini.mjs`） |
| 浏览器 | 支持 ES module；WebGAL 路线还需要 **WebGL** | 预览 |
| ffmpeg | 任意较新版本 | **只有**生成/转换素材时需要（`tools/make-demo-audio.py`、`tools/sync-webgal-assets.sh`） |
| python3 | 3.9+ | **只有** `tools/make-demo-art.py`（只用标准库）和 `tools/make-demo-audio.py` 需要 |
| numpy | 任意较新版本 | **只有** `tools/make-demo-audio.py` 需要（合成正弦波） |
| 手机 / 平板 | 与电脑同一 Wi-Fi | 真机联调，直接用局域网 IP 打开，不用装 App |

项目**零依赖**：没有 `node_modules`，不用 `npm install`，也没有打包步骤。`webgal/assets/` 里是已经构建好的 WebGAL 引擎文件。

```bash
node -v      # v18 以上即可，仓库开发环境是 v24
```

---

## 2. 三条上手路径

### 路径 ①：直接跑 WebGAL 示例

```bash
node tools/serve.mjs 5174 webgal
```

浏览器打开 <http://localhost:5174/>，会看到：

1. 黑底落地页，一句 `PRESS THE SCREEN TO START`；
2. 点一下屏幕（或点任意位置）→ 进入标题界面「琥珀之夏」，标题图是 `title.png`，标题 BGM 是 `summer.mp3`，带「开始游戏 / 继续游戏 / 鉴赏」入口（后两个由 `webgal/game/config.txt` 的 `Enable_Continue`、`Enable_Appreciation` 控制）；
3. 「开始游戏」→ 序章：校门背景 + 蝉声旁白 + 雪乃立绘登场，弹窗让你输入名字；
4. 之后是教室 → 三选一选项 → 天台 → 按 `trust` 变量走好结局或普通结局。

剧本在 `webgal/game/scene/start.txt` 和 `chapter2.txt`。

### 路径 ②：直接跑 mini 示例

```bash
node tools/serve.mjs 5173 mini
```

浏览器打开 <http://localhost:5173/>，会看到：

1. 深色标题画面「琥珀之夏 / A SUMMER SEALED IN AMBER」，中间一个「开始游戏」；
2. 界面上还有「自动 / 快进 / 回顾 / 存档 / 菜单 / 设置」按钮；
3. 点「开始游戏」→ 章节卡「序章 · 蝉鸣之前」→ 校门背景 + BGM + 雪乃立绘，打字机文字带停顿，中间有输入名字、三选一选项、震屏和闪白；
4. 结局分支由 `trust` 决定，结束语是「未完待续。」。

剧本源文件 `mini/demos/demo/script/main.gal`，页面实际加载的是编译产物 `main.json`。

> 想改剧情：改 `.gal` 后必须重新编译，见 §5 第 1 步。只改 `main.gal` 不重编译，页面不会变。

### 路径 ③：换成自己的游戏内容

**WebGAL 路线要替换的**

| 位置 | 换成什么 |
| --- | --- |
| `webgal/game/scene/start.txt` | 你的入口剧本。**文件名不能改**，WebGAL 固定从 `start.txt` 开始；后续场景用 `changeScene:xxx.txt;` 串（文件放同目录） |
| `webgal/game/scene/chapter2.txt` 等 | 你的其它场景，可增删；没被引用的文件不会被加载 |
| `webgal/game/background/` | 背景图，建议 1600×900 PNG；标题图固定叫 `title.png`（1920×1080） |
| `webgal/game/figure/` | 立绘，建议 800×1200 透明 PNG，命名 `角色-表情.png` |
| `webgal/game/bgm/` | BGM，mp3（iOS Safari 不支持 ogg，所以这里统一用 mp3） |
| `webgal/game/vocal/` | 音效，mp3；`playEffect:` 从这里取 |
| `webgal/game/config.txt` | `Game_name`（标题）、`Game_key`（存档前缀，**换游戏一定要换**）、`Title_img`、`Title_bgm`、三个 `Enable_*` 开关 |
| `webgal/game/userStyleSheet.css` | 可选，覆盖 UI 样式 |
| `webgal/index.html` 的 `<title>` | 可选，浏览器标签页标题 |

`webgal/game/template/`、`webgal/game/animation/`、`webgal/assets/`、`webgal/icons/` 是 WebGAL 引擎自带的模板、动画表和运行时，**不要动**；`webgal/builda-boot.js` / `builda-cloud.js` 是创游 SDK 接入层。

**mini 路线要替换的**

| 位置 | 换成什么 |
| --- | --- |
| `mini/demos/demo/game.json` | 游戏配置：`title`、`savePrefix`（存档前缀，换游戏要换）、`initialVars`（所有变量初值）、`characters`（角色名/颜色/表情映射）、`assets.dirs`、`assets.imageExt`、`titleScreen`（标题画面文案） |
| `mini/demos/demo/script/main.gal` | 你的剧本；改完编译成 `main.json`（同目录同名） |
| `mini/demos/demo/assets/res/img/bg/` | 背景图，剧本里写资源名（不带目录、可省扩展名） |
| `mini/demos/demo/assets/res/img/char/` | 立绘，文件名要和 `game.json` 里 `characters.<id>.sprites` 的值一致 |
| `mini/demos/demo/assets/audio/bgm/`、`audio/sfx/` | BGM / 音效，剧本里写 `bgm/xxx.mp3`、`sfx/xxx.mp3`（**带扩展名**，不写会默认按 `.mp3` 找） |
| `mini/demos/demo/assets/res/img/ui/`、`img/cg/` | 可选，`game.json` 里预留了这两个目录，需要 UI 图 / 立绘 CG 时自己新建 |
| `mini/index.html` | 如果换了配置或剧本路径，改里面的 `configUrl` / `scriptUrl`；`<title>` 也可以顺手改 |

`mini/src/` 是引擎源码（`core/` 解析与状态、`render/` 舞台与文字框、`audio/`、`input/`、`sdk/` 创游桥），换内容时一般不用碰。

---

## 3. 目录结构

```
galgame-h5/
├── webgal/                    WebGAL 4.7.0 运行时 + 示例游戏（一条路线）
│   ├── index.html             入口页：落地页、屏幕缩放、Service Worker 注册、SDK 挂载
│   ├── assets/                已构建的 WebGAL 引擎 JS/CSS（不要手改）
│   ├── icons/                 PWA 图标与 favicon
│   ├── manifest.json          PWA 清单
│   ├── webgal-serviceworker.js  引擎产物缓存（只缓存带哈希的 assets/*，localhost 与 iOS 自动跳过）
│   ├── webgal-engine.json     引擎元信息（版本 4.7.0）
│   ├── builda-boot.js         创游 Builda SDK 启动层
│   ├── builda-cloud.js        云存档桥：本地 IndexedDB ↔ 创游 privateKV
│   └── game/                  你的游戏内容全在这里
│       ├── config.txt         标题 / 存档 key / 功能开关
│       ├── scene/             剧本 *.txt（入口 start.txt）
│       ├── background/        背景图 png
│       ├── figure/            立绘 png
│       ├── bgm/               BGM mp3
│       ├── vocal/             音效 mp3
│       ├── template/          WebGAL 界面模板
│       ├── animation/         动画表 json
│       └── userStyleSheet.css 自定义样式
├── mini/                      自研零依赖轻量引擎 + 示例游戏（另一条路线）
│   ├── index.html             入口页：读 game.json + main.json，挂载引擎
│   ├── src/
│   │   ├── galgame.js         对外入口：createGame()、版本号
│   │   ├── core/              parser 剧本解析 / expression 表达式 / state 变量与已读 /
│   │   │                      engine 指令执行 / assets 资源定位 / save 存档 / tween 动画 / dom 工具
│   │   ├── render/            stage 舞台 / textbox 文字框 / choices 选项 / title 标题 / menu 菜单 / dialog
│   │   ├── audio/audio.js     BGM / 音效 / 语音通道
│   │   ├── input/gestures.js  点击、滑动、双指等手势
│   │   ├── sdk/               builda 桥 + local-host 本地降级实现
│   │   └── styles/galgame.css 全部样式
│   └── demos/demo/            示例游戏
│       ├── game.json          配置：变量初值、角色表情映射、素材目录、标题画面
│       ├── script/main.gal    剧本源码
│       ├── script/main.json   编译产物（页面实际加载这个）
│       └── assets/
│           ├── res/img/bg/    背景 webp（AI 生成的真实 galgame 背景）
│           ├── res/img/char/  立绘 webp（2×2 表情表切分，透明底）
│           └── audio/bgm|sfx|voice/  BGM / 音效 / 占位语音 mp3
├── tools/                     零依赖工具脚本
│   ├── serve.mjs              本地静态服务器（可指定端口和目录，会打印局域网地址）
│   ├── galc-mini.mjs          mini 剧本编译器 / 语法检查 CLI
│   ├── make-demo-art.py       （可选）几何占位图生成器，示例已改用 AI 生成的真实素材
│   ├── make-demo-audio.py     合成示例 BGM 与音效 mp3（需要 numpy + ffmpeg）
│   ├── sync-webgal-assets.sh  把 mini/demos 的 webp/mp3 拷贝到 webgal/game
│   ├── cutout-demo-art.py     把 AI 生成的棋盘格/绿幕差分图抠成透明 PNG
│   └── demo-art-prompts.md    示例素材的生成提示词与后处理步骤
├── docs/                      文档
├── tests/                     单元测试（`node --test tests/*.test.mjs`，43 个用例）
├── package.json               脚本入口与 engines 声明
├── LICENSE
└── .editorconfig
```

---

## 4. 本地预览与手机联调

`tools/serve.mjs` 的用法：

```bash
node tools/serve.mjs                    # 端口 5173，服务当前目录（仓库根）
node tools/serve.mjs 8080               # 换端口
node tools/serve.mjs 5174 webgal        # 端口 5174，服务 webgal/ 目录
node tools/serve.mjs 5173 mini          # 端口 5173，服务 mini/ 目录
```

- 第二个参数是要暴露的**目录**（相对仓库根）。`webgal` 和 `mini` 是两个独立的站点根，端口不要重复。
- 服务器监听 `0.0.0.0`，启动时会打印本机地址和所有局域网地址：

```
  galgame-h5 dev server

  本机    http://localhost:5174
  局域网  http://192.168.1.25:5174
```

**手机 / 平板联调**

1. 手机和电脑连**同一个 Wi-Fi**；
2. 在手机上打开上面打印的「局域网」地址（例如 `http://192.168.1.25:5174/`）；
3. 打不开时依次查：电脑防火墙、路由器是否开了 AP 隔离、地址是否用了 `127.0.0.1`（手机上的 `localhost` 是手机自己）。

因为走的是纯静态文件，手机端不需要任何安装；mini 路线天然是移动优先布局，WebGAL 路线会把画面按 2560×1440 等比缩放，竖屏时整体旋转 90°（iOS 不强制旋转，会按横屏比例缩放）。

---

## 5. 构建 / 发布前要做的事

1. **编译 mini 剧本**（改过 `.gal` 就必须做）

   ```bash
   node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check     # 先只检查
   node tools/galc-mini.mjs mini/demos/demo/script/main.gal -o mini/demos/demo/script/main.json
   ```

   或者用 `npm run build:check` / `npm run build:script`。语法错误会指到行号，`--check` 不写文件。

2. **同步 WebGAL 素材**（改过 mini 侧素材后跑一次）

   ```bash
   bash tools/sync-webgal-assets.sh
   ```

   脚本会：把 `mini/demos/demo/assets` 的 `bg/*.webp`、`char/*.webp`、`bgm/*.mp3`、`sfx/*.mp3` 原样拷到 `webgal/game/` 对应目录，并把占位语音拷成 `vocal/v1.mp3`。

   > 素材母版在 `mini/demos/demo/assets`，WebGAL 只是一份拷贝，不需要额外建软链。只有想重做合成音频时才跑 `python3 tools/make-demo-audio.py`（依赖 numpy、ffmpeg）。

3. **检查包体**

   ```bash
   du -sh webgal mini
   du -sh webgal/game/*        # 大头通常在这里
   ```

   `webgal/assets/`（约 2 MB）是引擎本体不能删；要瘦身就清理 `webgal/game/` 里没被剧本引用的背景、立绘、音频。mini 侧删素材前记得同步删剧本引用。

4. **两条路线各过一遍**

   ```bash
   node tools/serve.mjs 5173 mini
   node tools/serve.mjs 5174 webgal
   ```

   重点看：入口能不能进、每个分支的结局都能到、选项数量对、输入名字能被后续台词插入、BGM 切换和停止正常。

5. **测试**

   ```bash
   npm test    # 等价于 node --test tests/
   ```

   `tests/` 目录目前还没有用例，这条命令会报 `test failed`（无用例），发布前可以忽略。

6. **缓存**：`webgal/index.html` 会注册 Service Worker（localhost、iOS、Electron 下自动跳过）。它只拦截**带哈希的引擎产物**（`webgal/assets/*-xxxxxxxx.js|css|ttf|woff`），`webgal/game/` 里的剧本、图片、音频**不进缓存**。所以换内容不用担心它；只有在你替换了 `webgal/assets/` 里的引擎文件、而文件名哈希没变时，才需要改 `webgal-serviceworker.js` 里的 `CACHE_NAME`（当前 `webgal-build-assets-v1`）让旧缓存失效。

---

## 6. 常见问题 FAQ

**Q1：打开是白屏 / 一片黑，什么都没有**

按顺序查：

1. 地址对不对。WebGAL 是 `…:5174/`（根目录有 `index.html`），mini 是 `…:5173/`；`node tools/serve.mjs 5174 webgal` 里第二个参数漏了就会 404。
2. 打开 F12 → Console。WebGAL 会把启动期错误收集到 `window.__galErrors`，直接执行 `__galErrors` 就能看到第一条错。
3. WebGAL 白屏但标题是「琥珀之夏 · galgame-h5 (WebGAL)」→ 多半是 WebGL 或资源问题（见 Q5、Q2）。
4. mini 白屏且 Console 有 `加载失败 demos/demo/script/main.json（HTTP 404）` → 编译产物没生成，见 §5 第 1 步。
5. 两条路线的 `index.html` 都引用了一个 `builda-sdk.js`（创游宿主在生产环境注入），本地直开时会有一次 404 和一句 `未检测到创游 SDK` 的提示，这是正常的，引擎会走本地降级实现（localStorage 存档 / HTMLAudio 播放）。

**Q2：没有声音（BGM 不响）**

- mini：剧本里的音频名**建议带扩展名**。不带时引擎会补 `.mp3`（`@bgm bgm/summer` → `audio/bgm/summer.mp3`），写成 `.ogg` 则会原样去找 ogg——iOS Safari 不支持，真机上是静音。Network 面板里看那条音频是不是 404 最快。
- WebGAL：写 `bgm:summer.mp3`，文件名要在 `webgal/game/bgm/` 里真实存在；`playEffect:` 的音频在 `webgal/game/vocal/`，别放错目录。
- 浏览器自动播放策略：第一次交互（点标题）之后才允许出声，这是正常的，本地点一下「开始游戏」就有声音了。
- 系统音量 / 静音开关（iOS 的侧边静音键）也别忘了。

**Q3：立绘不见了**

- mini：`@char` 第二段是 `game.json` → `characters.<id>.sprites` 里的**表情键**（`normal`、`smile`、`blush`、`sad`），不是文件名；映射的值才是 `res/img/char/` 下的文件名（不带扩展名）。
- WebGAL：`changeFigure:yuki-normal.png` 要写到扩展名，且文件在 `webgal/game/figure/`。
- 之前写过 `changeFigure:none` 或 `@hide` 之后，要再显示一次；`@hide *` 会清空所有立绘。
- 图片扩展名和 `game.json` 的 `imageExt` 不一致也会「消失」（其实是 404）：示例用 SVG，所以 `imageExt` 是 `"svg"`；换成 PNG 立绘就要把它改成 `"png"` 或删掉走自动探测。

**Q4：点了「开始游戏」没反应**

- mini：剧本第一句之前的指令是不是 `@label start`？标签名要和引擎的起始标签一致（默认 `start`）；`main.json` 是旧的（改过 `.gal` 没重编译）也会表现为「点进去还演旧剧情/立刻结束」。
- 检查 Console 有没有 `剧本有 N 处错误`：`@if` 缺 `@endif`、选项缺 `->` 都会让整份剧本加载失败，此时按钮点了当然没反应。
- WebGAL：点不动通常是还在落地页（需要点一下屏幕），或者 `game/scene/start.txt` 读不出来（Network 里看 `game/scene/start.txt` 是否 404）。

**Q5：Console 报 `WebGL unsupported in this browser`**

WebGAL 4.7.0 依赖 WebGL。出现在：无 GPU 的无头浏览器 / 自动化环境、关闭了硬件加速的桌面 Chrome、很旧的 WebView 内核。真机 Chrome / Safari / 微信内置浏览器一般正常。处理办法：换个正常浏览器、在 `chrome://settings` 里打开「使用硬件加速」，或在手机上测。mini 路线用 DOM + CSS 渲染，不需要 WebGL，可以直接当兜底。

**Q6：iOS 上没有声音 / 声音要延迟一下才出来**

- iOS Safari 只允许在用户手势之后播音频，所以必须真的点过（「开始游戏」）。
- iOS 不支持 ogg：素材统一用 mp3（示例与 WebGAL 都是 mp3）。
- 手机侧边静音开关打开时，网页音频会被静音（iOS 的已知行为），先关掉静音键。
- 在创游 App 里跑时音频走宿主原生声道，不受浏览器自动播放策略影响，行为可能和 Safari 直开不一样。

**Q7：手机上画面错位 / 竖屏看着是歪的**

WebGAL 的 `webgal/index.html` 会按 2560×1440 目标分辨率做等比缩放，竖屏时整体旋转 90°，看起来「歪」是设计如此（iOS 例外，不旋转）。mini 是自己算布局，竖屏是正常竖屏。要求手机只看竖屏时，优先用 mini 路线或给 WebGAL 换自定义界面模板。

**Q8：改了剧本刷新却没变化**

三种可能：① mini 改的是 `.gal`，页面读的是 `main.json`，要重编译；② 浏览器缓存，强刷（`Ctrl/Cmd + Shift + R`）或开 DevTools 的 Disable cache；③ 换了引擎文件但 `webgal/assets/` 里文件名哈希没变，Service Worker 还在喂旧的（见 §5 第 6 条）。`webgal/game/` 里的剧本不受 Service Worker 影响。

**Q9：端口被占用（`EADDRINUSE`）**

换一个端口就行：`node tools/serve.mjs 5175 mini`。两条路线不要用同一个端口，因为它们是两个不同的站点根。
