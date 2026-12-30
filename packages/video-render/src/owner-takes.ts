/**
 * The owner's takes, conditioned (HOST12, #3554; epic #3521): what a long
 * take becomes before it plays as a conversation's turns. The owner: "we
 * need to synthesize the voice so that it's sped up ... and we remove the
 * silent moments. And also we raise the volume."
 *
 * Every decision here is a pure function of the take's samples and
 * `TAKE_POLICY`, so the same take gives the same cut, and the ffmpeg step
 * that plays it (`planCondition`) the same bytes:
 *
 * - **The speaking level** (`speakingDb`): how loud the owner's voice is in
 *   this take, a high percentile of its frames. What counts as voiced is
 *   measured from it, never a fixed floor, since the phone's mic opens on
 *   about a second of hiss.
 * - **The edge screener** (`screenEdges`): the click or thump of the record
 *   button at a take's start and end is found by its shape (a short,
 *   broadband burst near the edge with no voice close after or before it),
 *   and the take is bounded to its voiced frames, a short lead before the
 *   first and a tail after the last. No fixed cut: a word that starts early
 *   is voice, and is kept.
 * - **The hiss** (HISS1, #3607; the owner's chain, C1611): before anything
 *   is measured, the take goes through RNNoise (`arnndn`, the pinned
 *   `RNNOISE_MODEL`); after it is levelled, through noisereduce's stationary
 *   gate, an expander and a trim, ported (`hiss.ts`, C1610). So a take's
 *   pauses and edges sit at −60 dBFS or under and its words are kept.
 * - **The noise floor**: what is left in a take's silences, measured, and a
 *   take above `noiseFloorMostDb` is flagged (`noisy`), never failed
 *   silently. The cut's own denoise pass is ffmpeg's, set from that floor.
 * - **The gaps** (`keptStretches`): every silence longer than `gapMostMs` is
 *   shortened to it from its middle, so each join lands in silence, faded:
 *   280 ms, except where a breath the cut would reach into is kept whole.
 *   Cut on the waveform's own silences, not on the transcript's word
 *   boundaries, which clipped word endings ("choppy… it clips word
 *   endings").
 * - **Spans** (`spanOf`, `spanProblems`): a turn cut from a long take says
 *   what its words say, and each edge falls in the waveform's own silence
 *   between two words, never at the transcript's time, since a
 *   transcriber's words often abut and its times are loose (TAKE1, #3582),
 *   and a quiet word trailing an answer is kept as voice, told from a
 *   breath by its shape (#3660).
 * - **Captions** (`retimed`): the transcript's words placed on the
 *   conditioned audio, through the same cut and tempo.
 */

import type { Parsed, TimedWord } from "./cut-list"
import { expand, spectralGate } from "./hiss"
import {
  loudnessAt,
  PEAK_DB,
  planCondition,
  planLevel,
  planPeaks,
  planMeasure,
  planRnnoise,
  readLoudness,
} from "./plan"
import type { Loudness } from "./plan"
import type { Ports } from "./render"
import { normalized } from "./stream-scan"
import { SAMPLE_RATE, wavOf } from "./synth"
import { samplesOf } from "./wav"

/**
 * The RNNoise model a take is denoised with first (C1611): GregorR's
 * `somnolent-hogwash` (speech, recorded noise), kept in `rnnoise/` beside
 * this file (its README says where from), pinned by its sum. The path
 * ffmpeg loads it from is the caller's (`rnnoiseModel` in `node.ts`).
 */
export const RNNOISE_MODEL = {
  file: "rnnoise/sh.rnnn",
  sha256: "70bb6685eb0c2a1d18e2918dca3fbfbd39317010b1802eb1b6ea73a92f3fdec0",
} as const

/**
 * How the owner's takes are conditioned: policy, moved with the story
 * (C771; C1564).
 */
