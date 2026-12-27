# galgame-h5

面向**手机与平板**的 Galgame / 视觉小说 H5 方案，内置**创游（Builda）SDK** 接入：云存档、生命周期、安全区避让、平台原生输入框、资源通道，打包即可上架创游。

仓库提供两条路线，可以在同一个项目里共存、按作品选一条：

| | `webgal/` 运行时路线 | `mini/` 轻量路线 |
|---|---|---|
| 引擎 | 官方 [WebGAL](https://openwebgal.com) 4.7.0（React + PixiJS） | 本项目自研（零依赖，原生 DOM/CSS） |
| 功能 | 立绘差分、Live2D、特效、流程图、鉴赏、回想、自动/快进、存读档、语言切换 | 对话、立绘、分支、变量、存读档、历史、自动/快进、标题页 |
| 剧本 | WebGAL 脚本（可用 WebGAL Terre 可视化编辑器） | 精简 DSL（`.gal`） |
| 体积 | ≈4.0 MB（引擎 2.0 MB + 示例内容 1.9 MB，已剔掉 37 MB 中文字体） | ≈420 KB 全量，含素材 |
| 适合 | 想直接拿到成熟 galgame 体验、需要复杂演出 | 包体敏感、要深度定制 UI、或只做短篇 |
| 许可 | MPL-2.0（原样保留） | MITNC-1.0 |

两条路线都已经接好创游 SDK，见 [docs/builda-sdk.md](docs/builda-sdk.md)。

## 效果

示例《琥珀之夏》用的是 AI 生成的真实 galgame 素材（背景 / 立绘差分，见 `tools/demo-art-prompts.md`），
截图均为本地实际运行截取。

**WebGAL 路线**（`webgal/`）—— 官方模板标题页，右侧控制栏由引擎自带：

![WebGAL 标题页](docs/screenshots/webgal-title.png)

**轻量路线**（`mini/`）—— 标题页 / 对白 / 选择支 / 双立绘天台：

| 标题页 | 校门对白 |
|---|---|
| ![mini 标题页](docs/screenshots/mini-title.png) | ![mini 校门对白](docs/screenshots/mini-dialogue.png) |
| ![mini 选择支](docs/screenshots/mini-choice.png) | ![mini 天台](docs/screenshots/mini-rooftop.png) |

手机竖屏（430×932）：

| 标题页 | 对白 | 选择支 |
|---|---|---|
| ![手机标题](docs/screenshots/mini-mobile-title.png) | ![手机对白](docs/screenshots/mini-mobile-dialogue.png) | ![手机选择](docs/screenshots/mini-mobile-choice.png) |

---|---|
| ![mini 标题页](docs/screenshots/mini-title.png) | ![mini 对白](docs/screenshots/mini-dialogue.png) |

截图来自本地示例《琥珀之夏》，素材是 `tools/make-demo-*.py` 程序生成的占位图。

---

## 快速开始

```bash
git clone https://github.com/sanhe458/galgame-h5.git
cd galgame-h5

# 路线一：WebGAL 运行时（推荐先看这个）
node tools/serve.mjs 5174 webgal      # 打开 http://localhost:5174/
# 首屏 → 选“简体中文” → 标题页 → 开始游戏

# 路线二：轻量引擎
node tools/serve.mjs 5173 mini        # 打开 http://localhost:5173/
```

手机连同一个 Wi-Fi，用启动时打印的局域网地址就能在真机上看效果（比如 `http://192.168.1.25:5174`）。

示例作品《琥珀之夏》包含：标题页、章节卡、两个场景、三条分支、变量与条件结局、输入玩家名字、BGM/音效、立绘表情切换。

---

## 目录结构

```
galgame-h5/
├── webgal/                 WebGAL 4.7.0 运行时（MPL-2.0）+ 创游适配
│   ├── index.html          已注入 builda-sdk.js / builda-cloud.js / builda-boot.js
│   ├── builda-boot.js      ready → 恢复云存档 → 启动引擎 → 开启自动存档推送
│   ├── builda-cloud.js     IndexedDB ↔ privateKV 云存档桥
│   ├── assets/             引擎构建产物（CSS 里的中文字体已改为系统字体）
│   └── game/               游戏内容：scene/ background/ figure/ bgm/ vocal/ config.txt
├── mini/                   轻量引擎（MITNC-1.0）
│   ├── src/                core/ render/ audio/ sdk/ input/ styles/
│   ├── demos/demo/         示例作品（game.json + script/main.gal + assets）
│   └── index.html
├── tools/
│   ├── serve.mjs           零依赖静态服务器（可指定目录与端口）
│   ├── galc-mini.mjs       `.gal` 剧本编译器 / 语法检查
│   ├── make-demo-art.py    生成示例矢量素材（SVG）
│   ├── make-demo-audio.py  合成示例 BGM 与音效
│   └── sync-webgal-assets.sh  把示例素材转成 WebGAL 要的 PNG + mp3
├── docs/                   文档（见下方索引）
├── tests/                  Node 单元测试
└── LICENSE                 MITNC-1.0（另有 webgal/LICENSE 为 MPL-2.0）
```

---

## 接入创游（Builda）

三条硬规则，两条路线都遵守：

1. **`Builda.runtime.ready()` 必须是启动后的第一件事**。宿主用原生加载遮罩挡住画面，30 秒内收不到 `ready` 会直接关掉游戏。
   - `webgal/builda-boot.js` 在 `import` 引擎主 chunk 之前先 `await ready()`
   - `mini/src/galgame.js` 的 `createGame()` 里，`createBridge()` 之后第一行就是 `await bridge.ready()`
2. **存档只能走 `privateKV`**，不许自己建 localStorage / IndexedDB 存档。
   - WebGAL 用 localforage（默认落 IndexedDB），所以 `webgal/builda-cloud.js` 做整库搬运：启动时把 privateKV 的快照写回 IndexedDB，运行中把 IndexedDB 导出成分片写回 privateKV（每片 30 KB，最多 58 片）
   - mini 直接按槽位读写 `privateKV`，key 如 `gal_slot_1`
3. **不自建音乐/音效开关**。平台的暂停页统一管音量，游戏里再放一个开关会和它对冲。

另外：`builda-sdk.js` 不要打包进发布包，由宿主按清单注入；本地开发时它 404 也不影响——两条路线都会自动降级成浏览器模式（localStorage + HTMLAudio），方便调试。

细节： [docs/builda-sdk.md](docs/builda-sdk.md) · [docs/save-bridge.md](docs/save-bridge.md)

---

## 移动端

- **安全区与胶囊**：刘海、Home 指示条、右上角 160×32 的平台悬浮胶囊都要避让。WebGAL 侧由引擎处理舞台 letterbox；mini 侧把 `safeArea()`/`capsuleMenuRect()` 量成 CSS 变量（`--sa-*`、`--capsule-avoid`）。
- **DPR 上限**：宿主按机型追加 `?dpr=1|2|3`，页面必须在任何渲染之前覆写 `devicePixelRatio`（`mini/index.html` 顶部那段就是）。
- **横竖屏**：WebGAL 是 16:9 横屏引擎（`manifest.json` 里 `orientation: landscape`），mini 是响应式通吃。手机上优先引导横屏。
- **音频**：iOS Safari 不支持 ogg，素材统一 mp3（`tools/sync-webgal-assets.sh` 会自动转）。
- **字体**：WebGAL 官方包带 37 MB 中文字体，本项目已改成系统字体并删掉字体文件，需要原版观感时按 [docs/mobile.md](docs/mobile.md) 加回。
- **低版本 WebView**：mini 已去掉对 `inset`、flex `gap`、`backdrop-filter` 的依赖（Chrome 80 一档 / X5 内核也能看到完整的对话框底板）；WebGAL 路线需要较新的内核（WebGL2）。详见 [docs/mobile.md](docs/mobile.md)。

细节： [docs/mobile.md](docs/mobile.md)

---

## 换成自己的游戏

**WebGAL 路线**（改这四个地方就够）：

1. `webgal/game/scene/start.txt` —— 入口剧本（`changeScene:` 接后续章节）
2. `webgal/game/{background,figure,bgm,vocal}/` —— 素材，文件名与剧本里一致
3. `webgal/game/config.txt` —— 作品名、标题图、标题 BGM
4. `webgal/game/template/` —— 想换 UI 风格时替换（官方 12 个界面模板，见 WebGAL 文档）

**轻量路线**：`mini/demos/demo/game.json`（角色与素材路径）+ `mini/demos/demo/script/main.gal`（剧本），改完跑 `node tools/galc-mini.mjs ... --check` 验证语法。

---

## 发给玩家 / 上架创游

1. 跑一次素材同步与剧本检查：`bash tools/sync-webgal-assets.sh`、`node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check`
2. 把对应目录（`webgal/` 或 `mini/` 的内容）打成 zip
3. 用创游发布工具 `builda create-draft` / `update-draft` 上传，走草稿试玩 → 提审

清单与注意事项： [docs/publishing.md](docs/publishing.md)

---

## 文档

| 文档 | 内容 |
|---|---|
| [quickstart.md](docs/quickstart.md) | 环境要求、三条上手路径、目录说明、FAQ |
| [scripting.md](docs/scripting.md) | WebGAL 剧本语法与 mini DSL 对照、常见错误排查 |
| [builda-sdk.md](docs/builda-sdk.md) | 创游 SDK 接入：ready / 云存档 / 音频 / 安全区 / 埋点 |
| [save-bridge.md](docs/save-bridge.md) | WebGAL 云存档桥的原理、分片规则、排错 |
| [mobile.md](docs/mobile.md) | 安全区、手势、性能、字体、真机调试、上线检查清单 |
| [mini-engine.md](docs/mini-engine.md) | 轻量引擎的 DSL、JS API、配置、存档格式 |
| [publishing.md](docs/publishing.md) | 打包、草稿、提审、常见驳回原因 |
| [licensing.md](docs/licensing.md) | 双许可分区：哪些是 MITNC-1.0，哪些是 MPL-2.0，怎么二次分发 |

---

## 许可证

- 本项目自有代码（`mini/`、`tools/`、`docs/`、`webgal/builda-*.js`）: **MITNC-1.0**（MIT + No Claude），见 [LICENSE](LICENSE)
- `webgal/` 下的 WebGAL 运行时: **MPL-2.0**，见 [webgal/LICENSE](webgal/LICENSE)，来源 https://github.com/OpenWebGAL/WebGAL

两者可以一起分发：MPL-2.0 是文件级 copyleft，只约束被修改过的 WebGAL 文件（本项目改了 `webgal/index.html` 并替换了 CSS 里的字体声明，这两处仍按 MPL-2.0 提供，源码即本仓库）。细则见 [docs/licensing.md](docs/licensing.md)。

---

## 致谢

- [WebGAL](https://github.com/OpenWebGAL/WebGAL) —— 网页端视觉小说引擎，本项目的 `webgal/` 路线基于其 4.7.0 发行版
- [创游 Builda](https://ai.builda.game) —— 提供 H5 游戏宿主、云存档与发布链路
- 示例素材（《琥珀之夏》的立绘、背景、BGM）由 `tools/make-demo-*.py` 程序生成，无第三方版权
