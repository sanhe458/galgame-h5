#!/usr/bin/env python3
"""
生成示例音频（BGM 两首 + 一个脚步声），再交给 ffmpeg 压成 ogg。

示例仓库不带商用音频，这里用正弦波合成两段简单的循环曲：
轻快的夏日分解和弦、慢速的琥珀色钢琴。听感朴素，但足以验证
"BGM 循环 / 切换 / 停止 / 音效叠加"这几条链路。

    python3 tools/make-demo-audio.py
"""

import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "mini", "demos", "demo", "assets", "audio")


def adsr(n, attack=0.005, decay=0.6, sustain=0.2, release=0.3):
    env = np.ones(n) * sustain
    a = max(1, int(SR * attack))
    d = max(1, int(SR * decay))
    r = max(1, int(SR * release))
    env[:a] = np.linspace(0, 1, a)
    if a + d < n:
        env[a : a + d] = np.linspace(1, sustain, d)
    if n > r:
        env[-r:] *= np.linspace(1, 0, r)
    return env


def tone(freq, dur, amp=0.25, harmonics=(1.0, 0.35, 0.15), decay=3.0):
    n = int(SR * dur)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for i, h in enumerate(harmonics, start=1):
        sig += h * np.sin(2 * np.pi * freq * i * t)
    env = np.exp(-decay * t) * adsr(n)
    return amp * sig * env


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


CHORDS = {
    "C": [60, 64, 67, 72],
    "G": [59, 62, 67, 71],
    "Am": [57, 60, 64, 69],
    "F": [57, 60, 65, 69],
    "Em": [55, 59, 64, 67],
    "Dm": [57, 62, 65, 69],
}


def build(progression, bpm, arp_pattern, lead, lead_amp=0.12, bass_amp=0.16, arp_amp=0.1):
    beat = 60.0 / bpm
    bars = len(progression)
    total = int(SR * beat * 4 * bars)
    # 留够尾巴，最后一个音符不会被截断
    tail = int(SR * beat * 4)
    buf = np.zeros(total + tail)

    for bi, chord_name in enumerate(progression):
        notes = CHORDS[chord_name]
        bar_start = int(bi * beat * 4 * SR)
        # 低音
        bass = tone(midi(notes[0] - 24), beat * 1.8, amp=bass_amp, decay=1.4)
        end = min(len(buf), bar_start + len(bass))
        buf[bar_start:end] += bass[: end - bar_start]
        # 分解和弦
        for k, step in enumerate(arp_pattern):
            idx = notes[step % len(notes)] + (12 if step >= len(notes) else 0)
            start = bar_start + int(k * beat * 0.5 * SR)
            note = tone(midi(idx), beat * 1.2, amp=arp_amp, decay=2.6)
            end = min(len(buf), start + len(note))
            buf[start:end] += note[: end - start]

    for start_beat, note_name in lead:
        start = int(start_beat * beat * SR)
        note = tone(midi(note_name), beat * 1.6, amp=lead_amp, decay=2.2, harmonics=(1.0, 0.2, 0.08))
        end = min(len(buf), start + len(note))
        if end > start:
            buf[start:end] += note[: end - start]

    # 简单限幅 + 淡入淡出，循环处不爆音
    buf = np.tanh(buf * 1.2) * 0.85
    fade = int(SR * 0.03)
    buf[:fade] *= np.linspace(0, 1, fade)
    buf[-fade:] *= np.linspace(1, 0, fade)
    return buf / max(1e-6, np.max(np.abs(buf)))


def build_step():
    n = int(SR * 0.16)
    t = np.arange(n) / SR
    noise = np.random.default_rng(7).normal(0, 1, n)
    # 一阶低通，做成闷闷的鞋底摩擦
    smooth = np.convolve(noise, np.ones(24) / 24, mode="same")
    env = np.exp(-26 * t)
    thump = np.sin(2 * np.pi * 90 * t) * np.exp(-30 * t)
    sig = (smooth * 0.9 + thump * 0.7) * env
    return sig / max(1e-6, np.max(np.abs(sig))) * 0.8


def build_voice():
    """占位语音：两声上行的短音，用来验证 @voice / WebGAL 的 -v 通道。"""
    a = np.zeros(int(SR * 0.6))
    for i, (freq, start) in enumerate(((880.0, 0.0), (1174.7, 0.16))):
        n = int(SR * 0.28)
        t = np.arange(n) / SR
        env = np.exp(-6 * t)
        sig = (np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2 * t)) * env
        s = int(SR * start)
        a[s : s + n] += sig * 0.5
    return a / max(1.0, float(np.max(np.abs(a))))


def write_audio(samples, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = np.clip(samples, -1, 1)
    pcm16 = (pcm * 32767).astype("<i2")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name
    with wave.open(wav_path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm16.tobytes())
    # 统一输出 mp3：iOS Safari 不支持 ogg，创游宿主与 mini 引擎也都按 mp3 找文件
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-c:a", "libmp3lame", "-q:a", "4", path],
        check=True,
    )
    os.unlink(wav_path)
    size = os.path.getsize(path)
    print(f"  {os.path.relpath(path, os.path.join(OUT, '..', '..', '..'))}  {size / 1024:.0f} KB")


def main():
    print("生成音频：")

    summer = build(
        ["C", "G", "Am", "F"],
        bpm=96,
        arp_pattern=[0, 1, 2, 3, 2, 1, 2, 3],
        lead=[
            (0, 76), (2, 79), (4, 76), (6, 74),
            (8, 74), (10, 71), (12, 67), (14, 69),
            (16, 72), (18, 76), (20, 74), (22, 72),
            (24, 74), (26, 72), (28, 69), (30, 67),
        ],
        lead_amp=0.11,
    )
    write_audio(summer, os.path.join(OUT, "bgm", "summer.mp3"))

    amber = build(
        ["Am", "F", "C", "G"],
        bpm=64,
        arp_pattern=[0, 2, 1, 3, 2, 0, 3, 1],
        lead=[
            (0, 69), (3, 72), (6, 76),
            (8, 77), (11, 72), (14, 69),
            (16, 72), (19, 76), (22, 79),
            (24, 74), (27, 71), (30, 67),
        ],
        lead_amp=0.1,
        bass_amp=0.14,
    )
    write_audio(amber, os.path.join(OUT, "bgm", "amber.mp3"))

    write_audio(build_step(), os.path.join(OUT, "sfx", "step.mp3"))
    write_audio(build_voice(), os.path.join(OUT, "voice", "yuki_01.mp3"))


if __name__ == "__main__":
    main()
