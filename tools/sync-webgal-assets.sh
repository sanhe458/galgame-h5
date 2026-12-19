#!/usr/bin/env bash
# 把 mini/demos/demo 的示例素材同步到 WebGAL 游戏目录。
#
# 示例素材统一是 webp（图片）+ mp3（音频，iOS 不支持 ogg），两边共用一份母版，
# 所以这里只做拷贝，不再转码。改了 mini 侧的素材后重跑一次即可。
#
#   bash tools/sync-webgal-assets.sh

set -euo pipefail
cd "$(dirname "$0")/.."

SRC=mini/demos/demo/assets
DST=webgal/game
mkdir -p "$DST/background" "$DST/figure" "$DST/bgm" "$DST/vocal"

echo "· 背景"
cp "$SRC"/res/img/bg/*.webp "$DST/background/"
ls "$DST/background" | sed 's/^/  /'

echo "· 立绘"
cp "$SRC"/res/img/char/*.webp "$DST/figure/"
ls "$DST/figure" | sed 's/^/  /'

echo "· 音频"
cp "$SRC"/audio/bgm/*.mp3 "$DST/bgm/"
cp "$SRC"/audio/sfx/*.mp3 "$DST/vocal/"
# WebGAL 用 `-v<文件名>` 挂语音，示例里把占位语音命名为 v1.mp3
cp "$SRC"/audio/voice/yuki_01.mp3 "$DST/vocal/v1.mp3"
ls "$DST/bgm" "$DST/vocal" | sed 's/^/  /'

echo
du -sh "$DST"
