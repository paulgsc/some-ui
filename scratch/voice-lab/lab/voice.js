// Voice moments: a closed set of event kinds read from one recording.
// Pure: the same samples always give the same ticks and events.
// Runs in a Web Worker on the page and under Node for tuning.
"use strict"
const TICK = 0.02,
  SR = 16000,
  HOP = 320,
  WIN = 512,
  NFFT = 1024

const KINDS = {
  // family: level
  trailOff: { say: "Trailing off", fam: "level" },
  murmur: { say: "Murmur", fam: "level" },
  whisper: { say: "Whisper", fam: "level" },
  surge: { say: "Sudden raise", fam: "level" },
  // family: voice quality
  crack: { say: "Voice cracks", fam: "quality" },
  creak: { say: "Creak", fam: "quality" },
  breathy: { say: "Airy voice", fam: "quality" },
  // family: timing
  breath: { say: "Breath", fam: "timing" },
  hesitate: { say: "Awkward pause", fam: "timing" },
  dryOut: { say: "Voice dries out", fam: "timing" },
  rush: { say: "Rushing", fam: "timing" },
  drag: { say: "Dragging", fam: "timing" },
  stretch: { say: "Stretched word", fam: "timing" },
  // family: words
  mash: { say: "Words mashed together", fam: "words" },
  filler: { say: "Um / uh", fam: "words" },
  restart: { say: "False start", fam: "words" },
  // family: melody
  monotone: { say: "Flat stretch", fam: "melody" },
  sink: { say: "Pitch sinks", fam: "melody" },
}

function pct(arr, p) {
  const a = Float64Array.from(arr).sort()
  return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0
}
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const st = (a, b) => 12 * Math.log2(a / b)

// Deterministic resample: 4th-order low-pass (two biquads) at 7.2 kHz, then linear interpolation.
function resample(input, inSr) {
  if (inSr === SR) return Float32Array.from(input)
  const fc = Math.min(7200, inSr * 0.45),
    w = (2 * Math.PI * fc) / inSr,
    cw = Math.cos(w),
    sw = Math.sin(w)
  let y = Float64Array.from(input)
  for (const q of [0.5412, 1.3066]) {
    const al = sw / (2 * q),
      a0 = 1 + al,
      b0 = (1 - cw) / 2 / a0,
      b1 = (1 - cw) / a0,
      b2 = b0,
      a1 = (-2 * cw) / a0,
      a2 = (1 - al) / a0
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0
    for (let i = 0; i < y.length; i++) {
      const x0 = y[i],
        o = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = x0
      y2 = y1
      y1 = o
      y[i] = o
    }
  }
  const ratio = inSr / SR,
    n = Math.floor((y.length - 1) / ratio),
    out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const p = i * ratio,
      k = Math.floor(p),
      u = p - k
    out[i] = y[k] * (1 - u) + y[k + 1] * u
  }
  return out
}

function makeFFT(n) {
  const rev = new Uint32Array(n),
    bits = Math.log2(n)
  for (let i = 0; i < n; i++) {
    let r = 0
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b)
    rev[i] = r
  }
  const cos = new Float64Array(n / 2),
    sin = new Float64Array(n / 2)
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n)
    sin[i] = Math.sin((2 * Math.PI * i) / n)
  }
  return (re, im, inv) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i]
      if (j > i) {
        let t = re[i]
        re[i] = re[j]
        re[j] = t
        t = im[i]
        im[i] = im[j]
        im[j] = t
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1,
        step = n / size
      for (let s = 0; s < n; s += size)
        for (let k = 0; k < half; k++) {
          const c = cos[k * step],
            si = inv ? sin[k * step] : -sin[k * step]
          const a = s + k,
            b = a + half,
            tr = re[b] * c - im[b] * si,
            ti = re[b] * si + im[b] * c
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
    }
  }
}