export const TAKE_POLICY = {
  /** The analysis frame. */
  frameMs: 10,
  /**
   * How much faster a take plays, pitch kept: 1.2, as the owner approved
   * every take on the first real conversation ("use 1.2 for all my
   * voices"), moving the 1.5 first named.
   */
  tempo: 1.2,
  /** The loudness a take is brought to: the essay voice's. */
  loudnessLufs: -16,
  /**
   * The longest silence kept between phrases, what worked in v5, except
   * where a breath is kept whole: a pause is never cut into a breath or
   * nearer the voice than half of this, since a clipped release or inhale
   * is jarring and a slightly longer pause is not (the owner's tiebreaker:
   * natural, never jarring).
   */
  gapMostMs: 280,
  /** The fade at each join. */
  joinFadeMs: 10,
  /** What is kept before the first voiced frame: a turn starts within 0.1 s of its first word. */
  leadMs: 60,
  /** What is kept after the last voiced frame, for a word's decay. */
  tailMs: 120,
  /** The share of the speech-bearing frames the speaking level sits above. */
  speakingPercentile: 0.9,
  /** The share of all frames a take's quiet sits above. */
  quietPercentile: 0.2,
  /** How far over the take's quiet a frame bears speech, for the speaking level alone. */
  speechOverQuietDb: 15,
  /** How far under the speaking level a frame is still voiced. */
  voicedUnderSpeakingDb: 30,
  /**
   * How far under the speaking level a quiet word trailing the voice is
   * still voice (TAKE1): the owner's answers trail off, their most clipped
   * word about 30 dB under their median. Told from a breath by its shape
   * (`quietVoiceBroadbandMost`), and from a hum by keeping near the voice
   * (`quietVoiceNearMs`).
   */
  quietVoiceUnderSpeakingDb: 50,
  /** How far over the take's floor a quiet word sits. */
  quietVoiceOverFloorDb: 6,
  /** How broadband a quiet word's frames are at most: a voice's harmonics, never a breath's or hiss's noise. */
  quietVoiceBroadbandMost: 0.3,
  /** The shortest a quiet word lasts. */
  quietVoiceLeastMs: 50,
  /** How near the voice, or a quiet word kept, a quiet word starts or ends. */
  quietVoiceNearMs: 150,
  /** How near an edge a record button's transient lies. */
  edgeWindowMs: 300,
  /** The longest a transient lasts. */
  clickMostMs: 40,
  /** How much silence separates a transient from the voice. */
  clickGuardMs: 50,
  /** How broadband a transient is: its sample-to-sample energy over its energy (a voice's is far lower). */
  clickBroadband: 0.3,
  /** How far over a take's floor a quiet run is a breath, which a cut never splits. */
  breathOverFloorDb: 12,
  /**
   * The shortest a caption shows: a word wholly inside a cut, or past the
   * take's end, still reads for a moment at its edge.
   */
  captionLeastMs: 80,
  /**
   * How far a transcriber's word times may be off the voice (TAKE1): the
   * owner's m2 started about 320 ms before its word, and up to 450 ms was
   * seen. A span edge is looked for in the waveform's silence this far from
   * the transcript's boundary, and a word this near a span's edge may be
   * said on either side of it.
   */
  transcriptErrorMs: 500,
  /**
   * The shortest pause (unvoiced, a breath in it or not) a span's edge
   * prefers to a nearer silence, a dip or closure inside a word (TAKE1): a
   * transcriber that stretches a word back over the pause before it puts
   * its boundary as near a dip in the word before as the pause.
   */
  pauseLeastMs: 200,
  /** The shortest silence of a pause that edge falls in: longer than a stop's closure beside a fricative. */
  pauseQuietLeastMs: 100,
  /** The loudest a take's silences may be before it is flagged. */
  noiseFloorMostDb: -50,
} as const

export type TakePolicy = { readonly [K in keyof typeof TAKE_POLICY]: number }

/** A stretch of a take, in ms from its start. */
export type Stretch = { readonly fromMs: number; readonly toMs: number }

/** One analysis frame: its level, and how broadband it is. */
export type TakeFrame = {
  readonly db: number
  readonly broadband: number
}

/** The level of a frame with no sound in it. */
export const SILENT_DB = -120

const dbOf = (meanSquare: number): number =>
  meanSquare > 0 ? Math.max(SILENT_DB, 10 * Math.log10(meanSquare)) : SILENT_DB

/** The take cut into frames of `frameMs`, each its level and broadband share. */
export function framesOf(
  samples: Float32Array,
  rate: number,
  frameMs: number = TAKE_POLICY.frameMs
): ReadonlyArray<TakeFrame> {
  const size = Math.max(1, Math.round((rate * frameMs) / 1000))
  const frames: Array<TakeFrame> = []
  for (let at = 0; at < samples.length; at += size) {
    const end = Math.min(samples.length, at + size)
    let energy = 0
    let change = 0
    for (let i = at; i < end; i++) {
      const x = samples[i] ?? 0
      energy += x * x
      const d = x - (samples[i - 1] ?? x)
      change += d * d
    }
    const n = end - at
    frames.push({
      db: dbOf(energy / n),
      broadband: energy > 0 ? change / energy : 0,
    })
  }
  return frames
}

/** The level a `share` of sorted `levels` sit under. */
const percentile = (levels: ReadonlyArray<number>, share: number): number =>
  levels[Math.min(levels.length - 1, Math.floor(share * levels.length))] ??
  SILENT_DB

/**
 * How loud the voice is in a take: the level `speakingPercentile` of its
 * speech-bearing frames sit under, those `speechOverQuietDb` over its quiet.
 * Measured over speech alone, so a short answer in a long, hissing take is
 * measured by its words, not by the hiss around them.
 */
export function speakingDb(
  frames: ReadonlyArray<TakeFrame>,
  policy: TakePolicy = TAKE_POLICY
): number {
  const levels = frames.map((f) => f.db).sort((a, b) => a - b)
  if (levels.length === 0) return SILENT_DB
  const quiet = percentile(levels, policy.quietPercentile)
  const bearing = levels.filter((db) => db >= quiet + policy.speechOverQuietDb)
  return percentile(
    bearing.length > 0 ? bearing : levels,
    policy.speakingPercentile
  )
}

