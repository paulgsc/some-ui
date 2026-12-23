# The score as a promise (session code, CONVO-PD). The intro introduces every instrument the episode will use,
# in one key at one tempo, and sets the loudest it will ever get. Nothing new appears later, no change of key,
# and nothing exceeds the intro's peak. Crescendos are made inside the palette (density, octaves, brightness,
# the lead line climbing); results are harmony (major, minor, suspended), never a new noise.
# The bed follows the conversation lazily: it opens only in a real silence, slowly, and settles before speech.
import json, sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, lfilter

S = '/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
R = 48000
TL = json.load(open(f'{S}/fe/timeline.json'))
TOTAL = TL['total']; N = int(TOTAL * R)
LINES = TL['lines']; SCENES = TL['scenes']; L = {l['id']: l for l in LINES}
db = lambda x: 10 ** (x / 20)
def T(n): return np.arange(n) / R
def lp(x, hz, o=2): return sosfilt(butter(o, min(hz, R / 2 - 100), 'low', fs=R, output='sos'), x)
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def add(buf, at, x, g=1.0):
    i = int(at * R)
    if i >= len(buf) or i + len(x) <= 0: return
    a = max(0, -i); m = min(len(x), len(buf) - i); buf[i + a:i + m] += x[a:m] * g
def saw(f, n, H=12, det=0.0):
    t = T(n); x = np.zeros(n)
    for k in range(1, H + 1):
        if f * k > R / 2.2: break
        x += np.sin(2 * np.pi * k * f * (1 + det) * t) / k
    return x
def env(n, a, r):
    e = np.ones(n); na = min(n, int(a * R)); nr = min(n - na, int(r * R))
    if na: e[:na] = np.linspace(0, 1, na)
    if nr: e[n - nr:] = np.linspace(1, 0, nr)
    return e
# ---- the palette: four voices, the same in every section ----
def v_pad(notes, dur, cut):
    n = int(dur * R); x = sum(saw(hz(m), n, 10, 0.003) + saw(hz(m), n, 10, -0.003) for m in notes)
    return lp(x, cut) * env(n, 0.6, min(0.8, dur / 3)) / (2 * len(notes))
def v_bass(m, dur):
    n = int(dur * R); t = T(n)
    return (np.sin(2 * np.pi * hz(m) * t) + 0.25 * np.sin(4 * np.pi * hz(m) * t)) * env(n, 0.04, 0.12)
def v_clock(m, dur, cut, H):
    n = int(dur * R); return lp(saw(hz(m), n, H), cut) * np.exp(-T(n) * 10) * env(n, 0.004, 0.02)
def v_tick(m, dur, cut, decay):
    n = int(dur * R); t = T(n); f = hz(m)
    x = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t) + 0.08 * np.sin(6 * np.pi * f * t)
    return lp(x, cut) * np.exp(-t * decay) * env(n, 0.006, min(0.03, dur / 4))
def v_lead(m, dur, cut):
    n = int(dur * R); x = saw(hz(m), n, 12, 0.002) + saw(hz(m), n, 12, -0.003)
    return lp(x, cut) * env(n, 0.08, min(0.4, dur / 2)) * 0.5
def space(x, secs=2.0, wet=0.25, seed=11):
    n = int(secs * R); ir = np.random.default_rng(seed).uniform(-1, 1, n) * np.exp(-T(n) * (6.9 / secs)); ir = lp(ir, 4500); ir /= np.sqrt(np.sum(ir ** 2))
    return x * (1 - wet) + fftconvolve(x, ir)[:len(x)] * wet * 0.5

# ---- the episode's shape: one intensity curve, 0..1 ----
speech = [(l['start'], l['end']) for l in LINES]
moments = [s for s in SCENES if s['kind'] == 'moment']
BIG = {'td-run': 1.75, 'backflip': 1.45, 'goalpost': 0.2, 'fumble': 1.05, 'laptop': 1.18, 'flag-stomp': 0.85, 'offset': 0.9}
INTRO_END = L['b1']['start'] - 0.2
OUTRO_AT = L['f_b']['end'] + 0.3
V = ['v_long', 'v_flag', 'v_disc', 'v_niners', 'v_clock']
bets = [(n, L[f'k{n}']['start'], L[V[n - 1]]['start'], L[V[n - 1]]['mark']) for n in range(1, 6)]
def intensity(t):
    if t < INTRO_END: return 0.3 + 0.55 * (t / INTRO_END) ** 1.3
    if t >= OUTRO_AT: return min(0.9, 0.6 + 0.3 * (t - OUTRO_AT) / 3)
    for m in moments:
        a, b = m['start'], m['end']; pay = a + 0.35 + BIG[m['moment']]; peak = max(pay, a + 1.2)
        if a <= t < b + 1.0:
            if t < peak: return 0.55 + 0.45 * ((t - a) / (peak - a)) ** 1.5
            return max(0.5, 1.0 - 0.5 * (t - peak) / (b + 1.0 - peak))
    for n, a, b, _ in bets:
        if a - 0.3 <= t < b: return 0.4 + 0.035 * n + (0.2 + 0.02 * n) * (t - a) / max(0.1, b - a)
    return 0.38
