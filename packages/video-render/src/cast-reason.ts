/**
 * Why the cast is on screen in each line's scene of a conversation essay
 * recorded from a script (C2965, C2966): a closed reason a line, read from
 * who says it, what it shows and who speaks next to it. A line with no
 * reason leaves the screen to its card, picture or walk.
 *
 * - `introduce`: each character's first line. Both are there, the one who
 *   speaks in close-up, except where the two share one area (the 9:16): the
 *   close-up fills it, so only the one who speaks is there.
 * - `exchange`: a line that shows nothing of its own where the two talk to
 *   each other: the owner's lines, what answers one, and a question put to
 *   them. Both are there, the one who speaks larger.
 * - `point`: whoever speaks stands by what is shown, looking and pointing at
 *   a place in it. Only the script's author can know which place, so this is
 *   the one reason a script sets.
 * - `none`.
 *
 * An introduction or an exchange has the screen: it ends the card or picture
 * held before it.
 *
 * Promise CRZ1 (`__tests__/cast-reason.test.ts`): over every script of a few
 * lines, by voice, question, what a line shows and where it points, each
 * character is introduced on its first line and nowhere else, whoever speaks
 * in an exchange or an introduction is drawn there with the other where each
 * has a stage of its own (HFR1 holds the area the two share), and a scene
 * that shows something has a character only to point at it, when the voice is
 * a character's.
 */

import { isRecord } from "@some-ui/core-utils"
import { HOST_CHARACTERS } from "@some-ui/styles/brand/host"

import { SAID_BY, type CastVoice } from "./cast-lines"
import type { BurnIn, Shot } from "./cut-list"
import { PROMO_POLICY } from "./turn-pictures"

/** A place in the frame, each way from 0 to 1. */
export type FramePoint = { readonly x: number; readonly y: number }

export type CastReason =
  | { readonly kind: "introduce" }
  | { readonly kind: "point"; readonly at: FramePoint }
  | { readonly kind: "exchange" }
  | { readonly kind: "none" }

/** A line of the script, as far as its reason is concerned. */
export type ReasonedLine = {
  readonly id: string
  readonly voice: CastVoice
  readonly asks: boolean
  /** Whether it starts a card, a picture or a walk of its own. */
  readonly shows: boolean
  /** Whether what it starts is a walk of the app, which has no room beside it. */
  readonly walks?: true
  readonly point?: FramePoint
}

/** Each character's first line, by the line's place. */
export function introductions(
  voices: ReadonlyArray<CastVoice>
): ReadonlySet<number> {
  return new Set(
    HOST_CHARACTERS.map((who) =>
      voices.findIndex((v) => SAID_BY[v] === who)
    ).filter((i) => i !== -1)
  )
}

const owners = (line: ReasonedLine | undefined): boolean =>
  line !== undefined && SAID_BY[line.voice] === "mochi"

/** Each line's reason, in order. */
export function castReasons(
  lines: ReadonlyArray<ReasonedLine>
): ReadonlyArray<CastReason> {
  const first = introductions(lines.map((l) => l.voice))
  return lines.map((line, i): CastReason => {
    if (first.has(i)) return { kind: "introduce" }
    if (line.point !== undefined) return { kind: "point", at: line.point }
    if (line.shows) return { kind: "none" }
    const exchanged =
      owners(line) ||
      owners(lines[i - 1]) ||
      (line.asks && owners(lines[i + 1]))
    return { kind: exchanged ? "exchange" : "none" }
  })
}

/** Whether a scene is the cast's own: nothing else is shown in it. */
export const isCasts = (reason: CastReason): boolean =>
  reason.kind === "introduce" || reason.kind === "exchange"

/**
 * How long an uncaptioned voice may talk with nothing new to look at.
 * Policy, moved with the story (C771).
 */
export const BARE_VOICE_POLICY = { mostMs: 30_000 } as const

/**
 * Why a script can't be staged as it is written, a line each, before anything
 * is voiced: a character introduced over a card, a point nobody can make, and
 * a line heard over an empty screen.
 */