/** What the screener found at a take's edges, and the stretch it keeps. */
export type Screened = {
  /** The take from its lead before the first voiced frame to its tail after the last. */
  readonly kept: Stretch
  /** The record button's transient at each edge, where there was one. */
  readonly clicks: {
    readonly start: Stretch | null
    readonly end: Stretch | null
  }
  readonly speakingDb: number
  /** What is left in the silences of the take bounded to its loud voice. */
  readonly floorDb: number
  /** Whether that floor is above `noiseFloorMostDb`. */
  readonly noisy: boolean
  /** Each frame of the take: voiced or not. */
  readonly voiced: ReadonlyArray<boolean>
  /**
   * Each frame of the take: a breath or not, a quiet run under the voice
   * and `breathOverFloorDb` over the floor, which a cut keeps or drops
   * whole (`keptStretches`).
   */
  readonly breath: ReadonlyArray<boolean>
}

/** Runs of consecutive true values, as frame index ranges [from, to). */
function runsOf(
  flags: ReadonlyArray<boolean>
): Array<{ readonly from: number; readonly to: number }> {
  const runs: Array<{ from: number; to: number }> = []
  flags.forEach((on, i) => {
    if (!on) return
    const last = runs.at(-1)
    if (last?.to === i) last.to = i + 1
    else runs.push({ from: i, to: i + 1 })
  })
  return runs
}

/**
 * The take bounded to its voiced frames, its edge transients found by shape
 * and left out. A transient is a run of loud frames no longer than
 * `clickMostMs`, broadband, inside `edgeWindowMs` of its edge, with at
 * least `clickGuardMs` of quiet between it and the voice; a loud run that
 * fails any of these is voice, and is kept.
 */
export function screenEdges(
  frames: ReadonlyArray<TakeFrame>,
  policy: TakePolicy = TAKE_POLICY
): Screened {
  const f = policy.frameMs
  const speaking = speakingDb(frames, policy)
  const loud = frames.map(
    (fr) => fr.db >= speaking - policy.voicedUnderSpeakingDb
  )
  const runs = runsOf(loud)
  const totalMs = frames.length * f
  const broadband = (r: { from: number; to: number }): number => {
    const own = frames.slice(r.from, r.to)
    return own.reduce((n, fr) => n + fr.broadband, 0) / own.length
  }
  const isClick = (
    r: { from: number; to: number },
    next: { from: number; to: number } | undefined,
    atStart: boolean
  ): boolean =>
    (r.to - r.from) * f <= policy.clickMostMs &&
    broadband(r) >= policy.clickBroadband &&
    (atStart
      ? r.to * f <= policy.edgeWindowMs
      : r.from * f >= totalMs - policy.edgeWindowMs) &&
    (next === undefined ||
      (atStart ? next.from - r.to : r.from - next.to) * f >=
        policy.clickGuardMs)
  const first = runs[0]
  const startClick =
    first !== undefined && isClick(first, runs[1], true) ? first : null
  const last = runs.at(-1)
  const endClick =
    last !== undefined &&
    last !== startClick &&
    isClick(last, runs.at(-2), false)
      ? last
      : null
  const voicedRuns = runs.filter((r) => r !== startClick && r !== endClick)
  const loudVoice = frames.map((_, i) =>
    voicedRuns.some((r) => r.from <= i && i < r.to)
  )
  const stretch = (r: { from: number; to: number } | null): Stretch | null =>
    r === null ? null : { fromMs: r.from * f, toMs: r.to * f }
  const bound = (
    voice: ReadonlyArray<{ readonly from: number; readonly to: number }>
  ): Stretch => {
    const first = voice[0]
    const last = voice.at(-1)
    return first === undefined || last === undefined
      ? { fromMs: 0, toMs: 0 }
      : {
          fromMs: Math.max(
            first.from * f - policy.leadMs,
            startClick === null ? 0 : startClick.to * f
          ),
          toMs: Math.min(
            last.to * f + policy.tailMs,
            endClick === null ? totalMs : endClick.from * f
          ),
        }
  }
  const loudKept = bound(voicedRuns)
  const quiet = frames
    .filter(
      (_, i) =>
        !loud[i] && i * f >= loudKept.fromMs && (i + 1) * f <= loudKept.toMs
    )
    .map((fr) => fr.db)
    .sort((a, b) => a - b)
  const floorDb = quiet[Math.floor(quiet.length / 2)] ?? SILENT_DB
  // Quiet words (TAKE1): runs of frames under the voiced level, over the
  // floor, with a voice's shape, long enough to be said, each near the
  // voice or a quiet word kept.
  const candidates = runsOf(
    frames.map(
      (fr, i) =>
        !loud[i] &&
        fr.db >= speaking - policy.quietVoiceUnderSpeakingDb &&
        fr.db >= floorDb + policy.quietVoiceOverFloorDb &&
        fr.broadband <= policy.quietVoiceBroadbandMost
    )
  ).filter((r) => (r.to - r.from) * f >= policy.quietVoiceLeastMs)
  const near = Math.round(policy.quietVoiceNearMs / f)
  const voiced = [...loudVoice]
  const touches = (r: {
    readonly from: number
    readonly to: number
  }): boolean =>
    voiced.slice(Math.max(0, r.from - near - 1), r.to + near + 1).some(Boolean)
  for (let grew = true; grew;) {
    grew = false
    for (const r of candidates)
      if (voiced[r.from] !== true && touches(r)) {
        voiced.fill(true, r.from, r.to)
        grew = true
      }
  }
  return {
    kept: bound(runsOf(voiced)),
    clicks: { start: stretch(startClick), end: stretch(endClick) },
    speakingDb: speaking,
    floorDb,
    noisy: floorDb > policy.noiseFloorMostDb,
    voiced,
    breath: frames.map(
      (fr, i) =>
        !loud[i] && !voiced[i] && fr.db >= floorDb + policy.breathOverFloorDb
    ),
  }
}

