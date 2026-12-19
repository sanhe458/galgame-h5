# 打包与发布（创游 Builda）

目标：把作品变成一个能在创游 App 里跑、存档走云端的发布包。

---

## 1. 发布包里应该有什么

### WebGAL 路线

```
你的作品/
├── index.html             (*) 必须是注入过 builda 的那个
├── builda-boot.js         (*)
├── builda-cloud.js        (*)
├── assets/                引擎构建产物（CSS 已换系统字体）
├── icons/
├── manifest.json
├── webgal-engine.json
├── webgal-serviceworker.js
└── game/
    ├── config.txt
    ├── scene/*.txt
    ├── background/ figure/ bgm/ vocal/
    ├── animation/ template/
    └── userStyleSheet.css
```

**不要**把 `builda-sdk.js` 打进去：宿主会注入 release 版。

### 轻量路线

```
你的作品/
├── index.html
├── src/                   (mini/src 全部)
└── demos/demo/            或你自己的 game.json + script + assets
```

---

## 2. 发布前检查

```bash
# 1. 剧本语法
node tools/galc-mini.mjs mini/demos/demo/script/main.gal --check     # 轻量路线
# WebGAL 的剧本没有本地校验器，靠 builda dev 试玩确认

# 2. 素材同步（改了 mini 侧素材后必跑）
bash tools/sync-webgal-assets.sh

# 3. 本地跑一遍两个入口
node tools/serve.mjs 5174 webgal
node tools/serve.mjs 5173 mini

# 4. 包体
du -sh webgal mini
```

清单（手机端最容易出问题的地方）：

- [ ] 真机打开过一次，加载遮罩正常消失（说明 `ready` 到位）
- [ ] 标题页 → 开始游戏 → 存档 → 杀掉 App → 重进 → 继续游戏能回到原处
- [ ] 输入名字用的是平台原生输入框，有输入法候选词
- [ ] 右上角平台胶囊没有被自己的按钮压住
- [ ] 手机横屏/竖屏都试过（WebGAL 要横屏）
- [ ] 所有音频是 mp3（ogg 在 iOS 无声）
- [ ] 包体小于平台限制（素材多时优先压图片，其次拆音频）
- [ ] 存档体积没超过分片上限（WebGAL 桥约 1.7 MB）

---

## 3. 上传

用创游的 Builda CLI（在项目里通常是 `./.builda-agent/builda`）：

```bash
# 首次
./.builda-agent/builda create-draft --name "作品名"
# 之后每次更新
./.builda-agent/builda update-draft
# 提审
./.builda-agent/builda submit --note "1.0.1版本更新日志：
- 修了存档偶尔丢失
- 调整了标题页排版"
```

几个实测会踩的坑（与 CLI 版本有关，按你的版本为准）：

- 首次提审要 `--accept-pact`，做完联邦标识后**每次** `submit` 都要带
- 标签 id 有固定前缀：玩法 `3____xxx`、题材 `2____xxx`、美术风格 `4____xxx`，写错报 `invalid_tag`
- 重复提审返回 `submit=already_in_review`，不会重复建审核
- 提审后 `review-final=approved` 才表示新版本对玩家可见

---

## 4. 常见驳回/失败原因

| 现象 | 原因 | 处理 |
|---|---|---|
| 上传超限 | 包体过大 | 压图片、删多余字体、音频降码率 |
| 打开白屏 | 路径写错/主 chunk 缺失 | 对齐 `builda-boot.js` 里的 `import('./assets/index-*.js')` 与实际文件名 |
| 打开后立刻退出 | 没调 `ready` | 见 [builda-sdk.md](builda-sdk.md) 第 2 节 |
| 存档不跨设备 | 写到了 localStorage | 必须走 privateKV |
| 没有声音 | ogg 素材 | 转 mp3（示例已统一 mp3） |
| 审核被拒：疑似侵权素材 | 用了来源不明的立绘/BGM | 换素材，保留授权凭证 |

---

## 5. 版本号与更新日志

建议四段式（与创游生态里常见做法一致）：

```
大版本 . 中等更新 . 小更新 . 微更新
```

- 第 1 段：整体改版
- 第 2 段：新章节 / 新玩法
- 第 3 段：日常修复（默认打这段）
- 第 4 段：极小改动，一般留 0

更新日志写人话，别堆参数：

```
1.1.0版本更新日志：
- 新增第二章
- 修了读档后背景不恢复
```

---

## 6. 发布之后

- 云存档只在**正式发布的游戏**里跨设备生效；草稿试玩期间的存档可能不会带到线上。
- 玩家在平台里重置存档只会清 privateKV，所以自建存档的数据会残留——这也是必须用 privateKV 的原因。
- 想看玩家行为，用 `trackEvent` 埋点，再用 `builda diagnostics game-events` 查询（需要 App ≥ 1.87.2）。