function analyseVoice(input, inSr, progress = () => {}) {
  const x = resample(input, inSr)
  const N = Math.max(0, Math.floor((x.length - WIN) / HOP) + 1)
  const e = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    let s = 0
    const a = i * HOP
    for (let k = a; k < a + WIN; k++) s += x[k] * x[k]
    e[i] = 10 * Math.log10(s / WIN + 1e-12) + 90
  }
  const floor0 = pct(e, 0.08)
  progress(0.08)

  // Spectrum and pitch, only where there is something above the room.
  const fft = makeFFT(NFFT),
    re = new Float64Array(NFFT),
    im = new Float64Array(NFFT)
  const hann = new Float64Array(WIN)
  for (let k = 0; k < WIN; k++)
    hann[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 0.5)) / WIN)
  // Autocorrelation of the window, to undo its taper (Boersma 1993).
  const wr = new Float64Array(NFFT / 2)
  {
    let r0 = 0
    for (let k = 0; k < WIN; k++) r0 += hann[k] * hann[k]
    for (let l = 0; l < NFFT / 2; l++) {
      let s = 0
      for (let k = 0; k + l < WIN; k++) s += hann[k] * hann[k + l]
      wr[l] = s / r0
    }
  }
  const BIN = SR / NFFT,
    b = (f) => Math.round(f / BIN)
  const LMIN = Math.floor(SR / 450),
    LMAX = Math.ceil(SR / 65)
  const f0 = new Float32Array(N),
    r = new Float32Array(N),
    flat = new Float32Array(N),
    hf = new Float32Array(N),
    sp = new Float32Array(N),
    flux = new Float32Array(N)
  const prevLog = new Float64Array(b(4000) + 1)
  let havePrev = false
  const ac = new Float64Array(NFFT)
  const cand = new Array(N)
  for (let i = 0; i < N; i++) {
    if (i % 2000 === 0) progress(0.08 + (0.8 * i) / N)
    sp[i] = e[i] - 20
    if (e[i] < floor0 + 5) {
      havePrev = false
      continue
    }
    const a = i * HOP
    let m = 0
    for (let k = 0; k < WIN; k++) m += x[a + k]
    m /= WIN
    for (let k = 0; k < NFFT; k++) {
      re[k] = k < WIN ? (x[a + k] - m) * hann[k] : 0
      im[k] = 0
    }
    fft(re, im, false)
    let tot = 0,
      hi = 0,
      speech = 0,
      lsum = 0,
      asum = 0,
      cnt = 0,
      fl = 0,
      fn = 0,
      fd1 = 0,
      fd2 = 0
    for (let k = 1; k <= NFFT / 2; k++) {
      const P = re[k] * re[k] + im[k] * im[k]
      ac[k] = P
      ac[NFFT - k] = P
      tot += P
      if (k >= b(3000)) hi += P
      if (k >= b(300) && k <= b(3000)) speech += P
      if (k >= b(300) && k <= b(6000)) {
        lsum += Math.log(P + 1e-20)
        asum += P
        cnt++
      }
      if (k >= b(300) && k <= b(4000)) {
        const L = Math.log10(P + 1e-12)
        if (havePrev) {
          fl += L * prevLog[k]
          fd1 += L * L
          fd2 += prevLog[k] * prevLog[k]
        }
        prevLog[k] = L
        fn++
      }
    }
    ac[0] = 0 // the DC was removed
    flat[i] = Math.exp(lsum / cnt) / (asum / cnt + 1e-20)
    hf[i] = hi / (tot + 1e-20)
    sp[i] = 10 * Math.log10(speech / WIN + 1e-12) + 90 - 27
    flux[i] = havePrev ? 1 - fl / Math.sqrt(fd1 * fd2 + 1e-20) : 1
    havePrev = true
    // Autocorrelation = inverse FFT of the power spectrum.
    for (let k = 0; k < NFFT; k++) {
      re[k] = ac[k]
      im[k] = 0
    }
    fft(re, im, true)
    const r0 = re[0]
    if (r0 <= 0) continue
    // up to four candidate periods per frame; a path through them is chosen below
    const cs = []
    for (let l = LMIN; l <= LMAX; l++) {
      const v = re[l] / r0 / wr[l]
      if (
        v > 0.3 &&
        v > re[l - 1] / r0 / wr[l - 1] &&
        v >= re[l + 1] / r0 / wr[l + 1]
      ) {
        const y0 = re[l - 1] / wr[l - 1],
          y1 = re[l] / wr[l],
          y2 = re[l + 1] / wr[l + 1],
          den = y0 - 2 * y1 + y2
        const off = den !== 0 ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0
        cs.push([SR / (l + off), Math.min(1, v), v])
      }
    }
    cs.sort((p, q) => q[1] - p[1])
    cand[i] = cs.slice(0, 4)
    r[i] = cs.length ? cs[0][1] : 0
  }
  // Pitch path (after Boersma 1993): each frame picks a candidate or "unvoiced", trading
  // strength against octave jumps and voicing flips.
  {
    const VT = 0.5,
      OCT = 0.02,
      JUMP = 0.35,
      VU = 0.14,
      gmax = e.reduce((m, v) => (v > m ? v : m), -1e9)
    let prevC = [[0, 0]],
      prevCost = [0]
    const back = new Array(N)
    for (let i = 0; i < N; i++) {
      const quiet = clamp((gmax - e[i]) / 30, 0, 2)
      const opts = [[0, VT + quiet * 0.25]]
      for (const [f, v] of cand[i] || [])
        opts.push([f, v + OCT * Math.log2(f / 65)])
      const cost = [],
        bk = []
      for (const [f, s] of opts) {
        let best = Infinity,
          bj = 0
        for (let j = 0; j < prevC.length; j++) {
          const pf = prevC[j][0]
          const tc =
            f === 0 && pf === 0
              ? 0
              : f === 0 || pf === 0
                ? VU
                : JUMP * Math.abs(Math.log2(f / pf))
          const c = prevCost[j] + tc
          if (c < best) {
            best = c
            bj = j
          }
        }
        cost.push(best - s)
        bk.push(bj)
      }
      back[i] = { opts, bk }
      prevC = opts
      prevCost = cost
    }
    let j = prevCost.indexOf(Math.min(...prevCost))
    for (let i = N - 1; i >= 0; i--) {
      const { opts, bk } = back[i]
      f0[i] = opts[j][0]
      if (f0[i]) r[i] = Math.max(r[i], 0)
      j = bk[j]
    }
  }
  progress(0.9)
  return describe({ e, f0, r, flat, hf, sp, flux, N })
}