/**
 * The stretches of `within` a conditioned take keeps: every silence longer
 * than `gapMostMs` shortened to it from its middle, so each join is in
 * silence, except where a breath the cut would reach into is kept whole,
 * which can leave that pause longer. In order, none empty.
 */
export function keptStretches(
  screened: Screened,
  within: Stretch = screened.kept,
  policy: TakePolicy = TAKE_POLICY
): ReadonlyArray<Stretch> {
  const f = policy.frameMs
  const half = policy.gapMostMs / 2
  const cuts: Array<Stretch> = []
  for (const run of runsOf(screened.voiced.map((v) => !v))) {
    const from = Math.max(run.from * f, within.fromMs)
    const to = Math.min(run.to * f, within.toMs)
    // A silence at the stretch's own edge is the lead or the tail.
    if (from <= within.fromMs || to >= within.toMs) continue
    if (to - from <= policy.gapMostMs) continue
    let cut: Stretch = { fromMs: from + half, toMs: to - half }
    // A breath the cut would reach into is kept whole, the cut drawn back
    // off it: a cut edge never moves nearer the voice than half the cap,
    // which keeps a word's release and the inhale before the next. A
    // breath wholly inside the cut goes with it.
    for (const b of runsOf(screened.breath)) {
      const bFrom = b.from * f
      const bTo = b.to * f
      if (bTo <= cut.fromMs || bFrom >= cut.toMs) continue
      if (bFrom >= cut.fromMs && bTo <= cut.toMs) continue
      if (bFrom < cut.fromMs) cut = { fromMs: bTo, toMs: cut.toMs }
      if (bTo > cut.toMs) cut = { fromMs: cut.fromMs, toMs: bFrom }
    }
    if (cut.toMs > cut.fromMs) cuts.push(cut)
  }
  const kept: Array<Stretch> = []
  let at = within.fromMs
  for (const cut of cuts) {
    kept.push({ fromMs: at, toMs: cut.fromMs })
    at = cut.toMs
  }
  kept.push({ fromMs: at, toMs: within.toMs })
  return kept.filter((s) => s.toMs > s.fromMs)
}

/**
 * What a listener notices of a line before its words, and a reader of its
 * script can't: how fast it goes, over its voiced part, and its longest
 * silence inside.
 */
export function paceOf(
  frames: ReadonlyArray<TakeFrame>,
  words: number
): { readonly wordsAMinute: number; readonly longestSilenceMs: number } {
  const { kept, voiced } = screenEdges(frames)
  const f = TAKE_POLICY.frameMs
  const silences = runsOf(voiced.map((v) => !v)).filter(
    (run) => run.from * f > kept.fromMs && run.to * f < kept.toMs
  )
  return {
    wordsAMinute: Math.round((words * 60_000) / (kept.toMs - kept.fromMs)),
    longestSilenceMs: Math.max(
      0,
      ...silences.map((run) => (run.to - run.from) * f)
    ),
  }
}

/** Each join between kept stretches: where the cut audio meets. */
export const joinsOf = (kept: ReadonlyArray<Stretch>): ReadonlyArray<Stretch> =>
  kept.slice(1).map((s, i) => ({ fromMs: kept[i]?.toMs ?? 0, toMs: s.fromMs }))

/**
 * Where moment `ms` of the take plays in the conditioned audio: its place
 * in the kept stretches, sped up by `tempo`. A moment that was cut plays
 * at the join that cut it, one before the first stretch at the start, and
 * one after the last at the end: every moment has a place.
 */
export function playedAt(
  ms: number,
  kept: ReadonlyArray<Stretch>,
  tempo: number
): number {
  let before = 0
  for (const s of kept) {
    if (ms < s.fromMs) return before / tempo
    if (ms <= s.toMs) return (before + ms - s.fromMs) / tempo
    before += s.toMs - s.fromMs
  }
  return before / tempo
}

/**
 * The transcript's words on the conditioned audio: each placed through the
 * same cut and tempo, so captions follow the voice. Never one dropped: a
 * word's edge that falls where the cut took silence away (a transcript's
 * padded start before the first voiced frame, a sentence's end padded into
 * a long pause) is drawn in to the nearest kept edge, and a word drawn to
 * nothing (an "um" wholly inside a cut, a word past the take's end) still
 * shows for `captionLeastMs` at that edge. In order, none overlapping the
 * next, none past the audio's end while there is room before it.
 */
