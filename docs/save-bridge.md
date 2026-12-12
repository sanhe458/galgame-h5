# WebGAL 云存档桥

`webgal/builda-cloud.js` 干一件事：把 WebGAL 的本地存档搬进创游的 `privateKV`，再搬回来。

---

## 1. 为什么需要这一层

WebGAL 4.x 用 [localforage](https://localforage.github.io/localForage/) 存存档，localforage 在浏览器里优先落到 **IndexedDB**：

```
database: localforage
objectStore: keyvaluepairs
```

创游的规则是：**游戏自己维护的存档必须走 `Builda.privateKV`**。绕过它写 localStorage/IndexedDB 的数据在平台看来是"游戏私货"——玩家在创游里重置存档时清不掉，换设备也不会跟着走。

另外 privateKV 是同步不友好的异步 API，而 WebGAL 的存档读写是同步风格的，直接改引擎内部（`packages/webgal/src/Core/storage/*`）等于 fork 一份 yearly 维护成本很高的代码。所以选择**外挂搬运**：

```
启动   privateKV ──读分片──► 拼 JSON ──写──► IndexedDB ──► WebGAL 正常读档
运行   IndexedDB ──导出──► JSON ──切片──► privateKV（防抖/定时/页面隐藏）
```

好处：WebGAL 升级只要主 chunk 文件名变一下，桥本身不用改。

---

## 2. 时序

`webgal/builda-boot.js` 是唯一的启动入口（`index.html` 里原来的 `<script type="module" src="./assets/index-*.js">` 已换成它）：

```
1. waitForSdk(1200ms)             没有宿主就跳过后面所有 SDK 步骤
2. await Builda.runtime.ready()   宿主遮罩放行
3. await __buildaCloud.restore()  云端快照写回 IndexedDB
4. await import(引擎主 chunk)      WebGAL 起来，此时它读到的是恢复后的存档
5. __buildaCloud.startAutoPush()  开启自动上传
```

第 3 步必须早于第 4 步：WebGAL 在初始化的瞬间就会读存档列表来决定标题页显不显示"继续游戏"。晚了就看不到入口。

---

## 3. 分片协议

| key | 内容 |
|---|---|
| `gal_wg_meta` | `{"chunks":3,"bytes":70000,"savedAt":1734…,"engine":"webgal"}` |
| `gal_wg_0` … `gal_wg_N` | 按 UTF-8 字节切分的存档 JSON 片段，每片 ≤ 30000 字节 |

限制来自 privateKV：单值 32 KB、单批 32 key、每玩家每游戏 100 key。这里留出余量后取：

- `CHUNK_BYTES = 30000`
- `MAX_CHUNKS = 58`（约 1.7 MB，加上 meta 不越过 100 key 上限）

超过 58 片时**放弃这次上传**并 `console.warn`。理由：写一半失败会得到"半截存档"，比保留上一版旧存档糟得多。真遇到这种情况，说明存档里塞了太多 base64 缩略图，应该关掉存档截图或缩小尺寸。

---

## 4. 触发时机

| 时机 | 说明 |
|---|---|
| 防抖 1.5 s | 点到存档类按钮后触发（监听 `[class*="save"]` 的点击） |
| 每 10 s | 定时兜底，导出后与上次内容比对，没变就不写 |
| `visibilitychange` → hidden | 切后台/锁屏前立刻推一次 |
| `pagehide` | 关闭页面前的最后一次机会 |

写入前会先 `JSON.stringify` 整个库并和 `lastPushed` 比较，没变化直接返回，所以定时器不会产生无谓的写。

## 5. 什么时候它不工作

| 情况 | 表现 |
|---|---|
| 本地浏览器直开（没有 `window.Builda`） | `restore()` 打一行日志后跳过，自动推送不启动 |
| 第一次玩（云端没有 `gal_wg_meta`） | 正常按新游戏启动，第一次存档后自动上传 |
| IndexedDB 被其它标签页占用 | `onblocked` 警告，本次不上传 |
| 存档 > 1.7 MB | 打警告，不上传 |
| 玩家在平台里重置存档 | privateKV 被清空，下次启动就是新游戏（IndexedDB 里的旧数据仍在本地，但不影响） |

## 6. 怎么验证

浏览器控制台里看这几行（正常流程）：

```
[builda-cloud] 没有创游 SDK，跳过云存档恢复（本地浏览器模式）
[builda-cloud] 云端还没有存档，按新游戏启动
[builda-cloud] 已上传存档 6 项 / 34 KB
[builda-cloud] 已恢复 6 项存档（34 KB）
```

手动验证完整链路（真机 / 有 mock 的环境）：

```js
// 1. 制造一个存档
await window.Builda.privateKV.get('gal_wg_meta')            // 应该是 {ok:true,data:{...}} 或 null
// 2. 手动推一次
await window.__buildaCloud.push(true)
// 3. 清掉 IndexedDB 再刷新，看是否恢复
indexedDB.deleteDatabase('localforage'); location.reload()
// 4. 恢复后应该看到“继续游戏”
```

本地没有 `Builda` 时，可以先用 `webgal/builda-cloud.js` 里的 `restore/push` 单独调试分片逻辑，或者直接在 mini 路线里验证 privateKV 的读写（那边封装更薄）。

## 7. 想改参数

都在 `webgal/builda-cloud.js` 顶部：

```js
const KEY_HEAD = 'gal_wg_meta'   // 换了名字等于换一份云存档，谨慎
const CHUNK_BYTES = 30000        // 不要超过 32000
const MAX_CHUNKS = 58            // 与 CHUNK_BYTES 一起决定上限（约 1.7MB）
const PUSH_DEBOUNCE = 1500
const PUSH_INTERVAL = 10000
```

`KEY_HEAD` 和分片前缀只用 `[A-Za-z0-9_-]`，不要加 `.`、`:`、空格或中文。

## 8. 和"关掉存档截图"的关系

WebGAL 的存档缩略图是一张 base64 PNG，单个存档几十到几百 KB。10 个槽位 + 快存快读全填满时很容易超过 1.7 MB。

如果作品确实需要这么多槽位，两个做法：

1. 在 `webgal/game/config.txt` 或模板里关掉存档缩略图（WebGAL 的界面模板可配置）；
2. 把 `MAX_CHUNKS` 提到 90（仍受 100 key 上限约束，且要注意平台对写入体积的实际限制），并接受更慢的同步。

推荐第 1 种：手机上一屏也看不了那么多槽位，缩略图收益不大。
