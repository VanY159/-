import numpy as np, wave, sys
sys.argv = ['x', 'none']
import render as R

SR = 44100
N = int(R.DUR * SR)
L = np.zeros(N); Rr = np.zeros(N)
rng = np.random.default_rng(1)

def add(sig, t, pan=0.0, g=1.0):
    i = int(t * SR)
    if i >= N: return
    sig = sig[:N - i] * g
    L[i:i + len(sig)] += sig * (1 - max(0, pan))
    Rr[i:i + len(sig)] += sig * (1 + min(0, pan))

def tt(d): return np.arange(int(d * SR)) / SR
def env(d, a=0.005, dec=5.0):
    t = tt(d); return np.minimum(1, t / a) * np.exp(-t * dec)

def lowpass(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(x); acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc; y[i] = acc
    return y
def lp_fast(x, fc):  # vectorised one-pole via scipy-less approach (cumulative) using FFT
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / np.sqrt(1 + (f / fc) ** 4), len(x))
def hp_fast(x, fc):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    h = (f / fc) ** 2 / np.sqrt(1 + (f / fc) ** 4)
    return np.fft.irfft(X * h, len(x))

def thump(f0=55, d=0.9):
    t = tt(d); f = f0 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(d, 0.002, 6)
def click(d=0.03):
    return hp_fast(rng.normal(0, 1, int(d * SR)), 2500) * env(d, 0.0005, 160)
def zap(d=0.5):
    t = tt(d); f = 900 + 3000 * (1 - np.exp(-t * 8))
    s = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.15 + hp_fast(rng.normal(0, 1, len(t)), 4000) * 0.3
    return s * env(d, 0.003, 9)
def whoosh(d=0.6, up=True):
    n = rng.normal(0, 1, int(d * SR)); t = tt(d)
    sh = np.sin(np.pi * t / d) ** 2
    return lp_fast(n, 2500) * sh * 0.6
def riser(d=1.0):
    t = tt(d); n = hp_fast(rng.normal(0, 1, len(t)), 1500) * (t / d) ** 2 * 0.5
    f = 200 * 2 ** (t / d * 3)
    return n + np.sin(2 * np.pi * np.cumsum(f) / SR) * (t / d) ** 2 * 0.25
def bell(freq, d=2.0, g=1.0):
    t = tt(d); s = np.zeros_like(t)
    for ratio, amp, dec in ((1, 1, 2.2), (2.0, 0.5, 3.5), (2.76, 0.35, 5), (5.4, 0.18, 8), (8.9, 0.08, 12)):
        s += amp * np.sin(2 * np.pi * freq * ratio * t) * np.exp(-t * dec)
    return s * np.minimum(1, t / 0.002) * g * 0.25
def pad(freqs, d):
    t = tt(d); s = np.zeros_like(t)
    for f in freqs:
        for det in (-0.6, 0.6):
            s += np.sin(2 * np.pi * (f + det) * t) + 0.3 * np.sin(2 * np.pi * 2 * (f + det) * t)
    e = np.minimum(1, t / 0.4) * np.minimum(1, (d - t) / 0.4)
    return s * e * 0.03
def shaker(d=0.12):
    return hp_fast(rng.normal(0, 1, int(d * SR)), 6000) * env(d, 0.004, 35) * 0.35
def crash(d=2.5):
    return hp_fast(rng.normal(0, 1, int(d * SR)), 3000) * env(d, 0.002, 1.6) * 0.5

def nf(name):
    names = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
    n, o = name[:-1], int(name[-1])
    return 440 * 2 ** ((names[n] + 12 * (o + 1) - 69) / 12)

# ambience: wind + low drone the whole time
wind = lp_fast(rng.normal(0, 1, N), 500) * 0.12
wind *= 0.6 + 0.4 * np.sin(np.arange(N) / SR * 0.7) ** 2
L += wind; Rr += np.roll(wind, 2000)
dr = tt(9.2)
drone = (np.sin(2 * np.pi * 55 * dr) + 0.5 * np.sin(2 * np.pi * 82.4 * dr)) * 0.08 * np.minimum(1, dr / 1.0) * np.minimum(1, (9.2 - dr) / 0.4)
add(drone, 0)