export function retimed(
  words: ReadonlyArray<TimedWord>,
  kept: ReadonlyArray<Stretch>,
  tempo: number,
  least: number = TAKE_POLICY.captionLeastMs,
  /** The stretch of the played audio that was kept at last (the hiss's trim, HISS1); all of it when none is named. */
  trim?: Stretch
): ReadonlyArray<TimedWord> {
  const played = Math.round(
    kept.reduce((ms, s) => ms + s.toMs - s.fromMs, 0) / tempo
  )
  const window = trim ?? { fromMs: 0, toMs: played }
  const endOf = window.toMs - window.fromMs
  const on = (ms: number): number =>
    Math.min(
      endOf,
      Math.max(0, Math.round(playedAt(ms, kept, tempo) - window.fromMs))
    )
  const placed = words.map((w) => {
    const startMs = on(w.startMs)
    return {
      text: w.text,
      startMs,
      endMs: Math.max(startMs, on(w.endMs)),
      // The feelings a conversation's notes gave it, which tint its caption.
      ...(w.notes === undefined ? {} : { notes: w.notes }),
    }
  })
  // Forward: each at least `least`, starting no sooner than the last ends.
  let at = 0
  const forward = placed.map((w) => {
    const startMs = Math.max(w.startMs, at)
    const endMs = Math.max(w.endMs, startMs + least)
    at = endMs
    return { ...w, startMs, endMs }
  })
  // Back: none past the audio's end, each ending before the next starts.
  let until = endOf
  const back: Array<TimedWord> = []
  for (const w of [...forward].reverse()) {
    const endMs = Math.min(w.endMs, until)
    const startMs = Math.max(0, Math.min(w.startMs, endMs - least))
    until = startMs
    back.push({ ...w, startMs, endMs: Math.max(startMs, endMs) })
  }
  return back.reverse()
}

/**
 * Where a span's edge between words `a` and `b` falls (TAKE1, #3582, #3660):
 * in a run of the waveform's own silence (frames neither voiced nor a
 * breath), at its middle, so no word is cut and a breath goes whole to one
 * side: the silence nearest the transcript's boundary, except that where
 * the two words share one boundary inside the voice, the first silence
 * after it goes first when it is a pause. A run counts whole where it
 * reaches into the stretch within `transcriptErrorMs` of the boundary and
 * between the words' middles, since a word stretched over a pause has its
 * middle in it, and the transcript's times are loose. Null
 * when the words run together there, with no silence to cut in.
 */
function silenceBetween(
  screened: Screened,
  a: TimedWord,
  b: TimedWord,
  policy: TakePolicy
): number | null {
  const f = policy.frameMs
  const boundary = (a.endMs + b.startMs) / 2
  const fromMs = Math.max(
    boundary - policy.transcriptErrorMs,
    (a.startMs + a.endMs) / 2
  )
  const toMs = Math.min(
    boundary + policy.transcriptErrorMs,
    (b.startMs + b.endMs) / 2
  )
  type Run = { readonly from: number; readonly to: number }
  const runs = runsOf(
    screened.voiced.map((v, i) => !v && screened.breath[i] !== true)
  ).filter((r) => r.to * f > fromMs && r.from * f < toMs)
  const unvoiced = runsOf(screened.voiced.map((v) => !v))
  // A transcriber that gives two words one boundary, inside the voice, may
  // have stretched the second back over the pause before it: the first
  // silence after that boundary, when it is a pause, goes before a nearer
  // dip in the first word.
  const absorbed =
    Math.abs(b.startMs - a.endMs) <= f &&
    screened.voiced[Math.floor(boundary / f)] === true
  const isPause = (r: Run): boolean => {
    const u = unvoiced.find((x) => x.from <= r.from && r.from < x.to)
    return (
      u !== undefined &&
      (u.to - u.from) * f >= policy.pauseLeastMs &&
      (r.to - r.from) * f >= policy.pauseQuietLeastMs
    )
  }
  const after = runs.find((r) => r.from * f >= boundary)
  // The nearest: a word's own closure (the hold of a stop) can outlast the
  // gap after it, and the transcript, loose as it is, is nearer the gap.
  const away = (r: Run): number =>
    Math.max(0, r.from * f - boundary, boundary - r.to * f)
  const nearest = (among: ReadonlyArray<Run>): Run | undefined =>
    among.reduce<Run | undefined>((kept, run) => {
      if (kept === undefined) return run
      const nearer = away(kept) - away(run)
      if (nearer !== 0) return nearer > 0 ? run : kept
      return run.to - run.from > kept.to - kept.from ? run : kept
    }, undefined)
  const best =
    absorbed && after !== undefined && isPause(after) ? after : nearest(runs)
  return best === undefined ? null : Math.round(((best.from + best.to) / 2) * f)
}

/**
 * The span of a long take that words `first` to `last` (indices into its
 * transcript) are said in (TAKE1, #3582): each edge between a turn's outer
 * word and its neighbour in the waveform's own silence there
 * (`silenceBetween`), never at the transcript's time; at the take's own
 * edges, the take's bound (`screened.kept`). Refused, with the words named,
 * where they run together with no silence to cut in, where the span found
 * holds no voice, and for indices outside the words. TAKE1's family: each
 * word's transcript times off its voice by at most `transcriptErrorMs`,
 * with its middle in its own voice, or the second of two words sharing one
 * boundary, inside the voice, stretched back over the pause before it,
 * that pause the first silence after the boundary; words said as quietly as `quietVoiceUnderSpeakingDb` under the
 * take's speaking level, with a voice's shape; and between the two words,
 * a stretched word's pause (`pauseLeastMs`, a breath in it or not, its
 * silence `pauseQuietLeastMs`), or the transcript's boundary nearer the
 * gap than any closure or dip inside them. Its Tolerance: a pause shorter
 * than `pauseLeastMs`, a word stretched any other way (forward over the
 * pause after it, or late past its voice), or a dip inside the first word
 * between a shared boundary and the pause, with a dip nearer the boundary
 * than the gap, where the edge falls as on main; a quiet word with no voice's shape (a
 * whispered or fricative ending), within `quietVoiceOverFloorDb` of the
 * floor (which a take mostly of quiet words raises to them), or farther
 * than `quietVoiceNearMs` from the voice, may be cut; and a hum or rumble
 * that starts or ends that close to the voice, or to a quiet word kept, is
 * kept as voice, whole.
 */
