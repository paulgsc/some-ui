# A score that follows the episode (session code, CONVO-PD): an intro that promises, a groove that yields
# to speech and fills every gap, a build into each call, a stinger on the result, a ceremony cue, an outro.
# Deterministic: fixed seeds, no samples. Three directions that differ in key, tempo and sound.
import json, sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve

S = '/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
R = 48000
TL = json.load(open(f'{S}/ipep/timeline.json'))
TOTAL = TL['total']; N = int(TOTAL * R)
LINES = TL['lines']; SCENES = TL['scenes']
rng = np.random.default_rng(7)
db = lambda x: 10 ** (x / 20)
def T(n): return np.arange(n) / R
def lp(x, hz, o=2): return sosfilt(butter(o, min(hz, R / 2 - 100), 'low', fs=R, output='sos'), x)
def hp(x, hz, o=2): return sosfilt(butter(o, hz, 'high', fs=R, output='sos'), x)
def bp(x, a, b, o=2): return sosfilt(butter(o, [a, b], 'band', fs=R, output='sos'), x)
def noise(n, seed): return np.random.default_rng(seed).uniform(-1, 1, n)
def add(buf, at, x, g=1.0):
    i = int(at * R)
    if i >= len(buf) or i + len(x) <= 0: return
    a = max(0, -i); m = min(len(x), len(buf) - i)
    buf[i + a:i + m] += x[a:m] * g
def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)

# ---- instruments ----
def saw(f, n, H=14, det=0.0):
    t = T(n); x = np.zeros(n)
    for k in range(1, H + 1):
        if f * k > R / 2.2: break
        x += np.sin(2 * np.pi * k * f * (1 + det) * t) / k
    return x
def env(n, a=0.01, d=0.2, s=0.6, r=0.2):
    t = T(n); e = np.ones(n) * s
    na, nd, nr = int(a * R), int(d * R), int(r * R)
    e[:na] = np.linspace(0, 1, max(na, 1))[:na]
    e[na:na + nd] = np.linspace(1, s, max(nd, 1))[:len(e[na:na + nd])]
    if nr: e[-nr:] *= np.linspace(1, 0, nr)
    return e
def pad(notes, dur, cut=1400, H=10):
    n = int(dur * R); x = sum(saw(hz(m), n, H, 0.003) + saw(hz(m), n, H, -0.003) for m in notes)
    return lp(x, cut) * env(n, 0.35, 0.3, 0.8, min(0.6, dur / 3)) / (2 * len(notes))
def pluck(m, dur=0.25, cut=2600, H=10):
    n = int(dur * R); x = saw(hz(m), n, H)
    return lp(x, cut) * np.exp(-T(n) * 9)
def brass(notes, dur=0.5, cut=2400):
    n = int(dur * R); x = sum(saw(hz(m), n, 14, 0.002) + saw(hz(m), n, 14, -0.004) for m in notes)
    return lp(x, cut) * env(n, 0.015, 0.15, 0.5, 0.2) / len(notes)
def sub(m, dur):
    n = int(dur * R); t = T(n)
    return (np.sin(2 * np.pi * hz(m) * t) + 0.3 * np.sin(4 * np.pi * hz(m) * t)) * env(n, 0.01, 0.1, 0.8, 0.08)
def kick(f0=110, f1=45):
    n = int(0.38 * R); t = T(n); f = f1 + (f0 - f1) * np.exp(-t * 32)
    return np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 7)
def tom(f0=160, f1=95, seed=1):
    n = int(0.5 * R); t = T(n); f = f1 + (f0 - f1) * np.exp(-t * 18)
    return np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 6) + 0.15 * lp(noise(n, seed), 1500) * np.exp(-t * 20)
def snare(seed=2):
    n = int(0.25 * R); t = T(n)
    return bp(noise(n, seed), 1200, 7000) * np.exp(-t * 18) * 0.8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.4
def clap(seed=3):
    n = int(0.3 * R); t = T(n); x = bp(noise(n, seed), 900, 3500)
    e = np.exp(-t * 14)
    for k in (0.0, 0.011, 0.022): e += np.where((t >= k) & (t < k + 0.008), 1.5, 0)
    return x * e * 0.6
