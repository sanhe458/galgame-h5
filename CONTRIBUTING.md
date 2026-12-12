# 参与贡献

欢迎提 Issue 和 PR。这个仓库同时维护两条路线，先确认你要动的是哪一边。

## 环境

```bash
node >= 18          # 工具链与测试
python3 + numpy     # 只有重新生成示例素材时需要
ffmpeg              # 素材转码（SVG→PNG、OGG→MP3）
```

不需要 `npm install`，仓库零运行依赖。

## 本地跑起来

```bash
node tools/serve.mjs 5174 webgal   # WebGAL 路线
node tools/serve.mjs 5173 mini     # 轻量路线
node --test tests/*.test.mjs       # 单元测试
```

## 改动范围

| 你想改 | 动这里 | 注意 |
|---|---|---|
| 剧情 | `webgal/game/scene/*.txt` 或 `mini/demos/demo/script/*.gal` | 改完跑 `--check`（mini）；WebGAL 靠试玩确认 |
| 素材 | `webgal/game/{background,figure,bgm,vocal}/` | 位图 PNG/WebP，音频统一 mp3 |
| 轻量引擎逻辑 | `mini/src/**` | 改完补 `tests/` 里的用例 |
| 创游适配 | `webgal/builda-*.js`、`mini/src/sdk/**` | 见 [docs/builda-sdk.md](docs/builda-sdk.md) 的硬规则 |
| WebGAL 引擎本身 | 不建议 | 那是 MPL-2.0 的第三方代码，见 [docs/licensing.md](docs/licensing.md) |

## 约定

- **不要把 `builda-sdk.js` 提交进来**，也不要把它打进发布包。
- **不要自建存档**（localStorage / IndexedDB / cookie）。WebGAL 的那份由 `builda-cloud.js` 搬运，轻量引擎直接写 privateKV。
- **不要加音乐/音效开关**，平台的暂停页统一管理。
- privateKV 的 key 只用 `[A-Za-z0-9_-]`。
- 代码风格：ESM、无分号结尾、2 空格缩进、单引号；浏览器端不用构建步骤，不引运行时依赖。
- 提交信息用中文，说清"改了什么、为什么"。

## PR 检查清单

- [ ] `node --test tests/*.test.mjs` 全绿
- [ ] 两个入口都能打开，剧情能推进到至少第二章
- [ ] 改动涉及存档时，验证过"存档 → 刷新 → 继续游戏"
- [ ] 改动涉及素材时，包体没有明显变大
- [ ] 新增文档已加进 README 的文档表

## 报告问题

贴这几样东西最有用：

1. 哪条路线（`webgal` / `mini`）、哪个文件
2. 浏览器或机型 + 系统版本
3. 控制台报错（WebGAL 路线看 `[builda-boot]`、`[builda-cloud]` 前缀的日志）
4. 复现步骤：从标题页点哪个按钮开始的