// ---- from frames to moments ----
function describe(fr) {
  const { e, f0, r, flat, hf, sp, flux, N } = fr
  const V = []
  for (let i = 0; i < N; i++) if (f0[i] > 0 && r[i] > 0.55) V.push(i)
  const ref = pct(
    V.map((i) => e[i]),
    0.75
  )
  const floor = Math.min(pct(e, 0.08), ref - 25)
  const med =
    pct(
      V.map((i) => f0[i]),
      0.5
    ) || 140
  const act = new Uint8Array(N)
  for (let i = 0; i < N; i++) act[i] = e[i] > floor + 9 ? 1 : 0
  // smoothed level over 0.3 s, power domain
  const L = smooth(e, 15, true)
  const S = smooth(sp, 3, true)
  // phrases: active runs, gaps under 0.25 s are syllable dips
  const runs = []
  {
    let s = -1,
      last = -1
    for (let i = 0; i < N; i++)
      if (act[i]) {
        if (s < 0) s = i
        else if (i - last > 12) {
          runs.push([s, last])
          s = i
        }
        last = i
      }
    if (s >= 0) runs.push([s, last])
  }
  // a run that is short and faint (a lip noise, a breath, a half-sound in a long pause) is not a phrase
  const faint = []
  for (let k = runs.length - 1; k >= 0; k--) {
    const [a, bb] = runs[k]
    let mx = -1e9,
      v = 0
    for (let i = a; i <= bb; i++) {
      mx = Math.max(mx, L[i])
      if (f0[i] > 0) v++
    }
    const d = (bb - a + 1) * TICK,
      vf = v / (bb - a + 1)
    let humps = 0
    for (let i = a + 2; i < bb - 1; i++)
      if (
        sp[i] > sp[i - 1] &&
        sp[i] >= sp[i + 1] &&
        sp[i] > Math.max(sp[i - 2], sp[i + 2]) + 1.5
      )
        humps++
    if (
      d < 0.2 ||
      (mx < ref - 20 && vf < 0.3 && d < 1) ||
      (vf < 0.1 && d < 0.9 && humps <= 1)
    ) {
      faint.push(runs[k])
      runs.splice(k, 1)
    }
  }
  const tt = (i) => +(i * TICK).toFixed(2)
  const events = []
  const add = (kind, a, b, conf, extra = {}) =>
    events.push({
      kind,
      t0: tt(a),
      t1: tt(b + 1),
      conf: +clamp(conf).toFixed(2),
      ...extra,
    })
  const voicedFrac = (a, b) => {
    let v = 0,
      n = 0
    for (let i = a; i <= b; i++)
      if (act[i]) {
        n++
        if (f0[i] > 0) v++
      }
    return n ? v / n : 0
  }
  const meanOver = (arr, a, b, mask) => {
    let s = 0,
      n = 0
    for (let i = Math.max(0, a); i <= Math.min(N - 1, b); i++)
      if (!mask || mask[i]) {
        s += arr[i]
        n++
      }
    return n ? s / n : NaN
  }

  // syllable nuclei: peaks of the speech-band envelope, voiced, 3 dB above their valleys
  const syl = []
  for (let i = 2; i < N - 2; i++) {
    if (!(
      S[i] >= S[i - 1] &&
      S[i] > S[i + 1] &&
      S[i] > floor + 6 - 27 + 12 &&
      f0[i] > 0
    ))
      continue
    let lo1 = S[i],
      lo2 = S[i]
    for (let k = i - 1; k >= Math.max(0, i - 12); k--) lo1 = Math.min(lo1, S[k])
    for (let k = i + 1; k <= Math.min(N - 1, i + 12); k++)
      lo2 = Math.min(lo2, S[k])
    const prom = S[i] - Math.max(lo1, lo2)
    if (prom < 2.5) continue
    if (syl.length && i - syl[syl.length - 1].i < 5) {
      if (S[i] > S[syl[syl.length - 1].i]) syl[syl.length - 1] = { i, prom }
      continue
    }
    syl.push({ i, prom })
  }
  const sylAt = new Uint8Array(N)
  for (const s of syl) sylAt[s.i] = 1

  // ---------- level: trail-off ----------
  // the last syllables of a phrase step down well below the phrase's own syllables
  const trailEnd = new Set()
  for (const [a, bb] of runs) {
    const ps = syl.filter((q) => q.i >= a && q.i <= bb)
    let drop = 0,
      from = bb
    if (ps.length >= 4) {
      const body = ps.slice(0, -2).map((q) => S[q.i]),
        tail = ps.slice(-2).map((q) => S[q.i])
      drop = pct(body, 0.5) - (tail[0] + tail[1]) / 2
      from = ps[ps.length - 2].i
      if (tail[1] > tail[0] + 2) drop = 0 // it came back up: not a taper
    }
    const end = meanOver(L, bb - 30, bb, act),
      body = meanOver(L, a, bb - 30, act)
    if ((bb - a) * TICK >= 1.2 && end < ref - 14 && body - end >= 7) {
      drop = Math.max(drop, body - end)
      from = Math.min(from, bb - 30)
    }
    if (drop >= 7) {
      const fA = pct(rangeVals(f0, a, from), 0.5),
        fE = lastPitch([a, bb], f0),
        fall = fA && fE ? st(fE, fA) : 0
      add(
        "trailOff",
        from,
        bb,
        0.4 + 0.4 * clamp((drop - 7) / 10) + 0.2 * clamp(-fall / 5),
        { drop: +drop.toFixed(1) }
      )
      trailEnd.add(bb)
    }
  }

  // ---------- timing: pauses ----------
  const gaps = []
  for (let k = 0; k + 1 < runs.length; k++)
    gaps.push([runs[k][1] + 1, runs[k + 1][0] - 1, k])
  for (const [a, bb, k] of gaps) {
    const len = (bb - a + 1) * TICK
    const prev = runs[k]
    // a breath: a soft noisy hump inside the pause, unvoiced, 0.15–0.9 s
    let h0 = -1,
      best = null
    for (let i = a; i <= bb + 1; i++) {
      const on = i <= bb && e[i] > floor + 4.5 && f0[i] === 0 && flat[i] > 0.08
      if (on && h0 < 0) h0 = i
      if (!on && h0 >= 0) {
        const d = (i - h0) * TICK
        if (d >= 0.15 && d <= 0.9 && (!best || d > best[2]))
          best = [h0, i - 1, d]
        h0 = -1
      }
    }
    if (best)
      add(
        "breath",
        best[0],
        best[1],
        0.5 + 0.5 * clamp((meanOver(e, best[0], best[1]) - floor - 4) / 8),
        { len: +best[2].toFixed(2) }
      )
    const faded = trailEnd.has(prev[1])
    const tries = faint.filter(([p, q]) => p >= a && q <= bb).length
    if (len >= 2.2 || (faded && len >= 1.4)) {
      // the voice dried out: a long silence, surer when the phrase before it faded into it
      add(
        "dryOut",
        a,
        bb,
        0.5 + 0.3 * clamp((len - 1.4) / 2.5) + (faded ? 0.2 : 0),
        { len: +len.toFixed(2), faded, tries }
      )
    } else if (len >= 1.0) {
      // an awkward pause: mid-thought (the phrase before did not end with a falling, settled pitch)
      const endF = lastPitch(prev, f0),
        phraseF = pct(rangeVals(f0, prev[0], prev[1]), 0.5)
      const settled = endF && phraseF && st(endF, phraseF) < -2.5
      add(
        "hesitate",
        a,
        bb,
        (settled ? 0.45 : 0.7) + 0.3 * clamp((len - 1) / 1.2),
        { len: +len.toFixed(2) }
      )
    }
  }

  // ---------- level: murmur, whisper, surge ----------
  spans(
    N,
    (i) => act[i] && L[i] < ref - 14 && L[i] > floor + 9,
    0.8,
    0.3,
    (a, bb) => {
      if (voicedFrac(a, bb) >= 0.25)
        add(
          "murmur",
          a,
          bb,
          0.5 + 0.5 * clamp((ref - 15 - meanOver(L, a, bb, act)) / 10)
        )
    }
  )
  spans(
    N,
    (i) =>
      act[i] &&
      (f0[i] === 0 || r[i] < 0.5) &&
      flat[i] > 0.05 &&
      e[i] < ref - 12,
    0.5,
    0.12,
    (a, bb) => {
      let pk = 0
      for (let i = a + 1; i < bb; i++)
        if (sp[i] > sp[i - 1] && sp[i] >= sp[i + 1] && sp[i] > floor - 27 + 9)
          pk++
      const vf = voicedFrac(a, bb)
      if (pk >= 3 && vf < 0.2)
        add(
          "whisper",
          a,
          bb,
          0.5 + 0.3 * clamp(pk / 8) + 0.2 * clamp((0.2 - vf) / 0.2)
        )
    }
  )
  // a sudden raise: after seconds of quiet speech, half a second near or above your full level,
  // or the pitch jumping well above where it was
  for (let i = 60; i < N; i++) {
    if (!act[i] || !(L[i] >= ref - 6)) continue
    let na = 0
    for (let k = i - 150; k < i - 5; k++) if (k >= 0 && act[k]) na++
    if (na * TICK < 0.6) continue
    const now = meanOver(L, i, i + 25, act),
      before = meanOver(L, i - 150, i - 5, act)
    const fn = pct(rangeVals(f0, i, i + 25), 0.5),
      fb = pct(rangeVals(f0, i - 150, i - 5), 0.5)
    const pj = fn && fb ? st(fn, fb) : 0,
      jump = now - before
    if ((jump >= 9 && now >= ref - 3) || (pj >= 7 && jump >= 3)) {
      add(
        "surge",
        i,
        i + 25,
        0.4 + 0.3 * clamp((jump - 6) / 8) + 0.3 * clamp(pj / 6),
        { jump: +jump.toFixed(1), pitch: +pj.toFixed(1) }
      )
      i += 150
    }
  }

  // ---------- voice quality ----------
  // a crack: inside a voiced stretch, the pitch leaps up or down by 5+ semitones and comes back
  for (let i = 3; i < N - 3; i++) {
    if (!(
      f0[i] > 0 &&
      f0[i - 1] > 0 &&
      f0[i - 2] > 0 &&
      r[i] > 0.7 &&
      r[i - 1] > 0.7
    ))
      continue
    const j = st(f0[i], f0[i - 1])
    if (Math.abs(j) >= 5 && Math.abs(j) <= 14 && e[i] > ref - 18) {
      // ignore octave errors that never come back: require a return within 0.2 s or a steady new register
      let back = false
      for (let k = i + 1; k <= Math.min(N - 1, i + 10); k++)
        if (f0[k] > 0 && Math.abs(st(f0[k], f0[i - 1])) < 3.5) {
          back = true
          break
        }
      if (!back) continue
      add("crack", i - 1, i + 1, 0.55 + 0.35 * clamp((Math.abs(j) - 5) / 6), {
        jump: +j.toFixed(1),
      })
      i += 15
    }
  }
  // creak: at a phrase's end, low and rough: pitch far below yours, or the periodicity breaking up
  for (const [a, bb] of runs) {
    let n = 0,
      c = 0
    for (let i = Math.max(a, bb - 30); i <= bb; i++) {
      if (!act[i]) continue
      n++
      const low = f0[i] > 0 && f0[i] < med * 0.62,
        rough = r[i] > 0.25 && r[i] < 0.5 && hf[i] < 0.08 && e[i] < ref - 10
      if (low || rough) c++
    }
    if (n >= 8 && c >= 7)
      add("creak", Math.max(a, bb - 30), bb, 0.4 + 0.5 * clamp(c / n))
  }
  // an airy voice: voiced, but the least periodic and most noisy of this take's voiced sound
  {
    const VV = []
    for (let i = 0; i < N; i++) if (f0[i] > 0 && act[i]) VV.push(i)
    const rLow = pct(
        VV.map((i) => r[i]),
        0.25
      ),
      hfMid = pct(
        VV.map((i) => hf[i]),
        0.5
      )
    spans(
      N,
      (i) =>
        act[i] &&
        f0[i] > 0 &&
        e[i] > ref - 18 &&
        r[i] <= rLow &&
        hf[i] >= hfMid,
      0.5,
      0.12,
      (a, bb) => {
        add("breathy", a, bb, 0.45 + 0.4 * clamp(((bb - a) * TICK - 0.5) / 1))
      }
    )
  }

  // ---------- timing: pace ----------
  const rates = []
  const WINR = 150 // 3 s
  for (let i = 0; i + WINR <= N; i += 25) {
    let s = 0,
      a = 0
    for (let k = i; k < i + WINR; k++) {
      s += sylAt[k]
      a += act[k]
    }
    if (a * TICK >= 1.8)
      rates.push({
        i,
        rate: s / (a * TICK),
        act: a * TICK,
        vf: voicedFrac(i, i + WINR - 1),
      })
  }
  const medRate =
    pct(
      rates.map((q) => q.rate),
      0.5
    ) || 4
  let lastRush = -1e9,
    lastDrag = -1e9
  for (const q of rates) {
    if (q.rate >= medRate * 1.4 && q.i - lastRush > WINR) {
      add(
        "rush",
        q.i,
        q.i + WINR - 1,
        0.45 + 0.5 * clamp((q.rate / medRate - 1.4) / 0.5),
        { rate: +q.rate.toFixed(1) }
      )
      lastRush = q.i
    }
    if (
      q.rate <= medRate * 0.55 &&
      q.act >= 2.2 &&
      q.vf >= 0.5 &&
      q.i - lastDrag > WINR
    ) {
      add(
        "drag",
        q.i,
        q.i + WINR - 1,
        0.45 + 0.5 * clamp((0.55 - q.rate / medRate) / 0.3),
        { rate: +q.rate.toFixed(1) }
      )
      lastDrag = q.i
    }
  }
  // a stretched word, or an um: one steady voiced vowel held 0.4 s or more
  spans(
    N,
    (i) => f0[i] > 0 && r[i] > 0.6 && flux[i] < 0.02,
    0.38,
    0.04,
    (a, bb) => {
      const fs = rangeVals(f0, a, bb),
        spread = st(pct(fs, 0.9), pct(fs, 0.1))
      if (spread > 2.2) return
      let ns = 0
      for (let i = a; i <= bb; i++) ns += sylAt[i]
      if (ns > 1) return // one held sound, not a run of steady syllables
      const run = runs.find(([p, q]) => a >= p && bb <= q) || [a, bb]
      const isolated = (a - run[0]) * TICK < 0.12 || (run[1] - bb) * TICK < 0.12
      const fm = pct(fs, 0.5)
      if (isolated && fm < med * 1.1 && e[a] < ref + 1)
        add(
          "filler",
          a,
          bb,
          0.45 +
            0.3 * clamp(((bb - a) * TICK - 0.38) / 0.4) +
            0.2 * clamp((2.2 - spread) / 2)
        )
      else
        add(
          "stretch",
          a,
          bb,
          0.45 + 0.4 * clamp(((bb - a) * TICK - 0.38) / 0.4)
        )
    }
  )
  // a false start: a scrap of speech under half a second, cut off, then the phrase starts again
  for (let k = 0; k + 1 < runs.length; k++) {
    const [a, bb] = runs[k],
      d = (bb - a + 1) * TICK,
      gap = (runs[k + 1][0] - bb - 1) * TICK,
      next = (runs[k + 1][1] - runs[k + 1][0] + 1) * TICK
    if (
      d >= 0.12 &&
      d <= 0.55 &&
      gap >= 0.25 &&
      gap <= 0.9 &&
      next >= 1 &&
      (k === 0 || (a - runs[k - 1][1] - 1) * TICK >= 0.25)
    ) {
      const endE = meanOver(e, bb - 3, bb),
        pkE = Math.max(...e.subarray(a, bb + 1))
      const cut = pkE - endE < 10 // it stopped abruptly rather than fading
      add(
        "restart",
        a,
        runs[k + 1][0],
        (cut ? 0.5 : 0.35) + 0.2 * clamp((0.55 - d) / 0.4)
      )
    }
  }

  // ---------- words: mashed together ----------
  // syllables keep coming at your usual pace or faster, but the dips between them fill in
  // and the consonants go soft: both against this take's own two-second windows
  const mw = []
  for (let i = 0; i + 100 <= N; i += 25) {
    let n = 0,
      a = 0,
      h = 0
    for (let k = i; k < i + 100; k++) {
      if (sylAt[k]) n++
      if (act[k]) {
        a++
        h += hf[k]
      }
    }
    if (a * TICK < 1.6) continue
    const proms = syl
      .filter((q) => q.i >= i && q.i < i + 100)
      .map((q) => q.prom)
    mw.push({
      i,
      rate: n / (a * TICK),
      prom: proms.length ? pct(proms, 0.5) : 0,
      soft: h / a,
      lv: meanOver(L, i, i + 99, act),
    })
  }
  const promRef = pct(
      mw.map((w) => w.prom),
      0.5
    ),
    softRef = pct(
      mw.map((w) => w.soft),
      0.5
    )
  for (const w of mw) {
    const pr = w.prom / promRef,
      so = w.soft / softRef
    if (w.rate >= medRate && pr <= 0.65 && so <= 0.7 && w.lv > ref - 16) {
      const last =
        events.length && events[events.length - 1].kind === "mash"
          ? events[events.length - 1]
          : null
      if (last && last.t1 >= w.i * TICK) {
        last.t1 = tt(w.i + 100)
        continue
      }
      add(
        "mash",
        w.i,
        w.i + 99,
        0.45 + 0.3 * clamp((0.65 - pr) / 0.3) + 0.25 * clamp((0.7 - so) / 0.4)
      )
    }
  }

  // ---------- melody ----------
  for (const [a, bb] of runs) {
    if ((bb - a) * TICK < 1.8) continue
    const pts = []
    for (let i = a; i <= bb; i++)
      if (f0[i] > 0 && r[i] > 0.6)
        pts.push([i * TICK, 12 * Math.log2(f0[i] / med)])
    if (pts.length < 40) continue
    const slope = fitSlope(pts),
      span = pts[pts.length - 1][0] - pts[0][0],
      total = slope * span
    if (total <= -5)
      add("sink", a, bb, 0.45 + 0.45 * clamp((-total - 5) / 5), {
        fall: +total.toFixed(1),
      })
  }
  // a flat stretch: four seconds whose pitch barely moves, against this take's own spread
  {
    const ws = []
    for (let i = 0; i + 200 <= N; i += 50) {
      const fs = []
      for (let k = i; k < i + 200; k++)
        if (f0[k] > 0 && r[k] > 0.6) fs.push(f0[k])
      if (fs.length >= 70) ws.push({ i, iqr: st(pct(fs, 0.75), pct(fs, 0.25)) })
    }
    const lim = Math.min(
      2.2,
      pct(
        ws.map((w) => w.iqr),
        0.05
      )
    )
    for (const w of ws)
      if (w.iqr <= lim) {
        const last =
          events.length && events[events.length - 1].kind === "monotone"
            ? events[events.length - 1]
            : null
        if (last && last.t1 >= w.i * TICK) {
          last.t1 = tt(w.i + 200)
          continue
        }
        add(
          "monotone",
          w.i,
          w.i + 199,
          0.45 + 0.45 * clamp(((lim - w.iqr) / lim) * 2),
          { iqr: +w.iqr.toFixed(2) }
        )
      }
  }

  events.sort((p, q) => p.t0 - q.t0 || p.kind.localeCompare(q.kind))

  // ---------- the condition each tick, for the creature's idle loop ----------
  const uv = new Float32Array(N)
  for (let i = 0; i < N; i++)
    uv[i] = act[i] && f0[i] === 0 && flat[i] > 0.05 ? 1 : 0
  const uvS = smooth(uv, 20, false)
  // a tick inside a pause stays a pause even over a faint half-sound, so a dry-out isn't reset by a lip noise
  const inPhrase = new Uint8Array(N)
  for (const [a, bb] of runs) for (let i = a; i <= bb; i++) inPhrase[i] = 1
  const ticks = new Array(N)
  let pause = 0
  for (let i = 0; i < N; i++) {
    let c
    if (!act[i] || !inPhrase[i]) {
      pause += TICK
      c = "silent"
    } else {
      pause = 0
      const l = L[i]
      c =
        l >= ref - 2
          ? "strong"
          : l >= ref - 9
            ? "clear"
            : l >= ref - 15
              ? "quiet"
              : "murmur"
      if (uvS[i] > 0.75 && L[i] < ref - 10) c = "whisper"
    }
    ticks[i] = {
      lv: clamp((L[i] - (ref - 30)) / 32),
      f0: f0[i] ? +st(f0[i], med).toFixed(1) : null,
      c,
      pause: +pause.toFixed(2),
    }
  }
  return {
    tick: TICK,
    dur: N * TICK,
    ref,
    floor,
    med,
    medRate,
    ticks,
    events,
    syl: syl.map((q) => [+(q.i * TICK).toFixed(2), +q.prom.toFixed(1)]),
  }
}

