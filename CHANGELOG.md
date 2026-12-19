# 更新日志

本项目遵循「大版本 . 功能 . 修复 . 微调」的四段编号，正式发布时省略末段为 0。

## 0.3.0 — 2026-12-19

示例素材升级为真实图，剧本覆盖全部效果，并补上低版本 WebView 兼容。

### 素材（AI 生成，真实 galgame 风格）

- 背景 4 张（校门 / 教室 / 天台 / 标题黄昏）+ 立绘 8 张（雪乃 4 表情、莲 4 表情），全部为 AI 生成的位图
  （模型 `gpt-image-2.6-sunburst`，提示词与后处理见 `tools/demo-art-prompts.md`），转 webp 后
  mini 1.6 MB、webgal/game 2.4 MB
- `tools/cutout-demo-art.py`：棋盘格 / 绿幕差分图抠成透明 PNG（边界洪泛 + 去绿溢色）
- 立绘改为 2×2 表情表一次生成再切格，保证同角色各表情一致
- `tools/sync-webgal-assets.sh` 改为直接拷贝 webp/mp3（不再从 SVG/OGG 转码）
- 新增占位语音 `audio/voice/yuki_01.mp3`（WebGAL 侧为 `vocal/v1.mp3`）

### 剧本（全效果）

- **mini `main.gal`**：重写为全效果测试剧本，覆盖全部 28 种 DSL 指令与 `{w}/{p}/{v}` 内联标记，
  含 2 个选择支（第二个带条件选项 `[if trust >= 2]`）、`@call/@return` 子程序、三结局
- **WebGAL `start.txt` / `chapter2.txt`**：补上 `intro`、`unlockBgm/unlockCg`、冲击波转场、
  `enter-from-left/right`、`pixiPerform:rain`、`setAnimation:shake`、语音 `-vv1.mp3`、条件分支、三结局
- 自动通关验证：113 步走完好结局，`chapter/bg/char/sfx/voice/hide/shake/flash/track/save/ui` 全部触发，无 JS 报错

### 低版本 WebView 兼容（mini）

- 全部 `inset` 展开为四方向；flex `gap` 改为相邻子项 margin；grid 用 `grid-gap`
- `backdrop-filter` 收入 `@supports`，基础底色提到 0.94/0.97——旧内核也能看到清晰的对话框底板
- `min()/max()/clamp()` 改为固定值 + 渐进覆盖；安全区派生 padding 由 `stage.js` 计算写入
- `:focus-visible` 拆出合并选择器；`place-items` 改 `align-items + justify-items`
- **立绘尺寸模型**：高度 `--char-height × 1vh`、宽度 = 高度 × 图片真实比例（图片加载后写入 `--char-ratio`），
  修掉竖屏下绝对定位 shrink-to-fit 把立绘压成 215px 小图的问题；竖屏 `--char-height: 58`
- 宿主探测等待 4 s → 1.5 s
- 文档：`docs/mobile.md` 新增「低版本 WebView 兼容」一节（含兼容范围与 esbuild 转译示例）

### 其它

- README 效果段换为真实素材截图（桌面 4 张 + 手机竖屏 3 张 + WebGAL 标题页）
- 文档与素材相关的 svg/ogg 描述同步为 webp/mp3

## 0.2.1 — 2026-12-12

子代理复核文档时发现的真实缺陷，一并修掉。

### 修复

- **存档丢变量**：`snapshot()` 只存了视觉状态，`vars`/`callStack` 没带上，读档后变量全部归零。现在会一起写进快照
- **示例没声音**：`@bgm bgm/summer` 会被补成 `.mp3`，而素材是 `.ogg`，本地跑 demo 一直静音。示例音频统一改为 mp3（iOS Safari 也不支持 ogg），剧本写全扩展名
- **素材脚本路径错**：`make-demo-art.py` / `make-demo-audio.py` / `sync-webgal-assets.sh` 的源目录指向仓库根的 `demos/`，实际在 `mini/demos/`，直接跑会找不到文件
- **表情缺映射**：`yuki-surprised` 有图但 `game.json` 里没登记，剧本取不到
- 版本号统一到 0.2.0（`package.json` / `mini/src/galgame.js` / `game.json`）
- `galc-mini.mjs` 头部注释里的命令名少了 `-mini`
- `mini/index.html` 里一个没有任何 CSS 消费的 `gal-lite` 标记

### 文档

- 音频示例全部改为 mp3，去掉"本地没有 BGM"这类已过时的说明
- 补上 `docs/screenshots/` 三张截图与 README 的效果段

## 0.2.0 — 2026-12-12

把仓库从"自研引擎"升级成"两条路线"，并把创游接入做完整。

### 新增

- **`webgal/` 路线**：接入 WebGAL 4.7.0 运行时（MPL-2.0），包含完整的标题页、存读档、回想、鉴赏、自动/快进、语言切换
- **`webgal/builda-boot.js`**：启动引导 —— `ready` → 恢复云存档 → 加载引擎 → 开启自动推送
- **`webgal/builda-cloud.js`**：IndexedDB ↔ 创游 `privateKV` 云存档桥，30 KB 分片、最多 58 片、四个推送时机
- **示例作品《琥珀之夏》**（WebGAL 版）：两章、三条分支、条件结局、输入玩家名字
- **文档 8 篇**：quickstart / scripting / builda-sdk / save-bridge / mobile / mini-engine / publishing / licensing
- **单元测试 43 个**：表达式求值、剧本编译、存档分片、状态与内联标记
- `tools/sync-webgal-assets.sh`：把 SVG/OGG 源素材转成 WebGAL 需要的 PNG/mp3

### 变更

- 原自研引擎整体移入 `mini/`，对外 API 不变
- **包体**：删掉 WebGAL 自带的 37 MB 中文字体，`@font-face` 改为系统字体，`webgal/` 从 39 MB 降到 2.0 MB（引擎）+ 1.9 MB（示例内容）
- `tools/galc.mjs` 改名为 `tools/galc-mini.mjs`，`-o` 参数解析修正
- `tools/serve.mjs` 支持第二个参数指定要服务的目录

### 修复

- 存档分片：删除存档时只删主键，分片残留在 privateKV 里（`SaveStore._removeRaw`）
- 打字机：点击"立即显示"时 `cancelAnimationFrame` 让 Promise 悬挂，对话卡死
- 手势：双击判定（280 ms）会吃掉快速连点的推进操作，已移除双击收起 UI
- 启动：`createGame()` 内部 `await start()` 会挂到整部剧结束，页面初始化被阻塞
- 立绘：`el()` 用 `Object.assign` 写 CSS 变量无效，导致角色站位全部叠在中间

## 0.1.0 — 2026-12-12

首个版本：自研零依赖视觉小说引擎。

- 剧本 DSL（`.gal`）+ 编译器，`if/elif/else` 编译成条件跳转，存档只需存一个 pc
- 打字机、立绘表情/站位/转场、背景交叉淡入、震屏、闪白、章节卡
- 选择支（条件、赋值）、变量、历史记录、自动播放、快进已读
- 存档 11 槽（1-9 / auto / quick），已读记录按文本哈希
- 创游 SDK 适配层 + 无宿主时的本地降级
- 移动端：安全区、胶囊避让、手势、断点、DPR 上限
