#!/usr/bin/env bash
# 把 demos/demo 的示例素材转换成 WebGAL 需要的格式：
#   - 背景 1600×900 PNG
#   - 立绘 800×1200 透明 PNG
#   - 音频 ogg → mp3（iOS Safari 不支持 ogg）
#
# 源文件是 tools/make-demo-art.py / make-demo-audio.py 生成的 SVG 与 OGG，
# 这样仓库里只需要放矢量源，位图产物可以随时重新生成。
#
#   bash tools/sync-webgal-assets.sh

set -euo pipefail
cd "$(dirname "$0")/.."

SRC=demos/demo/assets
DST=webgal/game
mkdir -p "$DST/background" "$DST/figure" "$DST/bgm" "$DST/vocal" "$DST/scene"

need_ffmpeg() {
  command -v ffmpeg >/dev/null 2>&1 || {
    echo "需要 ffmpeg" >&2
    exit 1
  }
}
need_ffmpeg

echo "· 背景"
for f in "$SRC"/res/img/bg/*.svg; do
  name=$(basename "$f" .svg)
  ffmpeg -hide_banner -loglevel error -y -i "$f" -vf "scale=1600:900" "$DST/background/$name.png"
  echo "  $name.png"
done

echo "· 立绘"
for f in "$SRC"/res/img/char/*.svg; do
  name=$(basename "$f" .svg)
  ffmpeg -hide_banner -loglevel error -y -i "$f" -vf "scale=800:1200" -pix_fmt rgba "$DST/figure/$name.png"
  echo "  $name.png"
done

echo "· 音频"
for f in "$SRC"/audio/bgm/*.ogg; do
  name=$(basename "$f" .ogg)
  ffmpeg -hide_banner -loglevel error -y -i "$f" -codec:a libmp3lame -qscale:a 4 "$DST/bgm/$name.mp3"
  echo "  $name.mp3"
done
for f in "$SRC"/audio/sfx/*.ogg; do
  name=$(basename "$f" .ogg)
  ffmpeg -hide_banner -loglevel error -y -i "$f" -codec:a libmp3lame -qscale:a 5 "$DST/vocal/$name.mp3"
  echo "  $name.mp3"
done

echo "· 标题图"
ffmpeg -hide_banner -loglevel error -y -i "$SRC/res/img/bg/rooftop.svg" -vf "scale=1920:1080" "$DST/background/title.png"
echo "  title.png"

du -sh "$DST"