# headlight ons
for t0, pan in ((R.TL_L, -0.5), (R.TL_R, 0.5)):
    add(click(), t0 - 0.03, pan, 0.8)
    add(thump(50 if pan < 0 else 58), t0, pan, 0.9)
    add(zap(), t0 + 0.02, pan, 0.6)
add(whoosh(0.5), 2.7, 0, 0.9)
add(whoosh(1.3), 4.3, 0, 0.6)
add(riser(1.3), 4.3, 0, 0.5)

# blinks: detect on-transitions
prev = R.lamp_levels(R.BLINK0 - 0.01)
step = 1 / 120
t = R.BLINK0
while t < R.BLINK1:
    cur = R.lamp_levels(t)
    for side, pan in ((0, -0.5), (1, 0.5)):
        if cur[side] > 0.5 and prev[side] < 0.5:
            add(click(), t, pan, 0.7)
            add(thump(48, 0.35), t, pan, 0.55)
        if cur[side] < 0.5 and prev[side] > 0.5:
            add(click(0.02), t, pan, 0.4)
    prev = cur; t += step
add(riser(0.9), 8.1, 0, 0.7)

# impact at DECO
add(thump(42, 1.6), R.DECO, 0, 1.0)
add(crash(), R.DECO, 0, 0.8)
for i, n in enumerate(['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7']):
    add(bell(nf(n), 1.5), R.DECO + 0.04 * i, (i - 3) / 4, 0.6)

# music 9.0 -> 20
B = 0.5
T0 = R.DECO
chords = [['C3', 'E4', 'G4'], ['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'], ['G2', 'B3', 'D4'], ['C3', 'E4', 'G4'], ['C3', 'E4', 'G4']]
for i, ch in enumerate(chords):
    d = 2.0 if i < 5 else 1.0
    add(pad([nf(x) for x in ch], d + 0.3), T0 + i * 2.0, 0, 1.0)
    add(thump(nf(ch[0]) / 2 if False else 45, 0.4), T0 + i * 2.0, 0, 0.35)
mel = [('E5', 1), ('G5', 1), ('C6', 1), ('G5', 1), ('A5', 1), ('G5', 1), ('E5', 1), ('C5', 1),
       ('F5', 1), ('A5', 1), ('C6', 1), ('A5', 1), ('B5', 1), ('D6', 1), ('G5', 2),
       ('E6', 1), ('D6', 1), ('C6', 1), ('G5', 1), ('C6', 2)]
tb = T0 + 0.0
for n, dur in mel:
    add(bell(nf(n), 1.8), tb, 0.15, 0.9)
    tb += dur * B
nb = int((R.DUR - T0) / (B / 2))
for k in range(nb):
    tk = T0 + k * B / 2
    add(shaker(), tk, 0.3 if k % 2 else -0.3, 1.0 if k % 2 else 0.6)
    if k % 2 == 0: add(thump(60, 0.25), tk, 0, 0.25)

# garland sparkle runs
for ts in sorted(set(R.start_t.values())):
    for j in range(8):
        add(bell(nf('C7') * 2 ** (j / 12 * 2), 0.5), ts + j * 0.08, (j - 4) / 5, 0.25)
add(thump(70, 0.5), 12.1, 0, 0.6)  # bow pop
add(whoosh(0.3), 11.95, 0, 0.5)
for j in range(6):
    add(bell(nf('G6') * 2 ** (j / 6), 0.6), 12.8 + j * 0.05, 0.2, 0.3)
# text chime
for i, n in enumerate(['G5', 'C6', 'E6', 'G6']):
    add(bell(nf(n), 3.0), R.TEXT_T + 0.06 * i, 0, 0.6)
add(crash(3.0), R.TEXT_T, 0, 0.35)

# master
st = np.stack([L, Rr], 1)
fade = np.ones(N); fl = int(0.8 * SR); fade[-fl:] = np.linspace(1, 0, fl)
st *= fade[:, None]
st = np.tanh(st * 1.4) / np.tanh(1.4)
st /= np.abs(st).max() / 0.9
pcm = (st * 32767).astype(np.int16)
with wave.open('audio.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok')