export function spanOf(
  screened: Screened,
  words: ReadonlyArray<TimedWord>,
  first: number,
  last: number,
  policy: TakePolicy = TAKE_POLICY
): Parsed<Stretch> {
  const from = words[first]
  const to = words[last]
  if (from === undefined || to === undefined || first > last)
    return {
      ok: false,
      problems: [
        `words ${String(first)} to ${String(last)}: the transcript has no such words`,
      ],
    }
  const before = words[first - 1]
  const after = words[last + 1]
  const fromMs =
    before === undefined
      ? screened.kept.fromMs
      : silenceBetween(screened, before, from, policy)
  const toMs =
    after === undefined
      ? screened.kept.toMs
      : silenceBetween(screened, to, after, policy)
  const together = (a: TimedWord, b: TimedWord): string =>
    `"${a.text}" and "${b.text}" run together near ${String(Math.round(b.startMs))} ms: no silence to cut the turn in`
  const problems = [
    ...(fromMs === null && before !== undefined
      ? [together(before, from)]
      : []),
    ...(toMs === null && after !== undefined ? [together(to, after)] : []),
  ]
  if (fromMs === null || toMs === null) return { ok: false, problems }
  // Outside TAKE1's family (a transcript off by more than half a word's
  // length) an edge can be found in the wrong silence; a span it leaves
  // empty of voice is named, never kept.
  const f = policy.frameMs
  const voiced = screened.voiced.some(
    (v, i) => v && i * f >= fromMs && (i + 1) * f <= toMs
  )
  return toMs > fromMs && voiced
    ? { ok: true, value: { fromMs, toMs } }
    : {
        ok: false,
        problems: [
          `"${from.text}" to "${to.text}": the span the transcript's times give holds no voice; they are off by more than the words are long`,
        ],
      }
}

/**
 * Whether `meant` is what `span` says, by the transcript's loose times
 * (TAKE1): the words whose middles lie well inside the span are said in it,
 * and each word whose middle lies within `slack` of an edge, on either
 * side, may be said in it or its neighbour's turn. So `meant` must be one
 * run of those words, in order, holding every sure one; where the two
 * edges' slack overlaps, a short turn's run may leave out near words at
 * either end.
 */
function saysWithin(
  meant: ReadonlyArray<string>,
  words: ReadonlyArray<TimedWord>,
  span: Stretch,
  slack: number
): boolean {
  const placed = words.map((w) => ({
    text: normalized(w.text),
    middle: (w.startMs + w.endMs) / 2,
  }))
  const near = (edge: number, middle: number): boolean =>
    Math.abs(middle - edge) <= slack
  const kept = placed.filter((w) => w.text !== "")
  const sure = kept.filter(
    (w) =>
      w.middle >= span.fromMs &&
      w.middle < span.toMs &&
      !near(span.fromMs, w.middle) &&
      !near(span.toMs, w.middle)
  )
  // The words that may be said in the turn, in order: every sure one and
  // the near ones around them, a run of which the turn's text must be.
  const may = kept.filter(
    (w) =>
      sure.includes(w) ||
      near(span.fromMs, w.middle) ||
      near(span.toMs, w.middle)
  )
  const first = may.findIndex((w) => sure.includes(w))
  const last = may.reduce((at, w, k) => (sure.includes(w) ? k : at), -1)
  const want = meant.join(" ")
  if (want === "") return sure.length === 0
  for (let i = 0; i < may.length; i++)
    for (let j = i; j <= may.length; j++) {
      if (first >= 0 && (i > first || j <= last)) continue
      if (
        may
          .slice(i, j)
          .map((w) => w.text)
          .join(" ") === want
      )
        return true
    }
  return false
}

/** The words whose middles fall inside `span`, as the turn would be read. */
export const spanWords = (
  words: ReadonlyArray<TimedWord>,
  span: Stretch
): ReadonlyArray<TimedWord> =>
  words.filter((w) => {
    const middle = (w.startMs + w.endMs) / 2
    return middle >= span.fromMs && middle < span.toMs
  })

/**
 * Every way a turn cut from a long take disagrees with its words: an edge
 * that falls in the waveform's voice or a breath (TAKE1: never judged by the
 * transcript's loose times), and a turn whose text isn't what the span's
 * words say (the third pain point's sentence moved into the fourth's turn),
 * allowing a word within `transcriptErrorMs` of an edge on either side.
 */
