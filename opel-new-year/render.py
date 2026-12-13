import math, sys, subprocess, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from multiprocessing import Pool

SRC = '/root/.claude/uploads/888aa5e4-feea-552b-8a74-7e2b29d9ee46/cbf89d14-image.jpg'
OUT_W, OUT_H = 1080, 1920
FPS = 30
DUR = 20.0
NF = int(DUR * FPS)
WW, WH = 1512, 2688
OY = (WH - 2016) // 2  # photo y offset in world

def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)

def ease_out(x):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3

# ---------------------------------------------------------------- world base
photo = Image.open(SRC).convert('RGB')
bg = photo.resize((int(1512 * WH / 2016), WH), Image.LANCZOS)
bx = (bg.width - WW) // 2
bg = bg.crop((bx, 0, bx + WW, WH)).filter(ImageFilter.GaussianBlur(40))
bg = Image.eval(bg, lambda v: int(v * 0.55))
world = bg.copy()
fmask = Image.new('L', (1512, 2016), 255)
fd = ImageDraw.Draw(fmask)
for i in range(120):
    a = int(255 * i / 120)
    fd.line([(0, i), (1512, i)], fill=a)
    fd.line([(0, 2015 - i), (1512, 2015 - i)], fill=a)
world.paste(photo, (0, OY), fmask)
ON = np.asarray(world).astype(np.float32)

def P(x, y):
    return (x, y + OY)

# headlight masks
lampL = [(160, 1055), (195, 1042), (260, 1055), (330, 1100), (365, 1115), (378, 1230),
         (355, 1242), (250, 1220), (170, 1190), (150, 1130)]
AX = 1532
lampR = [(AX - x, y + 10) for x, y in lampL]

def poly_mask(pts, blur, scale=1.0, cx=None):
    m = Image.new('L', (WW, WH), 0)
    if scale != 1.0:
        mx = sum(p[0] for p in pts) / len(pts); my = sum(p[1] for p in pts) / len(pts)
        pts = [(mx + (x - mx) * scale, my + (y - my) * scale) for x, y in pts]
    ImageDraw.Draw(m).polygon([P(*p) for p in pts], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32)[..., None] / 255.0

def make_off(pts):
    core = poly_mask(pts, 6)
    halo = poly_mask(pts, 60, scale=1.9) * 0.55
    m = np.maximum(core, halo)
    ys = np.linspace(0, 1, WH)[:, None, None]
    dark = np.zeros_like(ON)
    dark[..., 0] = 34; dark[..., 1] = 38; dark[..., 2] = 46
    lens = dark * (1.15 - 0.4 * ((ys * WH) % 200) / 200) * 0 + dark
    off_core = ON * 0.08 + lens
    off_halo = ON * 0.62
    off = ON * (1 - core) + off_core * core
    off = off * (1 - (halo * (1 - core))) + off_halo * (halo * (1 - core))
    return off, m

offL, mL = make_off(lampL)
OFF = ON.copy()
_, _ = None, None
# build OFF with both lamps
def apply_off(base, pts):
    core = poly_mask(pts, 6)
    halo = poly_mask(pts, 70, scale=2.0) * 0.5
    dark = np.array([30, 33, 40], np.float32)
    out = base * (1 - halo) + base * 0.6 * halo
    out = out * (1 - core) + (base * 0.06 + dark) * core
    return out
OFF = apply_off(OFF, lampL)
OFF = apply_off(OFF, lampR)
# chrome ring hint inside lamps (projector)
offimg = Image.fromarray(np.clip(OFF, 0, 255).astype(np.uint8))
od = ImageDraw.Draw(offimg)
for (cx, cy) in [(300, 1150), (AX - 300, 1160)]:
    x, y = P(cx, cy)
    od.ellipse([x - 42, y - 42, x + 42, y + 42], outline=(55, 58, 66), width=4)
    od.ellipse([x - 30, y - 30, x + 30, y + 30], fill=(18, 20, 26))
    od.arc([x - 26, y - 26, x + 26, y + 26], 200, 260, fill=(120, 125, 135), width=4)