def harmony(t, prog, beat):
    """The chord at t: the progression, except where a result is being felt (the call's line and its ceremony)."""
    for n, a, b, mark in bets:
        m = moments[n - 1]
        if b - 0.05 <= t < m['end'] + 0.6:
            return {'right': 'major', 'wrong': 'fall', 'split': 'sus'}[mark], b
    return prog[int(t / (beat * 8)) % len(prog)], None   # two bars a chord: a ballad's pace

def score(st):
    key, bpm, prog = st['key'], st['bpm'], st['prog']; beat = 60 / bpm
    pad, bass, clock, lead = (np.zeros(N) for _ in range(4))
    tonic = 48 + key
    def chord_notes(c, since, t):
        if c == 'major': return [tonic, tonic + 4, tonic + 7]                       # the same root, resolved
        if c == 'fall': return [tonic + 5, tonic + 8, tonic + 12] if t - since < beat * 4 else [tonic, tonic + 3, tonic + 7]  # iv, then i
        if c == 'sus': return [tonic, tonic + 5, tonic + 7]                           # suspended: undecided
        r, minor = c; return [tonic + r, tonic + r + (3 if minor else 4), tonic + r + 7]
    b = 0; last = None; pads = []; soft = st.get('soft', 0)
    while b * beat < TOTAL:
        t = b * beat; I = intensity(t); c, since = harmony(t, prog, beat); notes = chord_notes(c, since, t)
        key_now = (str(c), notes[0])
        if soft == 0:
            if key_now != last or b % 8 == 0:
                dur = beat * 8; add(pad, t, v_pad([x + 12 for x in notes], dur + 0.8, 700 + 1600 * I), 1.0); last = key_now
        elif key_now != last:   # one pad per chord, handed over cleanly at the next change
            pads.append((t, notes, I)); last = key_now
        add(bass, t, v_bass(notes[0] - 12, beat * 0.98), 0.5)
        if soft == 0:
            sub = 2 if I < 0.5 else 4
            for k in range(sub):
                m = notes[[0, 2, 1, 2][k % 4]] + 12 + (12 if I > 0.78 and k % 2 else 0)
                add(clock, t + k * beat / sub, v_clock(m, beat / sub * 1.5, 1000 + 2600 * I, st['clockH']), 0.5 + 0.5 * I)
        else:   # the clock: mid register only, each tick gone before the next, sixteenths only at a ceremony's peak (soft 1)
            sub = (4 if I > 0.8 else 2) if soft == 1 else (1 if I < 0.45 else 2)
            for k in range(sub):
                m = notes[[0, 2, 1, 2][k % 4]] + 12
                add(clock, t + k * beat / sub, v_tick(m, beat / sub, 1300 + (500 if soft == 1 else 200) * I, 26 if soft == 1 else 32), 0.55 + 0.45 * I)
        lead_on = I > 0.5 if soft < 2 else I > 0.62
        if lead_on and b % 2 == 0:
            step = min(4, int((I - 0.5) * 10)); line = [notes[0], notes[1], notes[2], notes[0] + 12, notes[1] + 12]
            if soft == 0: add(lead, t, v_lead(line[step] + 12, beat * 2, 1400 + 2200 * I), (I - 0.5) * 2)
            else:   # a warm lead, an octave lower, held: one long note, then the next
                n2 = int(beat * 2 * R); x = v_lead(min(line[step], notes[2]) + (12 if soft == 1 else 0), beat * 2, 900 + 600 * I) * env(n2, 0.2, 0.45)
                add(lead, t, x, (I - 0.5) * 2)
        b += 1
    for i, (t0, notes, I0) in enumerate(pads):
        t1 = pads[i + 1][0] if i + 1 < len(pads) else TOTAL
        add(pad, t0, v_pad(notes if soft == 2 else [x + 12 for x in notes], t1 - t0 + 0.3, 600 + 700 * I0), 1.0)
    if st['pump']:   # the pad breathes on every beat
        ph = (T(N) % beat) / beat; pad *= 0.45 + 0.55 * np.clip(ph * 2.2, 0, 1) ** 1.5
    # each voice's level grows with the intensity: the crescendo is the same instruments, more of them
    Ic = np.interp(T(N), np.arange(0, TOTAL, 0.05), [intensity(x) for x in np.arange(0, TOTAL, 0.05)])
    mix = pad * st['mix'][0] * (0.6 + 0.4 * Ic) + bass * st['mix'][1] + clock * st['mix'][2] * (0.5 + 0.5 * Ic) + lead * st['mix'][3]
    return space(mix, 2.0, 0.24)

