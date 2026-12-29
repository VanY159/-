#!/usr/bin/env python3
"""Синтезує всі звуки гри в assets/. Потрібні numpy та ffmpeg: python3 tools/make_audio.py"""
import subprocess, wave
from pathlib import Path
import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / "assets"
rng = np.random.default_rng(4)


def save(name, x, peak=0.85):
    x = np.asarray(x, float)
    x = x / (np.abs(x).max() + 1e-9) * peak
    data = (x * 32767).astype("<i2")
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1 if x.ndim == 1 else 2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(data.tobytes())


def t(sec): return np.arange(int(sec * SR)) / SR


def band(n, lo, hi, tilt=0.0):
    """Безшовний шум у смузі частот (через FFT, тому початок стикується з кінцем)."""
    f = np.fft.rfftfreq(n, 1 / SR)
    s = np.exp(2j * np.pi * rng.random(len(f))) * ((f > lo) & (f < hi)) * np.maximum(f, 1.0) ** tilt
    x = np.fft.irfft(s, n)
    return x / np.abs(x).max()


# двигун: 1 секунда, 50 Гц "вибухів", цілі числа циклів => безшовно
x = t(1.0); e = np.zeros_like(x)
for k in range(1, 40):
    f = 25 * k
    amp = (1.0 if k % 2 == 0 else 0.42) / k ** 0.85 * (1.7 if 180 < f < 420 else 1.0)
    e += amp * np.sin(2 * np.pi * f * x + rng.random() * 6.28)
e = np.tanh(e * 0.9) + 0.10 * band(len(x), 200, 3000, -0.5) * (0.6 + 0.4 * np.sin(2 * np.pi * 50 * x))
save("engine.wav", e)

# вереск шин: кілька близьких тонів, що "пливуть", плюс шум
x = t(2.0); s = np.zeros_like(x)
for f, a in ((880, 1.0), (1012, .7), (1330, .5), (1764, .35), (2210, .2)):
    s += a * np.sin(2 * np.pi * f * x + 5 * np.sin(2 * np.pi * 3 * x + f) + 1.6 * np.sin(2 * np.pi * 11 * x))
s = 0.5 * s * (0.75 + 0.25 * band(len(x), 4, 24)) + 1.3 * band(len(x), 500, 5000, -0.4)
save("skid.wav", s, 0.7)

# удар
x = t(0.5)
h = np.sin(2 * np.pi * (70 * x + 60 * (1 - np.exp(-x * 30)) / 30)) * np.exp(-x * 11)
h += 0.8 * band(len(x), 300, 6000, -0.4) * np.exp(-x * 24)
for f in (410, 1130, 1720): h += 0.18 * np.sin(2 * np.pi * f * x) * np.exp(-x * 13)
save("hit.wav", h)


def bell(f, sec, decay=7):
    x = t(sec); return (np.sin(2 * np.pi * f * x) + .4 * np.sin(4 * np.pi * f * x) + .15 * np.sin(6.02 * np.pi * f * x)) * np.exp(-x * decay) * np.minimum(x * 400, 1)


b = np.zeros(int(.75 * SR))
for i, f in enumerate((659.3, 830.6, 987.8, 1318.5)):
    n = bell(f, .75 - i * .07); b[len(b) - len(n):] += n
save("bank.wav", b, 0.6)
save("tick.wav", bell(988, .25, 18), 0.5)
save("beep.wav", bell(494, .35, 9), 0.6)
save("go.wav", bell(988, .8, 5), 0.6)

# --- музика: 16 тактів, 148 BPM, Am F C G / Am F Dm E ---------------------
BPM = 148; beat = 60 / BPM; N = int(round(16 * 4 * beat * SR)); mix = np.zeros((N, 2))


def add(sig, at, gain=1.0, pan=0.0):
    i = (int(round(at * SR)) + np.arange(len(sig))) % N   # хвіст загортається на початок
    mix[:, 0] += np.bincount(i, sig * gain * (1 - max(pan, 0)), N)
    mix[:, 1] += np.bincount(i, sig * gain * (1 + min(pan, 0)), N)


