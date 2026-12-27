# 许可证与二次分发

这个仓库是**双许可**的，原因很实际：它里面既有一份自研代码，也有一份官方 WebGAL 运行时的原样分发。

## 1. 分区

| 路径 | 许可 | 说明 |
|---|---|---|
| `mini/`、`tools/`、`docs/`、`tests/`、根目录配置 | **MITNC-1.0** | 本项目自有代码，见根目录 [LICENSE](../LICENSE) |
| `webgal/builda-boot.js`、`webgal/builda-cloud.js` | **MITNC-1.0** | 本项目自有的适配层 |
| `webgal/assets/*`、`webgal/icons/*`、`webgal/manifest.json`、`webgal/webgal-engine.json`、`webgal/webgal-serviceworker.js` | **MPL-2.0** | WebGAL 4.7.0 官方发行包的构建产物，未做实质修改 |
| `webgal/index.html` | **MPL-2.0**（已修改） | 注入了创游 SDK 与启动引导 |
| `webgal/assets/index-*.css` | **MPL-2.0**（已修改） | 三个 `@font-face` 的 `src` 从自带 ttf 改成系统字体 `local()` |
| `webgal/game/**` | 本项目原创内容（MITNC-1.0） | 示例剧本与 AI 生成的素材 |

WebGAL 的许可证原文在 [webgal/LICENSE](../webgal/LICENSE)，来源：<https://github.com/OpenWebGAL/WebGAL>（tag `4.7.0`）。

## 2. MPL-2.0 到底要求什么

三句话能说清：

1. **文件级** copyleft。你改了某个 `.css` / `.html` / `.js`，那个文件必须以 MPL-2.0 继续提供（含源码）。
2. **不传染**整个项目。把 MPL 文件和你自己的 MITNC-1.0 文件放在同一个仓库、同一个压缩包里分发是允许的，你的文件继续用你的许可。
3. 分发二进制/构建产物时，要能让接收者拿到对应源码，并保留许可证与版权声明。

本项目修改的两个文件就是普通文本（HTML/CSS），仓库本身就是它们的源码，所以第 3 条天然满足。文件里也留了修改痕迹：

- `webgal/index.html`：`<title>` 与 `<script>` 注入处有注释说明这是创游适配
- `webgal/assets/index-*.css`：`@font-face` 的 `src` 已改为 `local(...)`，原文件名的 ttf 已不随包分发

## 3. 你发布自己作品时

**只发游戏内容，不发引擎源码**是最常见的做法（打包 `webgal/` 整目录上传创游）。这是允许的：你分发的是 WebGAL 的构建产物，只要：

- 保留 `webgal/LICENSE` 与其中的版权声明；
- 保留页面里的 WebGAL 归属信息（页面底部 "Powered by WebGAL"、`webgal-engine.json` 里的 `maintainer` 字段）；
- 把你对 WebGAL 文件的修改（`index.html`、CSS 字体）以源码形式公开——最简单的方式就是：这个仓库保持公开，并在你的作品说明里给个链接。

如果你想闭源分发并且不想公开修改，那就不要把 `webgal/` 当成自己的代码库来改：把改动收到 `builda-*.js` 这类**新文件**里（本项目就是这么做的：所有逻辑都在两个新的 MITNC-1.0 文件里，`index.html` 只加了几行 `<script>`）。新增文件不受 MPL 约束。

## 4. 商业使用

- MITNC-1.0 部分：对 Anthropic 及其关联方之外的任何人，条款与 MIT 相同，可以商用、可以闭源、可以不署名（保留版权声明即可）；Anthropic 及其关联方不在授权范围内。
- MPL-2.0 部分：可以商用、可以收费，但被修改的 MPL 文件要继续以 MPL 提供。
- 两者都不提供任何担保。

## 5. 名称与商标

"WebGAL" 是 OpenWebGAL 项目的名称。用本仓库做游戏时，不要在作品名、图标、商店描述里让人误以为这是 WebGAL 官方出品；页面底部的 "Powered by WebGAL" 保留即可。同理，创游 / Builda 的名称与图标按平台规则使用。

## 6. 示例素材

`webgal/game/background|figure|bgm|vocal` 与 `mini/demos/demo/assets` 里的图片是 AI 生成的（提示词与后处理见 `tools/demo-art-prompts.md`），音频（BGM/音效/占位语音）由 `tools/make-demo-audio.py` 用正弦波合成。仓库内不含第三方受版权保护的素材，可自由替换。

换成自己的素材时注意：立绘/背景的版权、BGM 的授权范围（很多免费素材只允许非商用）、以及字体（本项目已把 WebGAL 自带字体从分发中移除，改用系统字体，就是为了避开中文字体的授权问题）。