# ---- the lazy bed and the promise ----
import os
UNDER = db(float(os.environ.get('UNDER_DB', '-17'))); OPEN_MIN = 1.2; RISE_MAX, FALL = 0.8, 0.4
def bed_env():
    merged = []
    for a, b in sorted(speech):
        if merged and a - merged[-1][1] < OPEN_MIN: merged[-1][1] = max(merged[-1][1], b)
        else: merged.append([a, b])
    g = np.full(N, UNDER); t = T(N); edges = [-1.0] + [x for ab in merged for x in ab] + [TOTAL + 1]
    for i in range(0, len(edges) - 1, 2):
        a, b = edges[i], edges[i + 1]
        if b - a < OPEN_MIN: continue
        rise = min(RISE_MAX, (b - a) / 3); i0, i1 = max(0, int(a * R)), min(N, int(b * R)); tt = t[i0:i1]
        w = np.minimum(np.clip((tt - a) / rise, 0, 1), np.clip((b - tt) / FALL, 0, 1) if b < TOTAL else 1); w = w * w * (3 - 2 * w)
        g[i0:i1] = np.maximum(g[i0:i1], UNDER + (1 - UNDER) * w)
    return g
def rms400(x):
    k = int(0.4 * R); c = np.cumsum(np.concatenate([[0], x * x])); return np.sqrt(np.maximum(0, (c[k:] - c[:-k]) / k) + 1e-12)
def promise(x, intro_end):
    """Nothing after the intro is louder than the intro's own peak. A look-ahead ceiling: the needed gain's minimum
    over 0.8 s, then averaged over 0.4 s, is never above the need anywhere, and never moves faster than 0.4 s."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    lv = rms400(x); peak = lv[:int(intro_end * R)].max(); hop = int(0.01 * R)
    need = np.minimum(1, peak / lv[::hop])
    g = uniform_filter1d(minimum_filter1d(need, size=81, mode='nearest'), size=41, mode='nearest')
    g = np.minimum(g, 1); gfull = np.interp(np.arange(len(x)), np.arange(len(g)) * hop + int(0.2 * R), g)
    return x * gfull, peak

STYLES = {
    'countdown': dict(key=4, bpm=122, prog=[(0, True), (8, False), (10, False), (7, False)], pump=False, clockH=10, mix=(0.9, 0.55, 0.32, 0.5)),   # E minor
    'countdown_soft': dict(key=4, bpm=122, prog=[(0, True), (8, False), (10, False), (7, False)], pump=False, clockH=10, soft=1, mix=(0.9, 0.55, 0.42, 0.5)),
    'countdown_softer': dict(key=4, bpm=122, prog=[(0, True), (8, False), (10, False), (7, False)], pump=False, clockH=10, soft=2, mix=(0.95, 0.55, 0.45, 0.5)),
    'cinematic': dict(key=0, bpm=76, prog=[(0, True), (8, False), (3, False), (10, False)], pump=True, clockH=14, mix=(1.1, 0.6, 0.22, 0.6)),   # C minor
    'blend':     dict(key=2, bpm=100, prog=[(0, True), (8, False), (10, False), (7, False)], pump=True, clockH=12, mix=(1.0, 0.58, 0.27, 0.55)),  # D minor
}
if __name__ == '__main__':
    name = sys.argv[1]; music = score(STYLES[name]) * bed_env()
    music, peak = promise(music, INTRO_END)
    lv = rms400(music); after = lv[int((INTRO_END + 0.5) * R):]
    print(name, 'promise: loudest after the intro is', round(20 * np.log10(after.max() / peak), 2), 'dB against the intro peak')
    out = os.environ.get('OUT', name); sf.write(f'{S}/fe/{out}.music.wav', (music / np.abs(music).max() * 0.9).astype(np.float32), R, subtype='FLOAT')