export function spanProblems(
  turn: { readonly id: string; readonly text: string },
  screened: Screened,
  words: ReadonlyArray<TimedWord>,
  span: Stretch,
  policy: TakePolicy = TAKE_POLICY
): ReadonlyArray<string> {
  const problems: Array<string> = []
  for (const edge of [span.fromMs, span.toMs]) {
    const i = Math.floor(edge / policy.frameMs)
    const inside =
      edge > screened.kept.fromMs &&
      edge < screened.kept.toMs &&
      (screened.voiced[i] === true || screened.breath[i] === true)
    if (inside)
      problems.push(
        `${turn.id}: its span's edge at ${String(edge)} ms is in the voice or a breath`
      )
  }
  const said = spanWords(words, span)
    .map((w) => normalized(w.text))
    .filter(Boolean)
  const meant = turn.text.split(/\s+/).map(normalized).filter(Boolean)
  if (!saysWithin(meant, words, span, policy.transcriptErrorMs))
    problems.push(
      `${turn.id}: its span says "${said.join(" ")}", and the turn "${meant.join(" ")}"`
    )
  return problems
}

/**
 * A span of a long take bounded to its own voiced frames: from a lead
 * before its first to a tail after its last, never past the span or into
 * an edge transient. The whole take's own bound when no span is named.
 */
export function boundedTo(
  screened: Screened,
  span: Stretch | undefined,
  policy: TakePolicy = TAKE_POLICY
): Stretch {
  if (span === undefined) return screened.kept
  const f = policy.frameMs
  const inside = screened.voiced.flatMap((v, i) =>
    v && i * f >= span.fromMs && (i + 1) * f <= span.toMs ? [i] : []
  )
  const first = inside[0]
  const last = inside.at(-1)
  if (first === undefined || last === undefined)
    return { fromMs: span.fromMs, toMs: span.fromMs }
  return {
    fromMs: Math.max(
      span.fromMs,
      screened.kept.fromMs,
      first * f - policy.leadMs
    ),
    toMs: Math.min(
      span.toMs,
      screened.kept.toMs,
      (last + 1) * f + policy.tailMs
    ),
  }
}

/** A path as written, its `.` and `..` parts and repeated slashes resolved. */
function plainPath(path: string): string {
  const parts: Array<string> = []
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue
    if (part === ".." && parts.length > 0 && parts.at(-1) !== "..") parts.pop()
    else parts.push(part)
  }
  return (path.startsWith("/") ? "/" : "") + parts.join("/")
}

/**
 * Whether two paths name the same file: each made absolute from `cwd` (the
 * folder relative paths are read from), so an absolute `out` against a
 * relative take is caught.
 */
export const samePath = (a: string, b: string, cwd: string = "/"): boolean => {
  const whole = (p: string): string =>
    plainPath(p.startsWith("/") ? p : `${cwd}/${p}`)
  return whole(a) === whole(b)
}

/** How one turn's take is played (conversation/2's conditioning): its tempo, loudness and longest gap. */
export type TakeConditioning = {
  readonly tempo: number
  readonly loudnessLufs: number
  readonly gapMostMs: number
}

/** The policy's conditioning, for a turn that names none. */
export const DEFAULT_CONDITIONING: TakeConditioning = {
  tempo: TAKE_POLICY.tempo,
  loudnessLufs: TAKE_POLICY.loudnessLufs,
  gapMostMs: TAKE_POLICY.gapMostMs,
}

/** A take conditioned: what the screener found, what was kept, and its words on the new audio. */
export type ConditionedTake = {
  readonly screened: Screened
  readonly kept: ReadonlyArray<Stretch>
  /** The stretch of the cut, sped-up audio the hiss's trim kept (HISS1). */
  readonly trim: Stretch
  readonly words: ReadonlyArray<TimedWord> | null
}

/** `file`'s loudness against `lufs`, or null when ffmpeg can't say. */
async function loudnessOf(
  ports: Pick<Ports, "ffmpeg">,
  file: string,
  lufs: number
): Promise<Loudness | null> {
  const measured = await ports.ffmpeg(planMeasure(file, loudnessAt(lufs)))
  return measured.ok ? readLoudness(measured.stderr) : null
}

/** `file` measured, then brought to `lufs` into `out`: the owner's take as it is conditioned, and the last step of `levelLine`. */
async function brought(
  ports: Pick<Ports, "ffmpeg">,
  file: string,
  out: string,
  lufs: number
): Promise<Parsed<null>> {
  const loudness = await loudnessOf(ports, file, lufs)
  if (loudness === null)
    return { ok: false, problems: ["its loudness wasn't measured"] }
  const levelled = await ports.ffmpeg(
    planLevel(file, loudness, out, loudnessAt(lufs))
  )
  return levelled.ok
    ? { ok: true, value: null }
    : { ok: false, problems: [levelled.stderr] }
}

/** How a said line is levelled: its peaks this far under what the gain leaves, tried this often. */
const LINE_POLICY = { underDb: 0.3, passes: 2 } as const

/**
 * A said line of a conversation brought to the loudness of the owner's
 * conditioned takes, into `out`, its length kept (C2747): an agent's line, or
 * the copy of the owner's voice. A short line's peaks can stop loudnorm short
 * of the loudness (one stayed 2.8 dB under), so they are limited first to what
 * the gain leaves room for. `work` names the files it makes on the way. A
 * line too short to measure (about 0.4 s) or silent keeps its level.
 */
