# 更新日志

本项目遵循「大版本 . 功能 . 修复 . 微调」的四段编号，正式发布时省略末段为 0。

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
