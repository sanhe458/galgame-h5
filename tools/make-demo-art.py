#!/usr/bin/env python3
"""
生成示例用的矢量素材（SVG）。

为什么用程序画：示例仓库不能塞别人的立绘，也最好不要塞二进制大图。
这里生成的是扁平风格的占位素材，几十 KB、任意分辨率都清晰，
作者换成自己的图只要同名替换即可。

    python3 tools/make-demo-art.py
"""

import os
import math

OUT = os.path.join(os.path.dirname(__file__), "..", "mini", "demos", "demo", "assets", "res", "img")
BG = os.path.join(OUT, "bg")
CHAR = os.path.join(OUT, "char")

W, H = 600, 900


def write(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")


def eyes(style, color):
    """眼睛：四种表情（坐标基于 600×900 画布，脸中心 300,250）"""
    if style == "closed":
        return """
  <path d="M228 258 q22 -18 44 0" stroke="#3b2b3f" stroke-width="7" stroke-linecap="round" fill="none"/>
  <path d="M328 258 q22 -18 44 0" stroke="#3b2b3f" stroke-width="7" stroke-linecap="round" fill="none"/>"""
    if style == "sad":
        return f"""
  <path d="M226 256 q20 -12 42 0" stroke="#3b2b3f" stroke-width="6" stroke-linecap="round" fill="none"/>
  <path d="M332 256 q20 -12 42 0" stroke="#3b2b3f" stroke-width="6" stroke-linecap="round" fill="none"/>
  <ellipse cx="248" cy="288" rx="16" ry="20" fill="{color}"/>
  <ellipse cx="352" cy="288" rx="16" ry="20" fill="{color}"/>
  <circle cx="243" cy="281" r="5.5" fill="#ffffff" opacity="0.9"/>
  <circle cx="347" cy="281" r="5.5" fill="#ffffff" opacity="0.9"/>"""
    if style == "wide":
        return f"""
  <ellipse cx="248" cy="284" rx="19" ry="24" fill="{color}"/>
  <ellipse cx="352" cy="284" rx="19" ry="24" fill="{color}"/>
  <circle cx="242" cy="275" r="6.5" fill="#ffffff" opacity="0.95"/>
  <circle cx="346" cy="275" r="6.5" fill="#ffffff" opacity="0.95"/>"""
    # open
    return f"""
  <ellipse cx="248" cy="286" rx="17" ry="22" fill="{color}"/>
  <ellipse cx="352" cy="286" rx="17" ry="22" fill="{color}"/>
  <circle cx="242" cy="277" r="6" fill="#ffffff" opacity="0.95"/>
  <circle cx="346" cy="277" r="6" fill="#ffffff" opacity="0.95"/>
  <path d="M228 264 q20 -13 40 0" stroke="#3b2b3f" stroke-width="5" stroke-linecap="round" fill="none"/>
  <path d="M332 264 q20 -13 40 0" stroke="#3b2b3f" stroke-width="5" stroke-linecap="round" fill="none"/>"""


def mouth(style):
    if style == "smile":
        return '<path d="M284 332 q16 14 32 0" stroke="#b4576f" stroke-width="5.5" stroke-linecap="round" fill="none"/>'
    if style == "sad":
        return '<path d="M286 338 q14 -11 28 0" stroke="#b4576f" stroke-width="5" stroke-linecap="round" fill="none"/>'
    if style == "open":
        return '<ellipse cx="300" cy="334" rx="11" ry="9" fill="#b4576f"/>'
    return '<path d="M290 334 h20" stroke="#b4576f" stroke-width="4.5" stroke-linecap="round"/>'


def blush():
    return """
  <ellipse cx="224" cy="310" rx="19" ry="9" fill="#ff9ab5" opacity="0.5"/>
  <ellipse cx="376" cy="310" rx="19" ry="9" fill="#ff9ab5" opacity="0.5"/>"""


def char_svg(kind, expression):
    if kind == "yuki":
        hair_top = "#fbe0ec"
        hair_bottom = "#e6a4c2"
        cloth = "#33405e"
        cloth_dark = "#252f47"
        accent = "#e8637c"
        eye_color = "#7a5aa8"
        skin = "#ffe4d6"
        necktie = True
    else:
        hair_top = "#414958"
        hair_bottom = "#1b1f28"
        cloth = "#eef0f6"
        cloth_dark = "#d4d9e6"
        accent = "#7fb2e8"
        eye_color = "#40608a"
        skin = "#ffe0cd"
        necktie = False

    styles = {
        "normal": ("open", "line", False),
        "smile": ("closed" if kind == "yuki" else "open", "smile", False),
        "blush": ("open", "smile", True),
        "sad": ("sad", "sad", False),
        "surprised": ("wide", "open", False),
        "serious": ("sad", "line", False),
    }
    eye_style, mouth_style, show_blush = styles.get(expression, styles["normal"])

    # 后发（垂到腰）
    back_hair = f"""
  <path d="M196 250 C176 400 174 640 194 852 L266 852 C246 640 246 430 254 320 Z" fill="{hair_bottom}"/>
  <path d="M404 250 C424 400 426 640 406 852 L334 852 C354 640 354 430 346 320 Z" fill="{hair_bottom}"/>"""

    if necktie:
        collar = f"""
  <path d="M300 400 c-26 0 -48 6 -66 16 l66 84 66 -84 c-18 -10 -40 -16 -66 -16 Z" fill="{cloth_dark}"/>
  <path d="M300 500 l-26 30 26 22 26 -22 Z" fill="{accent}"/>
  <path d="M274 530 l-26 -34 -8 40 Z" fill="{accent}"/>
  <path d="M326 530 l26 -34 8 40 Z" fill="{accent}"/>
  <path d="M226 428 l74 72 -16 18 -74 -78 Z" fill="#ffffff" opacity="0.92"/>
  <path d="M374 428 l-74 72 16 18 74 -78 Z" fill="#ffffff" opacity="0.92"/>"""
        fringe = f"""
  <path d="M198 250 C198 158 238 106 300 106 C362 106 402 158 402 250 C402 272 396 292 388 304 C382 276 374 250 364 232 C352 262 330 274 300 274 C270 274 248 262 236 232 C226 250 218 276 212 304 C204 292 198 272 198 250 Z" fill="url(#hairGrad)"/>
  <path d="M198 246 C186 292 184 366 192 420 C204 384 212 332 214 288 Z" fill="{hair_top}"/>
  <path d="M402 246 C414 292 416 366 408 420 C396 384 388 332 386 288 Z" fill="{hair_top}"/>"""
    else:
        collar = f"""
  <path d="M300 400 c-24 0 -44 6 -60 16 l60 96 60 -96 c-16 -10 -36 -16 -60 -16 Z" fill="{cloth_dark}"/>
  <path d="M300 416 l-14 30 14 68 14 -68 Z" fill="{accent}"/>
  <path d="M300 514 l-20 20 20 20 20 -20 Z" fill="{accent}"/>
  <path d="M240 436 l60 60 -12 16 -60 -60 Z" fill="{cloth_dark}"/>
  <path d="M360 436 l-60 60 12 16 60 -60 Z" fill="{cloth_dark}"/>"""
        fringe = f"""
  <path d="M200 254 C200 160 240 108 300 108 C360 108 400 160 400 254 C400 274 394 292 386 304 C378 272 366 246 350 230 C332 254 312 264 294 260 C272 254 252 242 240 222 C228 244 216 274 212 304 C204 292 200 274 200 254 Z" fill="url(#hairGrad)"/>
  <path d="M200 250 C190 292 190 336 196 376 C206 344 212 300 214 268 Z" fill="{hair_top}"/>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <defs>
    <linearGradient id="hairGrad" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0" stop-color="{hair_top}"/>
      <stop offset="1" stop-color="{hair_bottom}"/>
    </linearGradient>
    <linearGradient id="clothGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{cloth}"/>
      <stop offset="1" stop-color="{cloth_dark}"/>
    </linearGradient>
  </defs>
{back_hair}
  <path d="M300 400 c-86 0 -152 40 -170 112 l-16 388 h372 l-16 -388 c-18 -72 -84 -112 -170 -112 Z" fill="url(#clothGrad)"/>
{collar}
  <rect x="274" y="330" width="52" height="86" rx="24" fill="{skin}"/>
  <ellipse cx="300" cy="250" rx="92" ry="104" fill="{skin}"/>
  <path d="M212 262 c0 62 40 96 88 96 s88 -34 88 -96" fill="none"/>
{fringe}
{eyes(eye_style, eye_color)}
  <path d="M300 292 l-7 11 14 0 Z" fill="#e8b09f" opacity="0.55"/>
{mouth(mouth_style)}
{blush() if show_blush else ''}
</svg>"""


# ---------------------------------------------------------------- 背景


def bg_school_gate():
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9ed3f5"/>
      <stop offset="0.55" stop-color="#d9ecf7"/>
      <stop offset="1" stop-color="#f7ecd9"/>
    </linearGradient>
    <linearGradient id="road" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#cfc6b8"/>
      <stop offset="1" stop-color="#a89e90"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <circle cx="1260" cy="200" r="86" fill="#fff6d8" opacity="0.55"/>
  <g opacity="0.35" fill="#ffffff">
    <ellipse cx="380" cy="180" rx="120" ry="38"/>
    <ellipse cx="470" cy="160" rx="90" ry="30"/>
    <ellipse cx="980" cy="120" rx="140" ry="40"/>
  </g>
  <path d="M0 640 h1600 v260 H0 Z" fill="url(#road)"/>
  <path d="M0 640 L1600 640" stroke="#8f8578" stroke-width="6"/>
  <g fill="#5d7a4a">
    <ellipse cx="180" cy="520" rx="150" ry="170"/>
    <ellipse cx="118" cy="600" rx="110" ry="140"/>
    <ellipse cx="1460" cy="540" rx="160" ry="180"/>
    <ellipse cx="1540" cy="620" rx="120" ry="150"/>
  </g>
  <rect x="470" y="300" width="660" height="350" rx="8" fill="#e8e2d6"/>
  <rect x="500" y="330" width="600" height="290" fill="#cfd9d3"/>
  <g fill="#8fb0c9">
    <rect x="530" y="360" width="120" height="90"/>
    <rect x="680" y="360" width="120" height="90"/>
    <rect x="830" y="360" width="120" height="90"/>
    <rect x="980" y="360" width="90" height="90"/>
  </g>
  <rect x="470" y="288" width="660" height="26" fill="#b9ac97"/>
  <g fill="#7d6f5e">
    <rect x="360" y="470" width="54" height="330"/>
    <rect x="1186" y="470" width="54" height="330"/>
  </g>
  <rect x="380" y="500" width="840" height="16" fill="#7d6f5e"/>
  <path d="M0 700 q400 -40 800 0 t800 0" stroke="#bdb3a4" stroke-width="4" fill="none" opacity="0.6"/>
  <g stroke="#7a8f5f" stroke-width="6" opacity="0.5">
    <path d="M120 900 q30 -180 -10 -300"/>
    <path d="M1480 900 q-30 -200 20 -320"/>
  </g>
</svg>"""


def bg_classroom():
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#efe7d8"/>
      <stop offset="1" stop-color="#ded3c1"/>
    </linearGradient>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#cfeaf7"/>
      <stop offset="1" stop-color="#f6f1e2"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff4cd" stop-opacity="0.85"/>
      <stop offset="1" stop-color="#fff4cd" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#wall)"/>
  <rect y="690" width="1600" height="210" fill="#c6b9a3"/>
  <rect x="120" y="120" width="720" height="470" rx="10" fill="#f7f3e8" stroke="#b8a992" stroke-width="10"/>
  <rect x="150" y="150" width="660" height="410" fill="url(#win)"/>
  <g stroke="#b8a992" stroke-width="10">
    <path d="M480 150 v410"/>
    <path d="M150 355 h660"/>
  </g>
  <path d="M150 150 L810 560 L810 150 Z" fill="url(#sun)"/>
  <rect x="880" y="150" width="600" height="240" rx="8" fill="#2f4437"/>
  <g stroke="#e6efe4" stroke-width="5" opacity="0.7" fill="none">
    <path d="M910 200 h540"/>
    <path d="M910 250 h420"/>
    <path d="M910 300 h480"/>
    <path d="M910 350 h300"/>
  </g>
  <rect x="880" y="420" width="600" height="120" rx="6" fill="#cdbfa6"/>
  <g fill="#b7a88f">
    <rect x="80" y="600" width="300" height="26" rx="6"/>
    <rect x="120" y="626" width="220" height="90" rx="6"/>
    <rect x="420" y="600" width="300" height="26" rx="6"/>
    <rect x="460" y="626" width="220" height="90" rx="6"/>
    <rect x="760" y="600" width="300" height="26" rx="6"/>
    <rect x="800" y="626" width="220" height="90" rx="6"/>
    <rect x="1100" y="600" width="300" height="26" rx="6"/>
    <rect x="1140" y="626" width="220" height="90" rx="6"/>
  </g>
  <rect x="0" y="716" width="1600" height="14" fill="#b3a68f"/>
  <g opacity="0.35" fill="#fff8e0">
    <circle cx="520" cy="430" r="7"/>
    <circle cx="610" cy="480" r="5"/>
    <circle cx="690" cy="410" r="6"/>
    <circle cx="450" cy="520" r="5"/>
  </g>
</svg>"""


def bg_rooftop():
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900">
  <defs>
    <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2c3f6b"/>
      <stop offset="0.35" stop-color="#7a5a8f"/>
      <stop offset="0.6" stop-color="#e08a6a"/>
      <stop offset="0.82" stop-color="#f6c98a"/>
      <stop offset="1" stop-color="#fbe4b6"/>
    </linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8d7f74"/>
      <stop offset="1" stop-color="#665c55"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#dusk)"/>
  <circle cx="1140" cy="560" r="110" fill="#ffe3b0" opacity="0.9"/>
  <circle cx="1140" cy="560" r="200" fill="#ffd79a" opacity="0.18"/>
  <g fill="#3b4566" opacity="0.55">
    <rect x="80" y="470" width="120" height="200"/>
    <rect x="220" y="520" width="90" height="150"/>
    <rect x="340" y="430" width="140" height="240"/>
    <rect x="520" y="500" width="100" height="170"/>
    <rect x="660" y="460" width="130" height="210"/>
    <rect x="820" y="530" width="90" height="140"/>
    <rect x="1290" y="490" width="120" height="180"/>
    <rect x="1430" y="530" width="150" height="140"/>
  </g>
  <rect y="670" width="1600" height="230" fill="url(#floor)"/>
  <g stroke="#4f4741" stroke-width="8" opacity="0.7">
    <path d="M0 700 h1600"/>
    <path d="M400 700 l-40 200"/>
    <path d="M1040 700 l40 200"/>
  </g>
  <g stroke="#c9c3ba" stroke-width="12" fill="none">
    <path d="M0 470 H1600"/>
    <path d="M0 560 H1600"/>
    <path d="M120 470 V700"/>
    <path d="M400 470 V700"/>
    <path d="M680 470 V700"/>
    <path d="M960 470 V700"/>
    <path d="M1240 470 V700"/>
    <path d="M1520 470 V700"/>
  </g>
  <g stroke="#b9b2a8" stroke-width="10">
    <path d="M0 640 H1600" opacity="0.8"/>
  </g>
  <path d="M0 900 L1600 900 L1600 840 L0 800 Z" fill="#4d453f" opacity="0.35"/>
</svg>"""


def main():
    for name, fn in (
        ("school_gate", bg_school_gate),
        ("classroom", bg_classroom),
        ("rooftop", bg_rooftop),
    ):
        write(os.path.join(BG, f"{name}.svg"), fn())

    for expression in ("normal", "smile", "blush", "sad", "surprised"):
        write(os.path.join(CHAR, f"yuki-{expression}.svg"), char_svg("yuki", expression))
    for expression in ("normal", "smile", "serious"):
        write(os.path.join(CHAR, f"ren-{expression}.svg"), char_svg("ren", expression))

    print("已生成：")
    for base in (BG, CHAR):
        for f in sorted(os.listdir(base)):
            print(" ", os.path.relpath(os.path.join(base, f), os.path.join(OUT, "..", "..")))


if __name__ == "__main__":
    main()
