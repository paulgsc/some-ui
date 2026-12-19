// Would a listener keep listening? A model, not a measurement: no audience data backs
// these weights. Pure: the moments, the per-tick conditions and the weights in, a curve and a verdict out.
"use strict"
// Share of the listeners still there lost to one moment at full confidence, before its length and the recent trouble.
// `why` says what each rests on: a published finding gives a direction, never these sizes; every size is a guess.
const RETENTION_WEIGHTS = {
  kinds: {
    dryOut: {
      w: 0.01,
      per: 2.4,
      why: "Guess. Long silences in a monologue read as the speaker losing the thread.",
    },
    hesitate: { w: 0.003, per: 1.4, why: "Guess." },
    trailOff: {
      w: 0.004,
      why: "Guess: the end of the phrase is lost, so the point may be too.",
    },
    murmur: {
      w: 0.006,
      per: 1.5,
      why: "Guess: words below hearing are words missed.",
    },
    whisper: { w: 0.005, per: 1, why: "Guess." },
    mash: { w: 0.006, per: 2, why: "Guess." },
    misheard: {
      w: 0,
      why: "A transcriber's slip costs a listener nothing: they hear the voice, not the transcript. Where the slip overlaps a mash or murmur, that moment already carries the cost.",
    },
    misheardEnunciation: {
      w: 0.006,
      per: 2,
      why: "A word said so it was heard as another is the speaker's, not the transcriber's: it costs listeners as words mashed together do (the owner's call). Size is mash's guess.",
    },
    restart: {
      w: 0.003,
      why: "Direction from Fox Tree (1995, Journal of Memory and Language): false starts slowed listeners' word recognition, repetitions didn't. Size is a guess.",
    },
    filler: {
      w: 0.001,
      why: "Direction from Fox Tree (2001, Memory & Cognition): listeners use um and uh as cues, so they cost little. Size is a guess.",
    },
    crack: { w: 0.002, why: "Guess." },
    creak: { w: 0.002, why: "Guess." },
    breathy: { w: 0.001, why: "Guess." },
    monotone: {
      w: 0.006,
      per: 4,
      why: "Direction from Rosenberg & Hirschberg (2009, Speech Communication): wider pitch range was heard as more charismatic. Size is a guess.",
    },
    sink: { w: 0.002, why: "Guess." },
    rush: { w: 0.003, why: "Guess." },
    drag: {
      w: 0.005,
      per: 3,
      why: "Direction from Guo, Kim & Rubin (2014, Learning at Scale): in edX lecture videos, faster speakers held students longer. Size is a guess.",
    },
    stretch: { w: 0.001, why: "Guess." },
    breath: { w: 0, why: "Guess: a breath is how speech sounds." },
    surge: {
      w: -0.003,
      why: "Guess: a raise after a lull wakes listeners up, winning a few back.",
    },
  },
  fatiguePerMin: 0.008, // lost each minute anyway, more after `longAfterMin` (Guo et al. 2014 saw engagement fall past 6 minutes; sizes are guesses)
  longAfterMin: 6,
  longFactor: 1.5,
  densityWindow: 30, // s: trouble in this window makes each new moment cost more
  densityFree: 5, // moments in the window that cost no extra
  densityGain: 0.12, // each moment beyond that adds this share to the next one's cost
  regainPerS: 0.002, // of those who left, the share won back each second of clear speech with no moment in the last 5 s
  comeback: 0.02, // of those who left, the share won back by a comeback
}

/** The weight a moment is costed by: a mishear the speaker caused (enunciation) has its own. */
const weightOf = (e) =>
  e.kind === "misheard" && e.cause && e.cause.kind === "enunciation"
    ? "misheardEnunciation"
    : e.kind

function retention(evs, ticks, tick, pops, W = RETENTION_WEIGHTS) {
  const N = ticks.length,
    dur = N * tick,
    S = Math.max(1, Math.ceil(dur))
  const curve = new Float32Array(S + 1)
  curve[0] = 1
  const costBy = {},
    recent = [],
    es = evs.slice().sort((a, b) => a.t0 - b.t0),
    ps = pops.filter((p) => p[1].startsWith("Comeback")).map((p) => p[0])
  let L = 1,
    k = 0,
    lastTrouble = -1e9,
    pk = 0
  for (let s = 0; s < S; s++) {
    const before = L
    // fatigue
    const perMin =
      W.fatiguePerMin * (s / 60 > W.longAfterMin ? W.longFactor : 1)
    L *= 1 - perMin / 60
    // moments starting in this second
    while (k < es.length && es[k].t0 < s + 1) {
      const e = es[k++],
        kw = W.kinds[weightOf(e)]
      if (!kw) continue
      while (recent.length && recent[0] < e.t0 - W.densityWindow) recent.shift()
      const dens =
        1 + W.densityGain * Math.max(0, recent.length - W.densityFree)
      const len = kw.per
        ? Math.min(3, Math.max(0.5, (e.t1 - e.t0) / kw.per))
        : 1
      const cost = kw.w * e.conf * len * (kw.w > 0 ? dens : 1)
      const lost = L * cost
      L -= lost
      costBy[e.kind] = (costBy[e.kind] || 0) + lost
      if (kw.w > 0) {
        recent.push(e.t0)
        lastTrouble = Math.max(lastTrouble, e.t1)
      }
    }
    // clear speech with no trouble lately wins a few back
    const i = Math.min(N - 1, Math.round((s + 0.5) / tick)),
      c = ticks[i].c
    if ((c === "clear" || c === "strong") && s - lastTrouble > 5)
      L += W.regainPerS * (1 - L)
    while (pk < ps.length && ps[pk] < s + 1) {
      L += W.comeback * (1 - L)
      pk++
    }
    curve[s + 1] = L = Math.max(0, Math.min(1, L))
    void before
  }
  // the verdict
  const top = Object.entries(costBy)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([kind, lost]) => ({ kind, lost }))
  let worst = { at: 0, lost: -1 }
  for (let m = 0; m * 60 < S; m++) {
    const a = curve[m * 60],
      b = curve[Math.min(S, m * 60 + 60)]
    if (a - b > worst.lost) worst = { at: m * 60, lost: a - b }
  }
  let best = { at: 0, len: 0 }
  for (let a = 0; a < S;) {
    let b = a
    while (b < S && curve[b + 1] >= curve[b] - 0.0015) b++
    if (b - a > best.len) best = { at: a, len: b - a }
    a = b + 1
  }
  return { curve, end: L, top, worst, best }
}
if (typeof module !== "undefined")
  module.exports = { RETENTION_WEIGHTS, retention }