offimg = offimg.filter(ImageFilter.GaussianBlur(1.2))
OFF2 = np.asarray(offimg).astype(np.float32)
OFF = OFF2
DIFF = ON - OFF
DL = DIFF.copy(); DL[:, 760:] = 0
DR = DIFF.copy(); DR[:, :760] = 0
# bbox crops for speed
def bbox_of(arr):
    nz = np.abs(arr).sum(axis=2) > 0.5
    ys, xs = np.where(nz)
    return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
bbL = bbox_of(DL); bbR = bbox_of(DR)
DLc = DL[bbL[0]:bbL[1], bbL[2]:bbL[3]].copy()
DRc = DR[bbR[0]:bbR[1], bbR[2]:bbR[3]].copy()
del DIFF, DL, DR

def bloom_for(pts):
    core = poly_mask(pts, 4)
    src = (ON * core)
    im = Image.fromarray(np.clip(src, 0, 255).astype(np.uint8))
    b1 = np.asarray(im.filter(ImageFilter.GaussianBlur(25))).astype(np.float32)
    b2 = np.asarray(im.filter(ImageFilter.GaussianBlur(90))).astype(np.float32)
    # anamorphic streak
    small = im.resize((WW // 8, WH // 8), Image.BILINEAR)
    st = small.filter(ImageFilter.BoxBlur(0))
    arr = np.asarray(st).astype(np.float32)
    k = 60
    ker = np.exp(-np.abs(np.arange(-k, k + 1)) / 18.0); ker /= ker.sum()
    sm = np.stack([np.apply_along_axis(lambda r: np.convolve(r, ker, 'same'), 1, arr[..., c]) for c in range(3)], -1)
    sm = np.asarray(Image.fromarray(np.clip(sm * 3, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)).resize((WW, WH), Image.BILINEAR)).astype(np.float32)
    sm[..., 2] *= 1.25; sm[..., 0] *= 0.85
    tot = b1 * 0.45 + b2 * 0.22 + sm * 0.55
    return tot
BL = bloom_for(lampL); BR = bloom_for(lampR)
bbBL = bbox_of(BL); bbBR = bbox_of(BR)
BLc = BL[bbBL[0]:bbBL[1], bbBL[2]:bbBL[3]].copy()
BRc = BR[bbBR[0]:bbBR[1], bbBR[2]:bbBR[3]].copy()
del BL, BR

# ---------------------------------------------------------------- decorations
def catmull(points, n_per=40, closed=False):
    pts = list(points)
    if closed:
        pts = [pts[-2]] + pts + [pts[1]]
    else:
        pts = [pts[0]] + pts + [pts[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = map(np.array, (pts[i - 1], pts[i], pts[i + 1], pts[i + 2]))
        for t in np.linspace(0, 1, n_per, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(np.array(pts[-2]))
    return np.array(out)

def resample(curve, step):
    d = np.sqrt(((curve[1:] - curve[:-1]) ** 2).sum(1))
    s = np.concatenate([[0], np.cumsum(d)])
    L = s[-1]
    n = max(2, int(L / step))
    ts = np.linspace(0, L, n)
    xs = np.interp(ts, s, curve[:, 0]); ys = np.interp(ts, s, curve[:, 1])
    return np.stack([xs, ys], 1)

# garland paths (photo coords), with a little sag between hooks
paths = [
    ('roof', [(398, 715), (428, 668), (560, 654), (756, 650), (950, 654), (1084, 668), (1114, 715)], False),
    ('pillarL', [(398, 715), (340, 790), (275, 880)], False),
    ('pillarR', [(1114, 715), (1172, 790), (1240, 880)], False),
    ('hood', [(170, 1052), (330, 1070), (560, 1076), (768, 1079), (980, 1076), (1200, 1072), (1360, 1060)], False),
    ('grille', [(445, 1130), (770, 1126), (1100, 1130), (1088, 1225), (990, 1318), (770, 1345), (548, 1318), (455, 1225), (445, 1130)], False),
    ('bumper', [(150, 1555), (420, 1572), (768, 1578), (1110, 1572), (1385, 1555)], False),
]
COLORS = [(255, 40, 50), (255, 190, 40), (40, 220, 90), (60, 130, 255), (255, 240, 200), (255, 80, 200)]
bulbs = []  # (x, y, color, appear_time, phase)
wires = []
start_t = {'roof': 9.4, 'pillarL': 9.9, 'pillarR': 9.9, 'hood': 10.4, 'grille': 10.9, 'bumper': 11.4}
for name, pts, closed in paths:
    c = catmull(pts, 30)
    wires.append(c)
    r = resample(c, 30)
    n = len(r)
    for i, (x, y) in enumerate(r):
        # alternate sides for symmetric sweep from center for horizontal paths
        if name in ('roof', 'hood', 'bumper', 'grille'):
            frac = abs(i - (n - 1) / 2) / ((n - 1) / 2)
        else:
            frac = i / max(1, n - 1)
        bulbs.append((x, y + OY, COLORS[i % len(COLORS)], start_t[name] + frac * 0.7, random.Random(i * 7 + len(name)).random() * 6.28))

# glow sprite
def gauss_sprite(r, sigma):
    ax = np.arange(-r, r + 1)
    xx, yy = np.meshgrid(ax, ax)
    return np.exp(-(xx ** 2 + yy ** 2) / (2 * sigma ** 2)).astype(np.float32)
SPR_R = 34
GLOW = gauss_sprite(SPR_R, 12.0)
CORE = gauss_sprite(SPR_R, 3.2)

# static decoration layer pieces (RGBA, world size) rendered with supersampling
SS = 2
def new_layer():
    return Image.new('RGBA', (WW * SS, WH * SS), (0, 0, 0, 0))

def to_arr(layer):
    l = layer.resize((WW, WH), Image.LANCZOS)
    a = np.asarray(l).astype(np.float32)
    ys, xs = np.where(a[..., 3] > 1)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return a[y0:y1, x0:x1].copy(), (y0, x0)

# wire layer
wl = new_layer(); wd = ImageDraw.Draw(wl)
for c in wires:
    pts = [(x * SS, (y + OY) * SS) for x, y in c]
    wd.line(pts, fill=(18, 55, 30, 255), width=4 * SS, joint='curve')
WIRE = to_arr(wl)

# ribbon band over hood + bow
rl = new_layer(); rd = ImageDraw.Draw(rl)
def S(x, y):
    return (x * SS, (y + OY) * SS)
band = [S(735, 905), S(781, 905), S(800, 1078), S(716, 1078)]
rd.polygon(band, fill=(196, 18, 34, 255))
rd.polygon([S(752, 905), S(764, 905), S(770, 1078), S(746, 1078)], fill=(235, 60, 70, 255))
RIBBON = to_arr(rl)

bw = new_layer(); bd = ImageDraw.Draw(bw)
cx, cy = 758, 985
def bez(p0, p1, p2, p3, n=40):
    return [tuple(((1 - t) ** 3) * np.array(p0) + 3 * ((1 - t) ** 2) * t * np.array(p1) + 3 * (1 - t) * t * t * np.array(p2) + t ** 3 * np.array(p3)) for t in np.linspace(0, 1, n)]
for sgn in (-1, 1):
    # tails
    tail = bez((cx, cy), (cx + sgn * 40, cy + 40), (cx + sgn * 70, cy + 70), (cx + sgn * 95, cy + 120)) + \
           [(cx + sgn * 70, cy + 128), (cx + sgn * 60, cy + 112)] + \
           bez((cx + sgn * 45, cy + 125), (cx + sgn * 40, cy + 80), (cx + sgn * 20, cy + 40), (cx, cy + 5))
    bd.polygon([S(*p) for p in tail], fill=(170, 10, 28, 255))
    # loops
    outer = bez((cx, cy - 5), (cx + sgn * 60, cy - 110), (cx + sgn * 170, cy - 70), (cx + sgn * 150, cy - 5)) + \
            bez((cx + sgn * 150, cy - 5), (cx + sgn * 135, cy + 45), (cx + sgn * 60, cy + 30), (cx, cy + 5))
    bd.polygon([S(*p) for p in outer], fill=(210, 22, 40, 255))
    inner = bez((cx + sgn * 20, cy - 8), (cx + sgn * 60, cy - 70), (cx + sgn * 130, cy - 50), (cx + sgn * 122, cy - 8)) + \
            bez((cx + sgn * 122, cy - 8), (cx + sgn * 112, cy + 20), (cx + sgn * 60, cy + 15), (cx + sgn * 20, cy))
    bd.polygon([S(*p) for p in inner], fill=(120, 6, 20, 255))
    hl = bez((cx + sgn * 30, cy - 30), (cx + sgn * 60, cy - 85), (cx + sgn * 120, cy - 80), (cx + sgn * 145, cy - 35), 20)
    bd.line([S(*p) for p in hl], fill=(255, 120, 120, 200), width=5 * SS)
bd.ellipse([S(cx - 30, cy - 26)[0], S(cx - 30, cy - 26)[1], S(cx + 30, cy + 26)[0], S(cx + 30, cy + 26)[1]], fill=(190, 14, 32, 255))
bd.ellipse([S(cx - 18, cy - 18)[0], S(cx - 18, cy - 18)[1], S(cx + 8, cy + 4)[0], S(cx + 8, cy + 4)[1]], fill=(240, 80, 90, 255))
BOW = to_arr(bw)

# wreath around logo
wr = new_layer(); wdd = ImageDraw.Draw(wr)
lx, ly = 773, 1198
rng = random.Random(5)
for i in range(260):
    a = rng.random() * 6.283
    rr = 88 + rng.gauss(0, 7)
    x, y = lx + math.cos(a) * rr, ly + math.sin(a) * rr
    s = rng.uniform(9, 16)
    g = rng.choice([(20, 90, 40), (30, 120, 50), (15, 70, 35), (60, 150, 70)])
    ang = a + rng.uniform(-0.6, 0.6)
    pts = [(x + math.cos(ang) * s, y + math.sin(ang) * s), (x + math.cos(ang + 1.9) * s * 0.4, y + math.sin(ang + 1.9) * s * 0.4),
           (x - math.cos(ang) * s, y - math.sin(ang) * s), (x + math.cos(ang - 1.9) * s * 0.4, y + math.sin(ang - 1.9) * s * 0.4)]
    wdd.polygon([S(*p) for p in pts], fill=g + (255,))
for i in range(22):
    a = i / 22 * 6.283 + rng.random() * 0.2
    rr = 88 + rng.uniform(-10, 10)
    x, y = lx + math.cos(a) * rr, ly + math.sin(a) * rr
    col = (220, 20, 35) if i % 3 else (255, 200, 60)
    r0 = 8 if i % 3 else 7
    wdd.ellipse([S(x - r0, y - r0)[0], S(x - r0, y - r0)[1], S(x + r0, y + r0)[0], S(x + r0, y + r0)[1]], fill=col + (255,))
    wdd.ellipse([S(x - 3, y - 4)[0], S(x - 3, y - 4)[1], S(x, y - 1)[0], S(x, y - 1)[1]], fill=(255, 255, 255, 220))
WREATH = to_arr(wr)

def comp(dst, piece, alpha, scale=1.0, dy=0, anchor=None):
    arr, (y0, x0) = piece
    if alpha <= 0.001:
        return
    if scale != 1.0:
        h, w = arr.shape[:2]
        nh, nw = max(1, int(h * scale)), max(1, int(w * scale))
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.BILINEAR)
        ax, ay = anchor
        x0 = int(ax - (ax - x0) * scale); y0 = int(ay - (ay - y0) * scale)
        arr = np.asarray(im).astype(np.float32)
    y0 += int(dy)
    h, w = arr.shape[:2]
    ya, yb = max(0, y0), min(WH, y0 + h); xa, xb = max(0, x0), min(WW, x0 + w)
    if ya >= yb or xa >= xb:
        return
    sub = arr[ya - y0:yb - y0, xa - x0:xb - x0]
    a = sub[..., 3:4] / 255.0 * alpha
    dst[ya:yb, xa:xb] = dst[ya:yb, xa:xb] * (1 - a) + sub[..., :3] * a

def add_sprite(dst, x, y, spr, color, k):
    x, y = int(round(x)), int(round(y))
    r = SPR_R
    ya, yb = max(0, y - r), min(WH, y + r + 1); xa, xb = max(0, x - r), min(WW, x + r + 1)
    s = spr[ya - (y - r):yb - (y - r), xa - (x - r):xb - (x - r)][..., None]
    dst[ya:yb, xa:xb] += s * (np.array(color, np.float32) * k)

# ---------------------------------------------------------------- timeline
TL_L = 1.5   # left on
TL_R = 3.3   # right on
BLINK0, BLINK1 = 5.7, 8.5
DECO = 9.0

def lamp_levels(t):
    def turn_on(t, t0):
        if t < t0: return 0.0
        d = t - t0
        # quick flicker on (xenon strike)
        if d < 0.06: return 0.9
        if d < 0.11: return 0.2
        if d < 0.5: return 0.85 + 0.15 * ease(d / 0.5) + 0.25 * math.exp(-d * 10)
        return 1.0
    L = turn_on(t, TL_L); R = turn_on(t, TL_R)
    if BLINK0 <= t < BLINK1:
        d = t - BLINK0
        # pattern: double-blinks 3 times then alternate quick L/R
        cyc = d % 0.93
        if d < 2.8:
            on = not ((0.0 <= cyc < 0.16) or (0.3 <= cyc < 0.46))
            L = R = 1.0 if on else 0.0
        else:
            L = R = 1.0
    if BLINK0 <= t < BLINK1:
        d = t - BLINK0
        if 1.86 <= d < 2.8:
            ph = int((d - 1.86) / 0.117)
            L = 1.0 if ph % 2 == 0 else 0.0
            R = 1.0 - L
    return L, R

def flash_at(t):
    v = 0.0
    for t0 in (TL_L, TL_R):
        if t >= t0: v = max(v, 0.6 * math.exp(-(t - t0) * 9))
    if t >= DECO - 0.15:
        v = max(v, math.exp(-max(0, t - DECO) * 3.5) * (1 if t >= DECO else ease((t - DECO + 0.15) / 0.15)))
    return v

# camera keys (t, cx, cy, zoom, rot_deg)
L_C = P(262, 1150); R_C = P(AX - 262, 1160)
KEYS = [
    (0.0, 560, 1470, 1.55, -1.5),
    (1.4, 330, 1480, 1.95, -0.5),
    (2.5, 285, 1482, 2.15, 0.0),
    (2.75, 300, 1482, 2.15, 0.0),
    (3.15, 1235, 1492, 2.1, 0.5),
    (4.3, 1250, 1495, 2.3, 1.0),
    (5.6, 756, 1390, 1.08, 0.0),
    (8.5, 756, 1400, 1.14, 0.0),
    (9.0, 756, 1330, 1.32, 0.0),
    (12.5, 690, 1340, 1.12, -1.2),
    (15.5, 820, 1330, 1.12, 1.2),
    (20.0, 756, 1250, 1.32, 0.0),
]

def camera(t):
    for i in range(len(KEYS) - 1):
        a, b = KEYS[i], KEYS[i + 1]
        if a[0] <= t <= b[0]:
            u = (t - a[0]) / (b[0] - a[0])
            e = ease(u)
            return [a[k] + (b[k] - a[k]) * e for k in range(1, 5)]
    return list(KEYS[-1][1:])

def shake(t):
    amp = 3.0
    if BLINK0 <= t < BLINK1: amp = 7.0
    for t0 in (TL_L, TL_R):
        if 0 <= t - t0 < 0.4: amp += 18 * math.exp(-(t - t0) * 8)
    if 0 <= t - DECO < 0.5: amp += 22 * math.exp(-(t - DECO) * 7)
    return (amp * (math.sin(t * 13.1) * 0.6 + math.sin(t * 29.7 + 1) * 0.4),
            amp * (math.sin(t * 11.3 + 2) * 0.6 + math.sin(t * 23.9) * 0.4))

# snow (screen space)
srng = np.random.default_rng(3)
NS = 420
SN_X = srng.uniform(0, OUT_W, NS); SN_Y0 = srng.uniform(-OUT_H, OUT_H, NS)
SN_R = srng.uniform(1.5, 6.5, NS); SN_V = SN_R * 32 + srng.uniform(20, 60, NS)
SN_PH = srng.uniform(0, 6.28, NS)

try:
    FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 112)
    FONT2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 150)
except Exception:
    FONT = FONT2 = ImageFont.load_default()

def text_layer():
    lay = Image.new('RGBA', (OUT_W, 520), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for txt, f, y in (('З Новим роком!', FONT, 80), ('2027', FONT2, 230)):
        w = d.textlength(txt, font=f)
        d.text(((OUT_W - w) / 2, y), txt, font=f, fill=(255, 214, 120, 255), stroke_width=4, stroke_fill=(120, 60, 10, 255))
    glow = lay.filter(ImageFilter.GaussianBlur(18))
    g = Image.new('RGBA', lay.size, (0, 0, 0, 0))
    g.paste((255, 190, 80, 255), mask=glow.split()[3])
    out = Image.alpha_composite(Image.eval(g, lambda v: v), lay)
    return out
TEXT = text_layer()
TEXT_T = 15.0

# vignette
yy, xx = np.mgrid[0:OUT_H, 0:OUT_W]
VIG = (1 - 0.38 * (((xx - OUT_W / 2) / (OUT_W / 2)) ** 2 + ((yy - OUT_H / 2) / (OUT_H / 2)) ** 2) ** 1.3).clip(0.5, 1)[..., None].astype(np.float32)

prev_cam = {}

def render(fi):
    t = fi / FPS
    L, R = lamp_levels(t)
    img = OFF.copy()
    y0, y1, x0, x1 = bbL; img[y0:y1, x0:x1] += DLc * L
    y0, y1, x0, x1 = bbR; img[y0:y1, x0:x1] += DRc * R
    boost = 1.0
    if BLINK0 <= t < BLINK1: boost = 1.15
    y0, y1, x0, x1 = bbBL; img[y0:y1, x0:x1] += BLc * (L * boost)
    y0, y1, x0, x1 = bbBR; img[y0:y1, x0:x1] += BRc * (R * boost)
    # darken scene a bit before lights come on
    pre = 1.0 - 0.25 * (1 - ease((t - 0.0) / 1.5)) if t < TL_L else 1.0
    if t < TL_L:
        img *= pre

    if t >= DECO:
        # wire fades in with garland
        comp(img, WIRE, ease((t - 9.3) / 0.6) * 0.9)
        # ribbon wipe + bow pop
        if t >= 11.8:
            comp(img, RIBBON, ease((t - 11.8) / 0.3))
        if t >= 12.1:
            d = t - 12.1
            sc = 0.2 + 0.8 * ease_out(d / 0.35) + 0.15 * math.sin(min(d, 0.9) * 10) * math.exp(-d * 5)
            comp(img, BOW, min(1, d / 0.15), scale=sc, dy=-90 * (1 - ease_out(d / 0.35)), anchor=(758, 985 + OY))
        if t >= 12.8:
            d = t - 12.8
            sc = 0.5 + 0.5 * ease_out(d / 0.5)
            comp(img, WREATH, min(1, d / 0.25), scale=sc, anchor=(773, 1198 + OY))
        # bulbs
        chase = t * 3.0
        for i, (bx_, by_, col, ta, ph) in enumerate(bulbs):
            if t < ta: continue
            d = t - ta
            pop = 1.0 + 1.6 * math.exp(-d * 6)
            tw = 0.72 + 0.28 * math.sin(t * 4.2 + ph)
            ch = 0.85 + 0.35 * (1 if (i + int(chase)) % 4 == 0 and t > 14 else 0)
            k = min(1.0, d / 0.08) * pop * tw * ch
            add_sprite(img, bx_, by_, GLOW, col, k * 0.55)
            add_sprite(img, bx_, by_, CORE, (255, 255, 255), k * 0.8)
            add_sprite(img, bx_, by_, CORE, col, k * 0.9)

    world_im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    cx, cy, z, rot = camera(t)
    sx, sy = shake(t)
    cx += sx / z; cy += sy / z
    vw = WW / z
    vh = WH / z
    m = 1.0 + abs(math.radians(rot)) * 1.9 + 0.01
    cx = min(max(cx, vw * m / 2), WW - vw * m / 2)
    cy = min(max(cy, vh * m / 2), WH - vh * m / 2)
    s = vw / OUT_W
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)
    # out (u,v) -> world: center + R*(u-cu, v-cv)*s
    A = ca * s; B = -sa * s; C = sa * s; D = ca * s
    cu, cv = OUT_W / 2, OUT_H / 2
    coeffs = (A, B, cx - A * cu - B * cv, C, D, cy - C * cu - D * cv)
    out = world_im.transform((OUT_W, OUT_H), Image.AFFINE, coeffs, resample=Image.BILINEAR, fillcolor=(10, 10, 14))

    # motion blur on whip pan (horizontal only)
    t2 = max(0.0, t - 1 / FPS)
    vel = abs(camera(t)[0] - camera(t2)[0]) / s
    arr = np.asarray(out).astype(np.float32)
    if vel > 20:
        rad = int(min(90, vel * 0.7))
        cs = np.cumsum(np.pad(arr, ((0, 0), (rad + 1, rad), (0, 0)), mode='edge'), axis=1)
        arr = (cs[:, 2 * rad + 1:] - cs[:, :-2 * rad - 1]) / (2 * rad + 1)

    # snow
    if t >= DECO - 0.2:
        dens = ease((t - DECO + 0.2) / 2.0)
        n = int(NS * dens)
        sl = Image.new('L', (OUT_W, OUT_H), 0)
        sd = ImageDraw.Draw(sl)
        tt = t - DECO
        for i in range(n):
            y = (SN_Y0[i] + SN_V[i] * tt) % (OUT_H + 40) - 20
            x = (SN_X[i] + 30 * math.sin(tt * 1.3 + SN_PH[i])) % OUT_W
            r = SN_R[i]
            sd.ellipse([x - r, y - r, x + r, y + r], fill=int(150 + 100 * (r / 6.5)))
        sl = sl.filter(ImageFilter.GaussianBlur(1.3))
        sa_ = np.asarray(sl).astype(np.float32)[..., None] / 255.0
        arr = arr * (1 - sa_ * 0.85) + np.array([240, 245, 255], np.float32) * sa_ * 0.85

    # flash
    f = flash_at(t)
    if f > 0.001:
        arr = arr + (np.array([255, 245, 230], np.float32) - arr) * min(1, f) * 0.85

    # grade: cool before deco, warmer after
    if t < DECO:
        arr *= np.array([0.95, 0.98, 1.06], np.float32)
    else:
        w = ease((t - DECO) / 2)
        arr *= np.array([1.0 + 0.05 * w, 1.0, 1.0 - 0.03 * w], np.float32)
    arr *= VIG
    # fade in/out
    if t < 0.4: arr *= t / 0.4
    if t > DUR - 0.6: arr *= max(0, (DUR - t) / 0.6)
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

    if t >= TEXT_T:
        d = t - TEXT_T
        al = ease(d / 0.8)
        lay = TEXT.copy()
        sc = 0.85 + 0.15 * ease_out(d / 0.8)
        lay = lay.resize((int(OUT_W * sc), int(520 * sc)), Image.LANCZOS)
        if al < 1:
            lay.putalpha(lay.split()[3].point(lambda v: int(v * al)))
        if t > DUR - 0.6:
            k = max(0, (DUR - t) / 0.6)
            lay.putalpha(lay.split()[3].point(lambda v: int(v * k)))
        out.paste(lay, ((OUT_W - lay.width) // 2, 170 - (lay.height - 520) // 2), lay)
    return out.tobytes()

if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'video'
    if mode == 'test':
        for t in [float(x) for x in sys.argv[2:]]:
            Image.frombytes('RGB', (OUT_W, OUT_H), render(int(t * FPS))).resize((540, 960)).save(f'test_{t:05.2f}.png')
    else:
        p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OUT_W}x{OUT_H}', '-r', str(FPS), '-i', '-',
                              '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', 'silent.mp4'], stdin=subprocess.PIPE)
        with Pool(4) as pool:
            for i, fr in enumerate(pool.imap(render, range(NF), chunksize=4)):
                p.stdin.write(fr)
                if i % 60 == 0: print(i, flush=True)
        p.stdin.close(); p.wait()
