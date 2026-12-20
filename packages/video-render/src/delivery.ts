/**
 * The delivery signal (prototype, two-phones-one-home snips): how hard the
 * owner's delivery is to follow, measured from the words as they were said,
 * and the share of a simulated audience that would still be listening. It
 * feeds the reaction burn-in (`@some-ui/burn-ins`, kind `reaction`), whichever
 * design draws it: one signal type, so a design is never a fork.
 *
 * Pure: the same words give the same signal, byte for byte. The formula is
 * `DELIVERY_POLICY` and `deliverySignal` below, written out in the snips'
 * notes:
 *
 *   For each step t, over the window W ms before it, of the owner's words:
 *     pause    = the time past `pauseFloorMs` in each gap between two words
 *                longer than `pauseOverMs`, summed, over W; a word ends no
 *                later than its start + `wordBaseMs` + `wordPerLetterMs` a
 *                letter, since a hearing stretches it over the silence after
 *     fillers  = the window's filler words (`FILLERS`)
 *     restarts = the window's restarts: a word repeated within two words,
 *                or, after a break (",", "..."), a repeat of one of the
 *                last five words' first words
 *     slow     = how far the speaking rate falls under `wordsPerSecond`, 0..1
 *   drag(t)   = min(1, a·pause + b·fillers + c·restarts + d·slow)
 *   target(t) = 1 - drag(t); a window with no owner word has drag 0
 *   r(t)      = r(t-1) + (target - r(t-1)) · step / τ, τ = `leaveMs` when
 *               falling and `returnMs` when rising: listeners leave faster
 *               than they come back
 *
 * The weights are policy (C771): calibrated on cut C v2, where the listener
 * panel said they lost the thread.
 */

export const DELIVERY_POLICY = {
  stepMs: 250,
  windowMs: 6000,
  pauseOverMs: 700,
  pauseFloorMs: 300,
  wordBaseMs: 120,
  wordPerLetterMs: 70,
  wordsPerSecond: 2.4,
  weights: { pause: 1.6, fillers: 0.1, restarts: 0.16, slow: 0.55 },
  leaveMs: 2200,
  returnMs: 4500,
} as const

export type DeliveryPolicy = typeof DELIVERY_POLICY

/** A word said, in ms on the video's timeline, and whether the owner said it. */
export type DeliveryWord = {
  readonly text: string
  readonly startMs: number
  readonly endMs: number
  readonly owner: boolean
  /**
   * When it was said in the recording, if the video's timing differs (the
   * template trims long pauses): pauses and rate are measured on these.
   */
  readonly said?: { readonly startMs: number; readonly endMs: number }
  /**
   * Which run of the recording it is in: words of one run were said one
   * after another. A gap or a span is measured only inside a run, never
   * across the cut's joints.
   */
  readonly run?: number
}

/** A measured call-out the signal can name: what, how many, and where. */
export type DeliveryMeasure = {
  readonly atMs: number
  readonly pauseMs: number
  readonly fillers: number
  readonly restarts: number
  readonly wordsPerSecond: number
}

export type DeliverySignal = {
  readonly stepMs: number
  /** The share still listening at each step, 0..1. */
  readonly retention: ReadonlyArray<number>
  /** What was measured at each step, for call-outs. */
  readonly measures: ReadonlyArray<DeliveryMeasure>
}

const FILLER_WORDS = new Set(["um", "uh", "er", "erm", "hmm", "basically"])
const FILLER_PAIRS = new Set(["you know", "kind of", "sort of", "i mean"])