def hat(seed=4, open_=False):
    n = int((0.35 if open_ else 0.06) * R); t = T(n)
    return hp(noise(n, seed), 7000) * np.exp(-t * (8 if open_ else 70)) * 0.5
def crash(seed=5, dur=2.8):
    n = int(dur * R); t = T(n)
    return hp(noise(n, seed), 3500) * np.exp(-t * 1.6) * 0.6
def boom(seed=6):
    n = int(2.2 * R); t = T(n); f = 32 + 60 * np.exp(-t * 6)
    return np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 1.8) + 0.3 * lp(noise(n, seed), 300) * np.exp(-t * 3)
def riser(dur, f0=180, f1=1400, seed=8):
    n = int(dur * R); t = T(n); u = t / dur
    f = f0 * (f1 / f0) ** u
    tone = np.sin(2 * np.pi * np.cumsum(f) / R) + 0.5 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / R)
    nz = noise(n, seed); bright = np.zeros(n)
    for k, c in enumerate((800, 2000, 5000)):  # three bands crossfaded upward: the noise "opens"
        w = np.clip(u * 3 - k, 0, 1); bright += bp(nz, c * 0.6, c * 1.6) * w
    return (0.35 * tone + 0.8 * bright) * u ** 2.2
def reverse_crash(dur=1.6, seed=9): return crash(seed, dur)[::-1] * 0.9
def crowd(dur, seed=10, rise=True):  # a stadium's roar: band noise with a slow swell
    n = int(dur * R); t = T(n); x = bp(noise(n, seed), 300, 2600) + 0.5 * bp(noise(n, seed + 1), 2600, 6000)
    e = np.minimum(1, t / 0.4) * np.exp(-np.maximum(0, t - dur * 0.5) * 2.5) if rise else np.exp(-t * 1.2) * np.minimum(1, t / 0.15)
    return x * e * 0.5
def space(x, secs=1.8, wet=0.25, seed=11):  # a stadium's air: a decaying-noise impulse
    n = int(secs * R); ir = noise(n, seed) * np.exp(-T(n) * (6.9 / secs)); ir = lp(ir, 5000); ir /= np.sqrt(np.sum(ir ** 2))
    return x * (1 - wet) + fftconvolve(x, ir)[:len(x)] * wet * 0.5

# ---- the episode's events ----
L = {l['id']: l for l in LINES}
speech = [(l['start'], l['end']) for l in LINES]
moments = [s for s in SCENES if s['kind'] == 'moment']
verdicts = [l for l in LINES if l['kind'] == 'verdict' and l.get('mark')]
BIG = {'td-run': 1.75, 'backflip': 1.45, 'goalpost': 0.2, 'fumble': 1.05, 'laptop': 1.18, 'flag-stomp': 0.85, 'offset': 0.9}
INTRO_END = L['m0']['start'] - 0.2
OUTRO_AT = L['t10']['end'] + 0.3
bets = [(int(L[f'k{n}']['id'][1]), L[f'k{n}']['start'], L[f'v{n}']['start']) for n in range(1, 7)]
def section_at(t):
    if t < INTRO_END: return 'intro'
    if t >= OUTRO_AT: return 'outro'
    for n, a, b in bets:
        if a - 0.5 <= t < b: return f'bet{n}'
    if t < bets[0][1]: return 'intuition'
    return 'after'

def duck_env():
    """1 in silence, UNDER while anyone speaks, in 60 ms before a line and out 150 ms after it."""
    g = np.ones(N); t = T(N)
    for a, b in speech:
        i0, i1 = int((a - 0.06) * R), int((b + 0.15) * R)
        seg = slice(max(0, i0), min(N, i1)); tt = t[seg]
        w = np.minimum(np.clip((tt - (a - 0.06)) / 0.06, 0, 1), np.clip(((b + 0.15) - tt) / 0.15, 0, 1))
        g[seg] = np.minimum(g[seg], 1 - w * (1 - UNDER))
    return g
UNDER = db(-17)

