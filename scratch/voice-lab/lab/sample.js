// The sample ramble: a voice the page synthesizes, scripted to show every kind of moment.
// Not a person: a pulse train through three moving resonances, with breath noise.
"use strict"
const SAMPLE_SCRIPT = [
  // [seconds, what it shows, params]
  [5, "talk", { db: 0, f0: [132, 122], rate: 4.2 }],
  [3, "trailOff", { db: [0, -26], f0: [128, 104], rate: 4, fadeFrom: 0.45 }],
  [3.8, "dryOut", { gap: true }],
  [2.6, "murmur", { db: -19, f0: [118, 112], rate: 3.6, depth: 0.55 }],
  [2.2, "surge", { db: 3, f0: [196, 180], rate: 4.4 }],
  [0.25, "gap", { gap: true }],
  [0.45, "breath", { breath: true }],
  [0.3, "gap", { gap: true }],
  [
    3,
    "crack",
    { db: -1, f0: [150, 138], rate: 4, crack: [0.7, 1.5, 2.3], crackLen: 0.16 },
  ],
  [0.35, "gap", { gap: true }],
  [0.6, "filler", { db: -7, f0: [116, 114], rate: 0, hold: true }],
  [0.35, "gap", { gap: true }],
  [3.4, "rush", { db: -1, f0: [140, 128], rate: 7.2 }],
  [1.6, "hesitate", { gap: true }],
  [
    3.2,
    "mash",
    { db: -3, f0: [130, 124], rate: 5.2, depth: 0.42, crisp: 0.05 },
  ],
  [0.6, "gap", { gap: true }],
  [2.2, "whisper", { db: -24, rate: 3.8, noise: 1 }],
  [0.6, "gap", { gap: true }],
  [2.4, "creak", { db: [-2, -12], f0: [126, 112], rate: 4, creakFrom: 0.62 }],
  [0.7, "gap", { gap: true }],
  [4.2, "drag", { db: -2, f0: [124, 118], rate: 1.5, depth: 0.95 }],
  [0.5, "gap", { gap: true }],
  [1.1, "talk", { db: 0, f0: [134, 128], rate: 4.4 }],
  [0.75, "stretch", { db: -1, f0: [150, 148], rate: 0, hold: true }],
  [1.1, "talk", { db: 0, f0: [128, 124], rate: 4.4 }],
  [0.6, "gap", { gap: true }],
  [0.3, "restart", { db: 0, f0: [140, 140], rate: 5, cut: true }],
  [0.45, "gap", { gap: true }],
  [2.6, "talk", { db: 0, f0: [138, 126], rate: 4.3 }],
  [0.5, "gap", { gap: true }],
  [5.2, "monotone", { db: -2, f0: [124, 124], rate: 4, flat: true }],
  [0.5, "gap", { gap: true }],
  [3.4, "sink", { db: -1, f0: [190, 96], rate: 4, flat: true }],
  [0.5, "gap", { gap: true }],
  [
    2.4,
    "breathy",
    { db: -6, f0: [122, 118], rate: 3.4, noise: 0.25, depth: 0.6 },
  ],
  [0.6, "gap", { gap: true }],
  [5, "agent", { db: -2, f0: [215, 205], rate: 4.6, agent: true }],
  [0.6, "gap", { gap: true }],
  [4.5, "talk", { db: 1, f0: [136, 124], rate: 4.2 }],
]