export function scriptProblems(
  lines: ReadonlyArray<ReasonedLine>
): ReadonlyArray<string> {
  const reasons = castReasons(lines)
  let up: "nothing" | "picture" | "walk" = "nothing"
  return lines.flatMap((line, i) => {
    const { id } = line
    const reason = reasons[i] ?? { kind: "none" }
    const { kind } = reason
    if (isCasts(reason)) up = "nothing"
    else if (line.shows) up = line.walks === true ? "walk" : "picture"
    if (kind === "introduce" && (line.shows || line.point !== undefined))
      return [
        `${id}: a character's first line introduces them, so it shows nothing else: move what it shows to another line`,
      ]
    if (kind === "point" && SAID_BY[line.voice] === null)
      return [`${id}: whoever says it is never on screen, so nobody can point`]
    if (kind === "point" && up === "nothing")
      return [`${id}: it points, and nothing is on screen to point at`]
    if (kind === "point" && up === "walk")
      return [
        `${id}: nobody can stand beside a walk of the app: its own taps are marked`,
      ]
    if (kind === "none" && up === "nothing")
      return [
        `${id}: nothing is on screen while it is said: give it a card, such as its key phrase`,
      ]
    return []
  })
}

/** A line's scene, once cut. */
export type StagedLine = {
  readonly id: string
  readonly reason: CastReason
  readonly shows: boolean
  readonly durationMs: number
  /** Whether its words are drawn (`CAPTIONED`). */
  readonly captioned: boolean
  /** How far into the scene what it shows keeps changing: a clip's end, a log's last line, a walk's whole scene. */
  readonly movesMs: number
}

/**
 * Each stretch of an uncaptioned voice with nothing new to look at that runs
 * past the limit, named once. A captioned line's words are something new.
 */
export function bareVoiceProblems(
  lines: ReadonlyArray<StagedLine>
): ReadonlyArray<string> {
  const problems: Array<string> = []
  const most = BARE_VOICE_POLICY.mostMs
  let bare: { readonly from: string; ms: number; said: boolean } | null = null
  for (const line of lines) {
    const { id, reason, movesMs } = line
    if (line.captioned) {
      bare = null
      continue
    }
    if (bare === null || reason.kind !== "none" || line.shows || movesMs > 0)
      bare = { from: id, ms: -movesMs, said: false }
    bare.ms += line.durationMs
    if (bare.ms > most && !bare.said) {
      problems.push(
        `${bare.from}${bare.from === id ? "" : ` to ${id}`}: ${String(Math.round(bare.ms / 1000))} s of the guide over one picture, and ${String(most / 1000)} s is the most: show something new, or split the line`
      )
      bare.said = true
    }
  }
  return problems
}

/** How far into `shot` what it shows keeps changing, given whether its line starts it. */
export function movesFor(shot: Shot, starts: boolean): number {
  const { picture, durationMs } = shot
  const upTo = (ms: number): number => Math.min(durationMs, Math.max(0, ms))
  // A walk is played by the line that starts it, then holds its last screen.
  if (picture.kind === "composition") return starts ? durationMs : 0
  // A clip that ends holds its last frame, which one held on starts within.
  if (picture.kind === "capture") {
    if (picture.outMs === undefined) return durationMs
    const left = picture.outMs - picture.inMs
    return left <= PROMO_POLICY.frameMs ? 0 : upTo(left / picture.speed)
  }
  // A terminal's lines come up over time, a held one's from where it was left.
  return Math.max(
    0,
    ...shot.burnIns.map((b) => upTo(lastLineMs(b.params) - (b.fromMs ?? 0)))
  )
}

/** When a terminal card's last line comes up; 0 for a card with no timed lines. */
function lastLineMs(params: BurnIn["params"]): number {
  const lines: unknown = params["lines"]
  if (!Array.isArray(lines)) return 0
  return Math.max(
    0,
    ...lines.map((l: unknown) =>
      isRecord(l) && typeof l["atMs"] === "number" ? l["atMs"] : 0
    )
  )
}