const bare = (w: string): string => w.toLowerCase().replace(/[^a-z']/gu, "")
const breaks = (w: string): boolean => /[,…]$|\.\.\.$|-$/u.test(w.trim())

/** The owner's fillers, restarts, pause excess, and their spoken span, in `ws`. */
function windowOf(
  ws: ReadonlyArray<DeliveryWord>,
  p: DeliveryPolicy
): Omit<DeliveryMeasure, "atMs"> & { readonly spanMs: number } {
  // A hearing stretches a word over the silence after it, so a word ends
  // no later than its start plus `wordBaseMs` and `wordPerLetterMs` a letter.
  const at = (w: DeliveryWord): { startMs: number; endMs: number } => {
    const t = w.said ?? w
    const most =
      t.startMs + p.wordBaseMs + p.wordPerLetterMs * bare(w.text).length
    return { startMs: t.startMs, endMs: Math.min(t.endMs, most) }
  }
  let pauseMs = 0
  let fillers = 0
  let restarts = 0
  for (const [i, w] of ws.entries()) {
    const b = bare(w.text)
    const prev = ws[i - 1]
    if (prev !== undefined) {
      const gap = at(w).startMs - at(prev).endMs
      if (prev.run === w.run && gap > p.pauseOverMs)
        pauseMs += gap - p.pauseFloorMs
    }
    if (FILLER_WORDS.has(b)) fillers++
    if (b === "like" && w.text.endsWith(",")) fillers++
    if (prev !== undefined && FILLER_PAIRS.has(`${bare(prev.text)} ${b}`))
      fillers++
    const back = ws.slice(Math.max(0, i - 2), i).map((x) => bare(x.text))
    if (b.length > 0 && back.includes(b)) restarts++
    else if (prev !== undefined && breaks(prev.text)) {
      const firsts = ws
        .slice(Math.max(0, i - 6), i - 1)
        .map((x) => bare(x.text))
      if (b.length > 0 && firsts.includes(b)) restarts++
    }
  }
  // Each run's span, summed: the time the owner took to say these words.
  let spanMs = 0
  let from: DeliveryWord | undefined = ws.at(0)
  for (let i = 1; i <= ws.length; i++) {
    const w = ws.at(i)
    const prev = ws.at(i - 1)
    if (prev === undefined) continue
    if (w === undefined || w.run !== prev.run) {
      if (from !== undefined) spanMs += at(prev).endMs - at(from).startMs
      from = w
    }
  }
  const wordsPerSecond = spanMs > 0 ? ws.length / (spanMs / 1000) : 0
  return { pauseMs, fillers, restarts, wordsPerSecond, spanMs }
}

/** The signal over `[0, ms)` of a video whose words are `words`. */
export function deliverySignal(
  words: ReadonlyArray<DeliveryWord>,
  ms: number,
  p: DeliveryPolicy = DELIVERY_POLICY
): DeliverySignal {
  const owner = [...words]
    .filter((w) => w.owner)
    .sort((a, b) => a.startMs - b.startMs)
  const steps = Math.max(2, Math.ceil(ms / p.stepMs))
  const retention: Array<number> = []
  const measures: Array<DeliveryMeasure> = []
  let r = 1
  for (let k = 0; k < steps; k++) {
    const at = k * p.stepMs
    const ws = owner.filter(
      (w) => w.endMs <= at && w.startMs >= at - p.windowMs
    )
    const m = windowOf(ws, p)
    // A window the owner hardly spoke in is not theirs to be judged on.
    const drag =
      ws.length < 3
        ? 0
        : Math.min(
            1,
            p.weights.pause * (m.pauseMs / p.windowMs) +
              p.weights.fillers * m.fillers +
              p.weights.restarts * m.restarts +
              p.weights.slow *
                Math.min(
                  1,
                  Math.max(
                    0,
                    (p.wordsPerSecond - m.wordsPerSecond) / p.wordsPerSecond
                  )
                )
          )
    const target = 1 - drag
    const tau = target < r ? p.leaveMs : p.returnMs
    r = r + (target - r) * Math.min(1, p.stepMs / tau)
    retention.push(Math.round(r * 1000) / 1000)
    measures.push({
      atMs: at,
      pauseMs: Math.round(m.pauseMs),
      fillers: m.fillers,
      restarts: m.restarts,
      wordsPerSecond: Math.round(m.wordsPerSecond * 10) / 10,
    })
  }
  return { stepMs: p.stepMs, retention, measures }
}

/** A measured call-out, in plain words: what the window before `m` held. */
export function measuredCallout(
  m: DeliveryMeasure,
  p: DeliveryPolicy = DELIVERY_POLICY
): string {
  const parts = [
    m.pauseMs >= 1000 ? `${(m.pauseMs / 1000).toFixed(1)} s of pauses` : null,
    m.restarts > 0
      ? `${m.restarts} restart${m.restarts === 1 ? "" : "s"}`
      : null,
    m.fillers > 0 ? `${m.fillers} filler${m.fillers === 1 ? "" : "s"}` : null,
    m.wordsPerSecond < p.wordsPerSecond
      ? `${m.wordsPerSecond.toFixed(1)} words a second`
      : null,
  ].filter((x): x is string => x !== null)
  return parts.length === 0
    ? `Steady delivery over the last ${p.windowMs / 1000} s`
    : `${parts.join(", ")}, in the last ${p.windowMs / 1000} s`
}