export async function levelLine(
  ports: Pick<Ports, "ffmpeg">,
  file: string,
  work: string,
  out: string
): Promise<Parsed<null>> {
  const lufs = TAKE_POLICY.loudnessLufs
  let from = file
  for (let pass = 1; pass <= LINE_POLICY.passes; pass++) {
    const loudness = await loudnessOf(ports, from, lufs)
    if (loudness === null)
      return { ok: false, problems: ["its loudness wasn't measured"] }
    const has = Number(loudness.input_i)
    const measurable = Number.isFinite(has)
    const room = measurable ? PEAK_DB - (lufs - has) : PEAK_DB
    if (measurable && Number(loudness.input_tp) <= room) break
    const limited = measurable ? `${work}-${String(pass)}.wav` : out
    const ran = await ports.ffmpeg(
      planPeaks(from, room - LINE_POLICY.underDb, limited)
    )
    if (!ran.ok) return { ok: false, problems: [ran.stderr] }
    if (!measurable) return { ok: true, value: null }
    from = limited
  }
  return brought(ports, from, out, lufs)
}

/**
 * One turn's take conditioned into `out`: denoised by RNNoise, screened,
 * bounded to its span, its long silences shortened, sped up and brought to
 * its loudness, then through the spectral gate, the expander and the trim
 * (HISS1). Four ffmpeg calls (RNNoise, cut, measure, level) and the gate in
 * code, whose bytes depend only on the take, the conditioning and the
 * model, on one render image (its ffmpeg and Node pinned). `model` is the
 * path ffmpeg loads `RNNOISE_MODEL` from; `work` holds the step's own files.
 */
export async function conditionTake(
  ports: Pick<Ports, "ffmpeg"> &
    Required<Pick<Ports, "readBytes" | "writeBytes">>,
  take: {
    readonly file: string
    readonly span?: Stretch
    readonly words?: ReadonlyArray<TimedWord>
  },
  conditioning: TakeConditioning,
  work: string,
  out: string,
  /** The folder relative paths are read from (ffmpeg's working folder). */
  cwd: string,
  model: string
): Promise<Parsed<ConditionedTake>> {
  const denoised = `${work}/rnnoise.wav`
  const raw = `${work}/conditioned.wav`
  const levelledFile = `${work}/levelled.wav`
  // The owner's take is the record: nothing this step writes lands on it.
  if (
    [out, denoised, raw, levelledFile].some((file) =>
      samePath(file, take.file, cwd)
    )
  )
    return {
      ok: false,
      problems: [`${take.file}: conditioning would write over the take itself`],
    }
  const failed = (why: string): Parsed<ConditionedTake> => ({
    ok: false,
    problems: [`${take.file}: ${why}`],
  })
  const rnn = await ports.ffmpeg(planRnnoise(take.file, model, denoised))
  if (!rnn.ok) return failed(rnn.stderr)
  const read = samplesOf((await ports.readBytes(denoised)) ?? new Uint8Array())
  if (read === null) return failed("it couldn't be read once denoised")
  const policy = { ...TAKE_POLICY, gapMostMs: conditioning.gapMostMs }
  const screened = screenEdges(framesOf(read.samples, read.rate), policy)
  const within = boundedTo(screened, take.span, policy)
  if (within.toMs <= within.fromMs) return failed("nothing in it is voiced")
  const kept = keptStretches(screened, within, policy)
  const cut = await ports.ffmpeg(
    planCondition(
      denoised,
      {
        kept,
        floorDb: screened.floorDb,
        tempo: conditioning.tempo,
        fadeMs: policy.joinFadeMs,
      },
      raw
    )
  )
  if (!cut.ok) return failed(cut.stderr)
  const levelled = await brought(
    ports,
    raw,
    levelledFile,
    conditioning.loudnessLufs
  )
  if (!levelled.ok) return failed(levelled.problems.join("; "))
  const level = samplesOf(
    (await ports.readBytes(levelledFile)) ?? new Uint8Array()
  )
  if (level?.rate !== SAMPLE_RATE)
    return failed("it couldn't be read once levelled")
  const gated = spectralGate(Float64Array.from(level.samples), level.rate)
  const trimmed = expand(gated, level.rate)
  if (trimmed === null) return failed("nothing in it is voiced once denoised")
  await ports.writeBytes(
    out,
    wavOf(
      Int16Array.from(trimmed.samples, (x) =>
        Math.max(-32768, Math.min(32767, Math.round(x * 32767)))
      )
    )
  )
  const ms = (samples: number): number => (samples * 1000) / level.rate
  const trim: Stretch = {
    fromMs: ms(trimmed.fromSample),
    toMs: ms(trimmed.fromSample + trimmed.samples.length),
  }
  return {
    ok: true,
    value: {
      screened,
      kept,
      trim,
      words:
        take.words === undefined
          ? null
          : retimed(
              take.words,
              kept,
              conditioning.tempo,
              TAKE_POLICY.captionLeastMs,
              trim
            ),
    },
  }
}