def score(style):
    bpm, key, prog = style['bpm'], style['key'], style['prog']
    beat = 60 / bpm; bar = beat * 4
    groove, build, hits, cer, intro_out = (np.zeros(N) for _ in range(5))
    # 1) the groove: a chord every bar, bass and a pulse; its weight follows a crescendo across the bets
    t = 0.0; bi = 0
    while t < TOTAL:
        sec = section_at(t); chord = prog[bi % len(prog)]
        level = {'intro': 0.9, 'intuition': 0.55, 'after': 0.6, 'outro': 1.0}.get(sec, 0.55 + 0.07 * int(sec[3:]) if sec.startswith('bet') else 0.6)
        style['bar'](groove, t, chord, beat, sec, level)
        t += bar; bi += 1
    # 2) each bet builds: from "Here's bet n" to the call, layers stack, and a riser climbs into the result
    for n, a, b in bets:
        style['build'](build, a, b, beat, n)
        ru = min(3.2, b - a); add(build, b - ru, riser(ru, seed=20 + n), 0.55 + 0.05 * n)
        add(build, b - 1.6, reverse_crash(1.6, seed=30 + n), 0.5)
    # 3) the result lands on the call's first word
    for v in verdicts: style['hit'](hits, v['start'] - 0.02, v['mark'])
    # 4) the ceremony: its own cue for the moment, with a hit on the payoff
    for m in moments:
        style['ceremony'](cer, m['start'], m['end'] - m['start'], m['mark'], m['start'] + 0.35 + BIG[m['moment']])
    # 5) the intro's promise and the outro's close
    style['intro'](intro_out, 0.0, INTRO_END)
    style['outro'](intro_out, OUTRO_AT, TOTAL - OUTRO_AT)
    return groove, build, hits, cer, intro_out

# ---------------- the three directions ----------------
def chordnotes(root, minor=True, oct=48): return [oct + root, oct + root + (3 if minor else 4), oct + root + 7]

