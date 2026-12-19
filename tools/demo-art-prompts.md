# 示例素材是怎么来的（可复现）

示例《琥珀之夏》的图片是 AI 生成的真实 galgame 风格素材，不是程序画的几何占位图。
仓库只放成品（webp），这里留生成提示词与后处理步骤，方便替换成自己的设定时照做。

模型：`gpt-image-2.6-sunburst`（走 `https://api.ginka.cloud/v1/images/generations`，`quality: high`）。

## 1. 背景（1536×1024）

| 文件 | 提示词 |
|---|---|
| `school_gate.webp` | Japanese visual novel background art, summer afternoon at a Japanese high school front gate, bright blue sky with cumulus clouds, cicada summer, sunflowers and green trees, school building behind the gate, anime background painting style, clean detailed, no people, no text, 16:9 |
| `classroom.webp` | Japanese visual novel background art, empty high school classroom in summer afternoon, warm sunlight streaming through windows, wooden desks and chairs in perspective, green blackboard, curtains gently blowing, dust motes in the light, anime background painting style, clean detailed, no people, no text |
| `rooftop.webp` | Japanese visual novel background art, school rooftop at sunset, orange and pink dusk sky with golden clouds, distant small town and a river far below, chain-link fence along the edge, water tank silhouette, dramatic warm backlight, anime background painting style, clean detailed, no people, no text |
| `title.webp` | Key visual background for a visual novel, summer twilight seen from a school rooftop, golden amber light flooding the sky, huge cumulonimbus clouds catching last sunlight, distant town glowing warmly, nostalgic bittersweet atmosphere, anime background painting, no people, no text, wide cinematic composition |

## 2. 立绘差分（2×2 表情表）

一次生成 2×2 的「同一角色、同一姿势、四种表情」横拼图，再按格子切开——
这样四个表情的发型、服装、光照天然一致，不会像分开生成那样「换脸」。

**雪乃**（输出 `1024×1536`，切完每格 `512×768` → 放大到 `800×1200`）：

> Anime visual novel character expression sheet of one same character, exactly 2x2 grid of four full-body standing sprites with identical pose and outfit. Character: 17 year old Japanese high school girl, long pastel pink hair with straight bangs and side locks, violet eyes, navy sailor-style school uniform with white collar and red ribbon, pleated skirt, white socks, dark loafers. Expressions: top-left gentle neutral, top-right bright happy smile, bottom-left shy blush looking away, bottom-right sad downcast eyes. Clean transparent background, each sprite centered in its own quarter with empty space between them, no grid lines, no text, no labels, cel shaded anime illustration, crisp lineart, full body visible head to toe.

**莲**（纯绿幕背景 `#00FF00`，方便抠图）：

> Anime visual novel character expression sheet of one same character, exactly 2x2 grid of four full-body standing sprites with identical pose and outfit. Character: 17 year old Japanese high school boy, short neat black hair, calm blue eyes, white short-sleeve school shirt with dark blue tie, dark navy trousers, black shoes, one hand in pocket. Expressions: top-left cool neutral, top-right warm gentle smile, bottom-left serious frown, bottom-right surprised wide eyes. Pure solid chroma green background (#00FF00), flat uniform green with no shadows or gradients, each sprite centered in its own quarter with empty space between them, no grid lines, no text, no labels, cel shaded anime illustration, crisp lineart, full body visible head to toe.

网格与表情的对应（切分时按这个命名）：

| | 左上 | 右上 | 左下 | 右下 |
|---|---|---|---|---|
| 雪乃 | normal | smile | blush | sad |
| 莲 | normal | smile | serious | surprised |

## 3. 后处理

1. **抠背景**：`background: transparent` 在这家网关上实际返回的是「画出来的棋盘格」，所以用 `tools/cutout-demo-art.py` 做边界洪泛抠图：
   - 雪乃：棋盘格是低饱和高亮（R≈G≈B 且 > 200），从四边 flood fill 判定背景；
   - 莲：绿幕，`G - max(R,B) > 40` 为背景，再把残留的绿色通道压到 `max(R,B)+8` 去溢色。
2. **切格子**：`1024×1536` 均分 2×2，每格 `512×768`，LANCZOS 放大到 `800×1200`。
3. **转 webp**：立绘 `q=88`、背景 `q=85`，分别放进
   `mini/demos/demo/assets/res/img/{bg,char}/` 与 `webgal/game/{background,figure}/`。
4. **同步音频**：`bash tools/sync-webgal-assets.sh` 会把 `mini/demos/demo/assets/audio/` 的 mp3 拷到 `webgal/game/`。

## 4. 换成你自己的素材

- 背景：放 `webgal/game/background/` 和 `mini/.../res/img/bg/`，文件名与剧本一致（`changeBg:` / `@bg`）。
- 立绘：`webgal/game/figure/` 和 `mini/.../res/img/char/`，在 `mini/demos/demo/game.json` 的 `characters.<id>.sprites` 里登记「表情 → 文件名」。
- 立绘比例不是 2:3 也没关系：`mini/src/render/stage.js` 会在图片加载后把真实宽高比写进 `--char-ratio`，立绘宽度自动跟高度走（竖屏不再被压小）。
- 用 AI 生成素材时请遵守所用服务与模型的条款。