function synthSample() {
  const sr = 16000
  let total = 0
  for (const s of SAMPLE_SCRIPT) total += s[0]
  const out = new Float32Array(Math.ceil(total * sr)),
    agent = [],
    marks = []
  let seed = 11
  const rnd = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  // three resonators (Hz), one per vowel; a syllable moves between them
  const VOW = [
    [730, 1090, 2440],
    [270, 2290, 3010],
    [300, 870, 2240],
    [530, 1840, 2480],
    [570, 840, 2410],
  ]
  const R = VOW[0].map(() => ({ y1: 0, y2: 0 }))
  let n = 0,
    ph = 0,
    t0 = 0,
    hpPrev = 0,
    hpOut = 0
  for (const [dur, what, p] of SAMPLE_SCRIPT) {
    marks.push([t0, what])
    if (p.agent) agent.push([t0, t0 + dur])
    const len = Math.round(dur * sr)
    const dbA = Array.isArray(p.db) ? p.db : [p.db ?? -60, p.db ?? -60],
      f0A = p.f0 || [120, 120]
    for (let i = 0; i < len; i++, n++) {
      const u = i / len,
        t = n / sr,
        lt = i / sr
      if (p.gap) {
        out[n] = (rnd() * 2 - 1) * 0.0004
        continue
      }
      if (p.breath) {
        const env = Math.sin(Math.PI * u) ** 2
        const w = rnd() * 2 - 1
        hpOut = 0.7 * (hpOut + w - hpPrev)
        hpPrev = w
        out[n] = 0.012 * env * hpOut + (rnd() * 2 - 1) * 0.0004
        continue
      }
      let db =
        dbA[0] +
        (dbA[1] - dbA[0]) *
          (p.fadeFrom != null
            ? Math.max(0, (u - p.fadeFrom) / (1 - p.fadeFrom))
            : u)
      let f0 = f0A[0] * Math.pow(f0A[1] / f0A[0], u)
      if (!p.flat && !p.hold)
        f0 *= Math.pow(
          2,
          (2.6 * Math.sin(2 * Math.PI * 0.7 * t + 1.3) +
            1.4 * Math.sin(2 * Math.PI * 1.9 * t)) /
            12
        )
      f0 *= 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t)
      if (
        p.crack &&
        p.crack.some((c) => lt >= c && lt < c + (p.crackLen || 0.12))
      )
        f0 *= 1.5
      const creaking = p.creakFrom != null && u >= p.creakFrom
      if (creaking) {
        f0 = 58 + 10 * rnd()
      }
      // syllables: an envelope at the given rate, with a consonant burst at each onset
      const rate = p.rate || 0,
        depth = p.depth ?? 0.9,
        crisp = p.crisp ?? 0.9
      const sph = rate ? (lt * rate) % 1 : 0.5,
        syl = rate
          ? Math.max(0, Math.sin(Math.PI * Math.min(1, sph / 0.82)))
          : 1
      const env = 1 - depth + depth * syl
      const burst = rate && sph < 0.07 ? 1 - sph / 0.07 : 0
      // vowel target changes per syllable; held for fillers and stretched words
      const k = p.hold ? 4 : Math.floor(lt * Math.max(rate, 1)) % VOW.length,
        kp = (k + VOW.length - 1) % VOW.length,
        gl = p.hold ? 1 : Math.min(1, sph / 0.4)
      const v = VOW[k].map((f, j) => VOW[kp][j] + (f - VOW[kp][j]) * gl)
      ph += f0 / sr
      let pulse = 0
      if (ph >= 1) {
        ph -= 1
        pulse = 1
      }
      if (creaking && pulse && rnd() < 0.35) pulse = 0.4
      const noise = rnd() * 2 - 1,
        nz = p.noise || 0
      const src = (1 - nz) * pulse * 6 + nz * noise * 0.9 + 0.06 * noise
      let y = 0
      for (let j = 0; j < 3; j++) {
        const fc = v[j],
          bw = 80 + 40 * j,
          rr = Math.exp((-Math.PI * bw) / sr),
          c1 = 2 * rr * Math.cos((2 * Math.PI * fc) / sr),
          c2 = -rr * rr
        const o = (1 - rr) * src + c1 * R[j].y1 + c2 * R[j].y2
        R[j].y2 = R[j].y1
        R[j].y1 = o
        y += o * (j ? 0.6 / j : 1)
      }
      const hiss = noise * burst * crisp * 0.35
      const gain = 0.22 * Math.pow(10, db / 20)
      let s = gain * (y * env + hiss)
      if (p.cut && u > 0.92) s *= Math.max(0, (1 - u) / 0.08)
      out[n] = s + (rnd() * 2 - 1) * 0.0004
    }
    t0 += dur
  }
  return { sr, data: out, agent, marks }
}
if (typeof module !== "undefined")
  module.exports = { synthSample, SAMPLE_SCRIPT }

// The sample's words file (voice-words/1): what a transcriber might have heard over the scripted voice,
// and what was meant, so the sample shows misheard moments too. Scripted, not transcribed.
function sampleWords(marks) {
  const at = (k) => (marks.find((m) => m[1] === k) || [0])[0]
  const words = [],
    fixes = []
  const say = (t0, list) => {
    const i = words.length
    list.forEach(([w, p], k) =>
      words.push([
        w,
        +(t0 + k * 0.32).toFixed(2),
        +(t0 + k * 0.32 + 0.28).toFixed(2),
        p,
      ])
    )
    return i
  }
  say(0.4, [
    ["so", 0.95],
    ["this", 0.94],
    ["is", 0.97],
    ["the", 0.96],
    ["clock", 0.93],
  ])
  const m = say(at("murmur") + 0.5, [
    ["and", 0.7],
    ["then", 0.5],
    ["fax", 0.18],
    ["from", 0.4],
  ])
  fixes.push({ at: [m + 2, m + 3], said: "facts", sure: 0.8 })
  const s = say(at("mash") + 0.4, [
    ["the", 0.4],
    ["whether", 0.3],
    ["is", 0.2],
    ["find", 0.25],
    ["out", 0.6],
  ])
  fixes.push({ at: [s, s + 4], said: "the weather is fine", sure: 0.85 })
  say(at("whisper") + 0.4, [
    ["sun", 0.15],
    ["shine", 0.12],
    ["it", 0.2],
  ])
  let total = 0
  for (const x of SAMPLE_SCRIPT) total += x[0]
  return {
    schema: "voice-words/1",
    take: { file: "sample", seconds: total },
    heard_by: "scripted for the sample",
    corrected_by: "scripted for the sample",
    words,
    fixes,
  }
}
if (typeof module !== "undefined") module.exports.sampleWords = sampleWords