function smooth(arr, w, power) {
  const N = arr.length,
    out = new Float32Array(N)
  let s = 0
  const q = []
  for (let i = 0; i < N; i++) {
    const v = power ? Math.pow(10, arr[i] / 10) : arr[i]
    s += v
    q.push(v)
    if (q.length > w) s -= q.shift()
    const m = s / q.length
    out[i] = power ? 10 * Math.log10(m + 1e-12) : m
  }
  return out
}
function spans(N, pred, minDur, bridge, fn) {
  let s = -1,
    last = -1
  const close = () => {
    if (s >= 0 && (last - s + 1) * TICK >= minDur) fn(s, last)
  }
  for (let i = 0; i < N; i++) {
    if (pred(i)) {
      if (s < 0) s = i
      else if ((i - last - 1) * TICK > bridge) {
        close()
        s = i
      }
      last = i
    }
  }
  close()
}
function rangeVals(f0, a, b) {
  const o = []
  for (let i = Math.max(0, a); i <= Math.min(f0.length - 1, b); i++)
    if (f0[i] > 0) o.push(f0[i])
  return o
}
function lastPitch([a, b], f0) {
  const o = []
  for (let i = b; i >= a && o.length < 8; i--) if (f0[i] > 0) o.push(f0[i])
  return o.length >= 3 ? pct(o, 0.5) : 0
}
function fitSlope(pts) {
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0
  const n = pts.length
  for (const [x, y] of pts) {
    sx += x
    sy += y
    sxx += x * x
    sxy += x * y
  }
  return (n * sxy - sx * sy) / (n * sxx - sx * sx || 1)
}

if (typeof module !== "undefined")
  module.exports = { analyseVoice, describe, KINDS, resample }