def d1():  # "Countdown": E minor, 122 bpm, a ticking sixteenth ostinato, four-on-the-floor in the bets, bright brass
    K = 4  # E
    prog = [(K, True), (K + 8, False), (K + 10, False), (K + 7, False)]  # Em  C  D  B: the B major pulls home
    def bar(buf, t, ch, beat, sec, lv):
        r, mi = ch; notes = chordnotes(r, mi)
        add(buf, t, pad([m + 12 for m in notes], beat * 4, 1500), 0.35 * lv)
        for b in range(4): add(buf, t + b * beat, sub(36 + r, beat * 0.9), 0.5 * lv)
        pat = [0, 12, 7, 12, 3 if mi else 4, 12, 7, 15 if mi else 16]
        dens = 2 if sec in ('intuition', 'after') else 4
        for s in range(16):
            if s % (4 // (dens // 2) if dens > 2 else 2) and dens == 2: continue
            add(buf, t + s * beat / 4, pluck(60 + r + pat[s % 8], 0.2, 2400), 0.16 * lv)
        if sec != 'intuition' and sec != 'after':
            for b in range(4): add(buf, t + b * beat, kick(), 0.55 * lv)
    def build(buf, a, b, beat, n):
        t = a; k = 0
        while t < b:
            u = (t - a) / max(0.1, b - a)
            add(buf, t, hat(40 + k), 0.25 + 0.35 * u)
            if u > 0.55 and k % 2 == 0: add(buf, t, snare(60 + k), 0.15 + 0.5 * (u - 0.55))
            t += beat / 4 if u < 0.7 else beat / 8; k += 1
    def hit(buf, at, mark):
        if mark == 'right': add(buf, at, brass([52, 56, 59, 64], 1.2, 3200), 0.9); add(buf, at, crash(70), 0.8); add(buf, at, boom(71), 0.7)
        elif mark == 'wrong':
            for i, m in enumerate([40, 39, 38]): add(buf, at + i * 0.32, brass([m, m + 7], 0.45 if i < 2 else 1.0, 1400), 0.8)
            add(buf, at, tom(120, 70), 0.6)
        else: add(buf, at, brass([45, 47, 52, 57], 1.4, 2600), 0.8); add(buf, at, crash(72), 0.5)  # A sus2: unresolved
    def ceremony(buf, at, dur, mark, pay):
        beat = 60 / 122
        if mark == 'right':
            seq = [(4, False), (11, False), (1, True), (9, False)]  # E  B  C#m  A
            for i in range(int(dur / beat)):
                r, mi = seq[(i // 2) % 4]; t = at + i * beat
                add(buf, t, brass(chordnotes(r, mi, 52), beat * 0.8, 3400), 0.45); add(buf, t, kick(), 0.6)
                if i % 2: add(buf, t, clap(80 + i), 0.6)
                for s in range(2): add(buf, t + s * beat / 2, hat(90 + i * 2 + s), 0.35)
            add(buf, pay, crash(75), 0.7)
        elif mark == 'wrong':
            for i, (r, mi) in enumerate([(4, True), (0, False), (11, False)]):
                add(buf, at + i * 1.2, pad(chordnotes(r, mi, 40), 1.4, 900), 0.8); add(buf, at + i * 1.2, tom(110, 60, 85 + i), 0.5)
        else:
            for i in range(4): add(buf, at + i * 1.0, brass([45, 50, 52, 57] if i % 2 == 0 else [47, 52, 54, 59], 0.8, 2200), 0.45)
    def intro(buf, at, dur):
        for s in range(int(dur / (60 / 122 / 4))):
            t = at + s * 60 / 122 / 4; u = t / dur
            add(buf, t, pluck(64 + [0, 12, 7, 12, 3, 12, 7, 15][s % 8], 0.18, 600 + 3000 * u), 0.25 * (0.4 + 0.6 * u))
        add(buf, at + dur - 2.6, riser(2.6, seed=101), 0.7); add(buf, at + dur - 0.02, brass([40, 47, 52, 55, 59], 1.6, 3000), 0.9)
        add(buf, at + dur - 0.02, crash(102), 0.8); add(buf, at + dur - 0.02, boom(103), 0.8)
    def outro(buf, at, dur):
        seq = [(4, True), (0, False), (2, False), (11, False)]
        for i in range(int((dur - 3) / (60 / 122 * 2))):
            r, mi = seq[i % 4]; t = at + i * 60 / 122 * 2
            add(buf, t, brass(chordnotes(r, mi, 52), 1.0, 2800), 0.4); add(buf, t, kick(), 0.5)
        end = at + dur - 3.2; add(buf, end, brass([40, 47, 52, 56, 59, 64], 3.0, 3400), 0.9); add(buf, end, crash(104), 0.8); add(buf, end, boom(105), 0.8)
    return dict(bpm=122, key=K, prog=prog, bar=bar, build=build, hit=hit, ceremony=ceremony, intro=intro, outro=outro)

def d2():  # "Stadium": A minor, 92 bpm, stomps, claps and toms, a horn motif, and the crowd itself
    K = 9  # A
    prog = [(K, True), (K + 5, True), (K + 8, False), (K + 7, False)]  # Am  Dm  F  E
    def bar(buf, t, ch, beat, sec, lv):
        r, mi = ch; notes = chordnotes(r, mi, 45)
        add(buf, t, pad([m + 12 for m in notes], beat * 4, 1100, 8), 0.4 * lv)
        add(buf, t, sub(33 + r, beat * 3.6), 0.45 * lv)
        for b in range(4):  # stomp stomp clap
            if b in (0, 1): add(buf, t + b * beat, tom(95, 55, 200 + b), 0.65 * lv)
            if b == 2: add(buf, t + b * beat, clap(210), 0.75 * lv)
            if b == 3 and sec.startswith('bet'): add(buf, t + b * beat + beat / 2, tom(140, 90, 220), 0.4 * lv)
    def build(buf, a, b, beat, n):  # a tom roll that tightens, and the crowd leaning in
        t = a; k = 0
        while t < b:
            u = (t - a) / max(0.1, b - a)
            if u > 0.3: add(buf, t, tom(170 - 50 * u, 110 - 30 * u, 300 + k), 0.2 + 0.5 * u)
            t += beat / (1 if u < 0.5 else 2 if u < 0.8 else 4); k += 1
        add(buf, a, crowd(b - a + 0.2, 400 + n), 0.5 + 0.05 * n)
    def hit(buf, at, mark):
        if mark == 'right': add(buf, at, brass([45, 52, 57, 61, 64], 1.6, 2600), 0.85); add(buf, at, crowd(3.0, 500, True), 1.1); add(buf, at, boom(501), 0.8)
        elif mark == 'wrong':
            add(buf, at, brass([45, 48, 52], 0.5, 1200), 0.8); add(buf, at + 0.5, brass([44, 47, 51], 1.2, 900), 0.8)
            add(buf, at, crowd(2.2, 510, False) * np.linspace(1, 0.3, int(2.2 * R)), 0.8)
        else: add(buf, at, brass([45, 50, 52, 57], 1.4, 2000), 0.8); add(buf, at, crowd(2.0, 520, False), 0.5)
    def ceremony(buf, at, dur, mark, pay):
        beat = 60 / 92
        if mark == 'right':
            for i in range(int(dur / beat)):
                t = at + i * beat; add(buf, t, tom(100, 55, 600 + i), 0.8)
                if i % 2: add(buf, t, clap(610 + i), 0.8)
                add(buf, t, brass([57, 61, 64] if i % 4 < 2 else [62, 66, 69], beat * 0.9, 3000), 0.4)
            add(buf, at, crowd(dur, 620, True), 0.9); add(buf, pay, crash(621), 0.6)
        elif mark == 'wrong':
            add(buf, at, crowd(dur, 630, False), 0.7)
            for i, ch in enumerate([[45, 48, 52], [44, 48, 51], [43, 46, 50]]): add(buf, at + i * 1.1, brass(ch, 1.2, 900), 0.6)
        else:
            for i in range(3): add(buf, at + i * 1.2, tom(130, 80, 640 + i), 0.6); add(buf, at + i * 1.2, brass([45, 50, 52], 1.0, 1600), 0.4)
    def intro(buf, at, dur):
        beat = 60 / 92; i = 0; t = at
        while t < at + dur - 0.3:
            u = (t - at) / dur; add(buf, t, tom(95, 55, 700 + i), 0.3 + 0.6 * u)
            if i % 4 == 2: add(buf, t, clap(710 + i), 0.3 + 0.6 * u)
            t += beat / (1 if u < 0.6 else 2); i += 1
        add(buf, at, crowd(dur, 720, True), 0.5); add(buf, at + dur - 0.02, brass([45, 52, 57, 60, 64], 1.8, 2600), 0.9); add(buf, at + dur - 0.02, boom(721), 0.9)
    def outro(buf, at, dur):
        beat = 60 / 92
        for i in range(int((dur - 3) / beat)):
            t = at + i * beat
            if i % 4 in (0, 1): add(buf, t, tom(95, 55, 800 + i), 0.7)
            if i % 4 == 2: add(buf, t, clap(810 + i), 0.7)
        end = at + dur - 3.2; add(buf, end, brass([45, 52, 57, 61, 64, 69], 3.0, 3000), 0.9); add(buf, end, crowd(3.0, 820, True), 0.9); add(buf, end, boom(821), 0.9)
    return dict(bpm=92, key=K, prog=prog, bar=bar, build=build, hit=hit, ceremony=ceremony, intro=intro, outro=outro)

def d3():  # "Cinematic": C minor, 76 bpm, a pumping synth, a string ostinato in the bets, orchestral hits and timpani
    K = 0  # C
    prog = [(K, True), (K + 8, False), (K + 3, False), (K + 10, False)]  # Cm  Ab  Eb  Bb
    def bar(buf, t, ch, beat, sec, lv):
        r, mi = ch; notes = chordnotes(r, mi, 48)
        for e in range(8):  # eighths that swell back after each beat: the pump
            x = pad([m + 12 for m in notes], beat / 2, 1800, 12) * np.linspace(0.25, 1, int(beat / 2 * R)) ** 2
            add(buf, t + e * beat / 2, x, 0.6 * lv)
        add(buf, t, sub(36 + r, beat * 3.8), 0.5 * lv)
        if sec.startswith('bet'): add(buf, t, kick(80, 38), 0.5 * lv); add(buf, t + beat * 2, kick(80, 38), 0.5 * lv)
    def build(buf, a, b, beat, n):  # a string ostinato in sixteenths that climbs as the call nears
        t = a; k = 0; notes = [60, 63, 67, 70, 72, 75]
        while t < b:
            u = (t - a) / max(0.1, b - a); m = notes[k % 3 + int(u * 3)]
            add(buf, t, pluck(m, 0.16, 1800 + 2500 * u, 12), 0.12 + 0.25 * u); t += beat / 4; k += 1
    def hit(buf, at, mark):
        if mark == 'right':
            add(buf, at, brass([36, 48, 55, 60, 64, 67, 72], 1.8, 4000), 1.0); add(buf, at, boom(900), 1.0); add(buf, at, crash(901), 0.8)
        elif mark == 'wrong':
            for i, m in enumerate([43, 41, 39]): add(buf, at + i * 0.38, tom(90, 50, 910 + i), 0.9)
            add(buf, at, brass([36, 39, 43], 1.6, 900), 0.8)
        else: add(buf, at, brass([36, 43, 48, 50, 55], 1.8, 2600), 0.85); add(buf, at, boom(920), 0.6)
    def ceremony(buf, at, dur, mark, pay):
        beat = 60 / 76
        if mark == 'right':
            for i, ch in enumerate([[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55, 60]]):
                add(buf, at + i * beat, brass(ch, beat * 0.95, 3600), 0.6); add(buf, at + i * beat, tom(120, 70, 930 + i), 0.6)
            add(buf, pay, crash(935), 0.7); add(buf, pay, boom(936), 0.5)
        elif mark == 'wrong':
            add(buf, at, pad([36, 39, 43, 48], dur, 700), 1.0)
            for i in range(3): add(buf, at + i * 1.3, tom(80, 45, 940 + i), 0.7)
        else: add(buf, at, pad([36, 43, 48, 50, 55], dur, 1400), 0.9)
    def intro(buf, at, dur):
        add(buf, at, pad([36, 48, 51, 55], dur, 600, 8) * np.linspace(0.3, 1, int(dur * R)), 1.0)
        for i in range(int(dur / (60 / 76))): add(buf, at + i * 60 / 76, tom(70, 42, 950 + i), 0.3 + 0.1 * i)
        add(buf, at + dur - 3.0, riser(3.0, 120, 900, 951), 0.8); add(buf, at + dur - 0.02, brass([36, 48, 55, 60, 63, 67], 2.0, 3600), 1.0); add(buf, at + dur - 0.02, boom(952), 1.0)
    def outro(buf, at, dur):
        add(buf, at, pad([48, 51, 55, 58], dur - 3.2, 1400), 0.9)
        end = at + dur - 3.2; add(buf, end, brass([36, 48, 55, 60, 64, 67, 72], 3.0, 4000), 1.0); add(buf, end, boom(960), 1.0); add(buf, end, crash(961), 0.8)
    return dict(bpm=76, key=K, prog=prog, bar=bar, build=build, hit=hit, ceremony=ceremony, intro=intro, outro=outro)

if __name__ == '__main__':
    name = sys.argv[1]; style = {'d1': d1, 'd2': d2, 'd3': d3}[name]()
    groove, build, hits, cer, io = score(style)
    t = T(N); duck = duck_env()
    # the bed's shape: full in the intro and outro, filling every gap, very subtle under speech;
    # the build and the hits ride over the duck a little, so the call still lands under Tin Bird's first word
    music = space(groove * 0.8 + build * 0.9 + cer * 1.0 + io * 1.0, 1.6, 0.22) * duck + space(hits, 2.2, 0.3) * np.maximum(duck, db(-9))
    music = lp(music, 12000)
    sf.write(f'{S}/score/{name}.music.wav', (music / np.abs(music).max() * 0.9).astype(np.float32), R, subtype='FLOAT')
    print(name, 'ok')