def hz(m): return 440 * 2 ** ((m - 69) / 12)


def saw(f, sec, bright, det=0.004):
    x = t(sec); y = 0
    for d in (-det, 0, det):
        ff = f * (1 + d)
        for k in range(1, max(2, int(min(bright, 12000) / ff))):
            y = y + np.sin(2 * np.pi * ff * k * x + k * d * 900) / k * np.exp(-k * ff / bright)
    return y * np.minimum(x * 300, 1) * np.minimum((sec - x) * 80, 1)


x = t(.28); kick = np.sin(2 * np.pi * (48 * x + 95 * (1 - np.exp(-x * 38)) / 38)) * np.exp(-x * 13)
x = t(.2); snare = band(len(x), 900, 9000, -.2) * np.exp(-x * 22) + .5 * np.sin(2 * np.pi * 190 * x) * np.exp(-x * 28)
x = t(.06); hat = band(len(x), 6500, 15500) * np.exp(-x * 70)
x = t(.22); ohat = band(len(x), 6000, 15000) * np.exp(-x * 16)
chords = [(57, 60, 64), (53, 57, 60), (60, 64, 67), (55, 59, 62), (57, 60, 64), (53, 57, 60), (50, 53, 57), (52, 56, 59)]
cache = {}
def note(kind, m, sec, br):
    key = (kind, m, sec)
    if key not in cache:
        y = saw(hz(m), sec, br); xx = t(sec)
        cache[key] = y * np.exp(-xx * {"bass": 6, "arp": 9, "pad": .4, "lead": 1.6}[kind])
    return cache[key]

lead = [  # (доля, нота, тривалість) на 8 тактів
    (0, 76, 1.5), (1.5, 74, .5), (2, 72, 1), (3, 74, 1), (4, 72, 1.5), (5.5, 69, 2), (8, 79, 1.5), (9.5, 76, .5), (10, 74, 1), (11, 76, 1),
    (12, 74, 3), (16, 76, 1), (17, 77, .5), (17.5, 76, .5), (18, 74, 1), (19, 72, 1), (20, 81, 2), (22, 79, 1), (23, 77, 1),
    (24, 77, 1.5), (25.5, 76, .5), (26, 74, 2), (28, 76, 2), (30, 80, 1.9)]
for bar in range(16):
    c = chords[bar % 8]; T = bar * 4 * beat
    for q in range(4):
        add(kick, T + q * beat, 1.0)
        add(ohat, T + (q + .5) * beat, .22, .2)
        for h8 in range(4): add(hat, T + (q + h8 / 4) * beat, .12 if h8 % 2 else .2, -.25)
        if q % 2: add(snare, T + q * beat, .62)
    if bar % 8 == 7:
        for r in range(4): add(snare, T + (3 + r / 4) * beat, .3 + r * .1)
    root = c[0] - 24 if c[0] >= 55 else c[0] - 12
    for e8 in range(8): add(note("bass", root + (12 if e8 % 2 else 0), .5 * beat, 900), T + e8 * beat / 2, .42)
    for i, m in enumerate(c): add(note("pad", m, 4 * beat, 1500), T, .055, (i - 1) * .6)
    seq = [c[0], c[1], c[2], c[0] + 12, c[2], c[1], c[2], c[0] + 12]
    for s16 in range(16): add(note("arp", seq[s16 % 8] + 12, .3 * beat, 3200), T + s16 * beat / 4, .10, .5 if s16 % 2 else -.5)
for b0, m, d in lead:
    s = note("lead", m, d * beat, 4200)
    add(s, (32 + b0) * beat, .15); add(s, (32 + b0 + .75) * beat, .05, .6); add(s, (32 + b0 + 1.5) * beat, .03, -.6)
mix = np.tanh(mix / np.abs(mix).max() * 1.7)
save("music.wav", mix, .8)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", OUT / "music.wav", "-c:a", "libvorbis", "-q:a", "3", OUT / "music.ogg"], check=True)
(OUT / "music.wav").unlink()
