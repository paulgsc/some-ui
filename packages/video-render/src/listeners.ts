/**
 * The listener model (call C2511): how many simulated listeners would
 * still be here, second by second, from the moments a voice analysis read
 * in the owner's own audio. It is the one model of the conversation-essay
 * family: Ember's "Still listening" and the reaction layer's seats are the
 * same quantity, and every reaction design reads it.
 *
 * It is Ember's model (VOICE-LAB's `retention.js`, on `claude/voice-lab`)
 * with three changes the owner chose on 2026-12-20:
 *
 * - **Absorbing:** a listener who leaves never comes back. No regain over
 *   clear speech, no comebacks, and no moment wins anyone back (a sudden
 *   raise costs nothing). The curve only ever falls.
 * - **One scale, calibrated:** every moment's cost is Ember's guess times
 *   `scale`, set so the listener panel's flagged stretch is where the curve
 *   falls fastest, and a 7–10 minute episode still loses people near its end.
 * - **Pure and typed:** the moment kinds are a closed union, the weights say
 *   what each rests on, and the same moments give the same curve.
 *
 * A model, not a measurement: no audience data backs these sizes.
 */

/** The moments a voice analysis names (Ember's `KINDS`), and a mishear. */
export const MOMENT_KINDS = [
  "trailOff",
  "murmur",
  "whisper",
  "surge",
  "crack",
  "creak",
  "breathy",
  "breath",
  "hesitate",
  "dryOut",
  "rush",
  "drag",
  "stretch",
  "mash",
  "filler",
  "restart",
  "monotone",
  "sink",
  "misheard",
] as const
export type MomentKind = (typeof MOMENT_KINDS)[number]

/** One moment the analysis read: its kind, when, and how sure (0 to 1; outside, it is clamped). */
export type Moment = {
  readonly kind: MomentKind
  readonly t0: number
  readonly t1: number
  readonly conf: number
  /** A mishear the speaker caused (C2444) costs as words mashed together do. */
  readonly enunciation?: boolean
}

type Weight = {
  /** Share of those still here lost to one moment at full confidence. */
  readonly w: number
  /** A moment this long, in seconds, costs `w`; longer costs more, up to 3x. */
  readonly per?: number
  readonly why: string
}

/** Ember's weights, as VOICE-LAB wrote them, each with what it rests on. */
export const LISTENER_WEIGHTS: Readonly<
  Record<MomentKind | "misheardEnunciation", Weight>
> = {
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
    why: "A transcriber's slip costs a listener nothing: they hear the voice, not the transcript.",
  },
  misheardEnunciation: {
    w: 0.006,
    per: 2,
    why: "A word said so it was heard as another is the speaker's (the owner's call, C2444). Size is mash's guess.",
  },
  restart: {
    w: 0.003,
    why: "Direction from Fox Tree (1995): false starts slowed listeners' word recognition. Size is a guess.",
  },
  filler: {
    w: 0.001,
    why: "Direction from Fox Tree (2001): listeners use um and uh as cues, so they cost little. Size is a guess.",
  },
  crack: { w: 0.002, why: "Guess." },
  creak: { w: 0.002, why: "Guess." },
  breathy: { w: 0.001, why: "Guess." },
  monotone: {
    w: 0.006,
    per: 4,
    why: "Direction from Rosenberg & Hirschberg (2009): wider pitch range was heard as more charismatic. Size is a guess.",
  },
  sink: { w: 0.002, why: "Guess." },
  rush: { w: 0.003, why: "Guess." },
  drag: {
    w: 0.005,
    per: 3,
    why: "Direction from Guo, Kim & Rubin (2014): faster speakers held students longer. Size is a guess.",
  },
  stretch: { w: 0.001, why: "Guess." },
  breath: { w: 0, why: "Guess: a breath is how speech sounds." },
  surge: {
    w: 0,
    why: "Absorbing (C2511): a raise after a lull wins no one back.",
  },
}

/**
 * The model's policy (C771: moved in the open). `scale` is the calibration
 * (C2511): Ember's sizes were set for a 12-minute essay heard whole; the
 * panel lost the thread far faster than they fall.
 */
export const LISTENER_POLICY = {
  scale: 3,
  fatiguePerMin: 0.008,
  longAfterMin: 6,
  longFactor: 1.5,
  densityWindow: 30,
  densityFree: 5,
  densityGain: 0.12,
} as const

export type ListenerPolicy = {
  readonly [K in keyof typeof LISTENER_POLICY]: number
}

/** What each moment cost, for a call-out: the moment and the share it lost. */
export type MomentCost = { readonly moment: Moment; readonly lost: number }

export type ListenerCurve = {
  /** The share still listening at the start of each second, from 1; it never rises. */
  readonly perSecond: ReadonlyArray<number>
  readonly costs: ReadonlyArray<MomentCost>
}

const weightOf = (m: Moment): Weight =>
  m.kind === "misheard" && m.enunciation === true
    ? LISTENER_WEIGHTS.misheardEnunciation
    : LISTENER_WEIGHTS[m.kind]

/**
 * The curve over `seconds` of an essay whose owner's moments are `moments`:
 * one value per second boundary, so `ceil(seconds) + 1` of them (one for 0 s). A
 * moment whose time isn't a finite number is skipped.
 */
export function listenerCurve(
  moments: ReadonlyArray<Moment>,
  seconds: number,
  p: ListenerPolicy = LISTENER_POLICY
): ListenerCurve {
  const S = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0
  // A moment with no time is no evidence: it can't be placed in a second.
  const ms = moments
    .filter((m) => Number.isFinite(m.t0) && Number.isFinite(m.t1))
    .sort((a, b) => a.t0 - b.t0)
  const perSecond: Array<number> = [1]
  const costs: Array<MomentCost> = []
  const recent: Array<number> = []
  let L = 1
  let k = 0
  for (let s = 0; s < S; s++) {
    const perMin =
      p.fatiguePerMin * (s / 60 > p.longAfterMin ? p.longFactor : 1)
    L *= 1 - perMin / 60
    for (let m = ms[k]; m !== undefined && m.t0 < s + 1; m = ms[++k]) {
      const kw = weightOf(m)
      // A moment the analysis isn't sure of at all is no evidence, nor crowds the next.
      const sure = Number.isNaN(m.conf) ? 0 : Math.min(1, Math.max(0, m.conf))
      if (kw.w <= 0 || sure === 0) continue
      while ((recent[0] ?? Number.POSITIVE_INFINITY) < m.t0 - p.densityWindow)
        recent.shift()
      const dens =
        1 + p.densityGain * Math.max(0, recent.length - p.densityFree)
      const len =
        kw.per === undefined
          ? 1
          : Math.min(3, Math.max(0.5, (m.t1 - m.t0) / kw.per))
      const lost = L * Math.min(1, p.scale * kw.w * sure * len * dens)
      L -= lost
      costs.push({ moment: m, lost })
      recent.push(m.t0)
    }
    L = Math.max(0, Math.min(perSecond.at(-1) ?? 1, L))
    perSecond.push(L)
  }
  return { perSecond, costs }
}
