/**
 * How the cast is framed in each scene of a conversation essay (#3994): the
 * shot and place of each character who is there, by the scene's reason
 * (`./cast-reason`, C2966), from the rig's closed unions (HOST1, HOST5).
 * `docs/conversation-essays.md` ("What is on screen") says the rules in words.
 *
 * Promise HFR1 (`__tests__/cast-framing.test.ts`): a scene's framing is a
 * function of its reason, who speaks, whether the two share one area, the
 * side the last point was made from and how a point is drawn from each; an
 * essay with an introduction, an exchange and a point uses every shot in
 * `SHOTS`; whoever speaks in an introduction or an exchange is there and
 * larger than who listens; two points in a row at the middle of the picture
 * are made from different sides, unless one would hide the wing; and a scene
 * with no reason has nobody. That a wing shows wherever it can is held on
 * the drawn geometry (`@some-ui/burn-ins`, `lib/__tests__/host.test.ts`).
 */

import { assertNever } from "@some-ui/core-utils"
import {
  CAST_CORNERS,
  type Frame,
  type HostCharacter,
  type Placement,
  type Shot,
} from "@some-ui/styles/brand/host"

import { SAID_BY, type CastVoice } from "./cast-lines"
import type { CastReason, FramePoint } from "./cast-reason"

/** One scene, as far as its framing is concerned. */
export type FramedScene = {
  readonly reason: CastReason
  readonly voice: CastVoice
  /** Whether the two are drawn in one area (the cards layout), where a close-up covers the other. */
  readonly shared: boolean
  /** How far from level a character is drawn pointing at the scene's place, in degrees, from either side. */
  readonly tilts?: Tilts
}

/** A side a character points from. */
type Side = "bottom-left" | "bottom-right"
type Tilts = Readonly<Record<Side, number>>

/** One character's framing over a scene. */
export type Framing = {
  readonly shot: Shot
  readonly placement: Placement
  readonly frame: Frame
  /** Where in the frame it looks and points. */
  readonly pointsAt?: FramePoint
}

/** The framing of each character who is there. */
export type CastFraming = Readonly<Partial<Record<HostCharacter, Framing>>>

/** Where each stands when the two talk on stages of their own: the corner nearer the other. */
const CLOSER = {
  mochi: "bottom-right",
  "tin-owlet": "bottom-left",
} as const satisfies Readonly<Record<HostCharacter, Placement>>

/** The two together, the one who speaks at `shot` and out of its bubble, each at its place in `at`. */
function together(
  speaker: HostCharacter | null,
  shot: Shot,
  at: Readonly<Record<HostCharacter, Placement>>
): Readonly<Record<HostCharacter, Framing>> {
  const framed = (who: HostCharacter): Framing =>
    who === speaker
      ? { shot, placement: at[who], frame: "none" }
      : { shot: "long", placement: at[who], frame: "circle" }
  return { mochi: framed("mochi"), "tin-owlet": framed("tin-owlet") }
}

/** The lower corner across from `side`. */
const across = (side: Side): Side =>
  side === "bottom-left" ? "bottom-right" : "bottom-left"

/** How far from level a wing may point before the body hides it: the rig's own bound (`host.ts`). */
const SHOWN_TILT = 35

/**
 * The side a character points from: the one nearer the place, so the wing or
 * paw needn't cross the picture, or, where the place is in the middle third,
 * the side across from the last point's (`last`), so that two in a row
 * differ. Where the body would hide the wing from that side, the other, if
 * the wing is more level there.
 */
function sideOf(
  { x }: FramePoint,
  tilts: Tilts | undefined,
  who: HostCharacter,
  last: Side | null
): Side {
  const wanted =
    x < 1 / 3
      ? "bottom-left"
      : x > 2 / 3
        ? "bottom-right"
        : last === null
          ? CAST_CORNERS[who]
          : across(last)
  const other = across(wanted)
  return tilts !== undefined &&
    tilts[wanted] > SHOWN_TILT &&
    tilts[other] < tilts[wanted]
    ? other
    : wanted
}

/** The cast's framing in one scene, given the side the last point was made from. */
function framingOf(
  { reason, voice, shared, tilts }: FramedScene,
  last: Side | null
): CastFraming {
  const speaker = SAID_BY[voice]
  switch (reason.kind) {
    case "introduce": {
      const both = together(speaker, "close-up", CAST_CORNERS)
      // A close-up fills an area the two share.
      return shared && speaker !== null ? { [speaker]: both[speaker] } : both
    }
    case "exchange": {
      return together(speaker, "medium", shared ? CAST_CORNERS : CLOSER)
    }
    case "point": {
      const who = speaker
      // A voice no character says has nobody to point (`scriptProblems`).
      if (who === null) return {}
      return {
        [who]: {
          shot: "long",
          placement: sideOf(reason.at, tilts, who, last),
          // Out of its bubble, whose edge would cut the wing or the paw off.
          frame: "none",
          pointsAt: reason.at,
        },
      }
    }
    case "none": {
      return {}
    }
    default: {
      return assertNever(reason)
    }
  }
}

/**
 * The cast's framing over each scene of an essay, in order. A cut a script's
 * places aren't written for (`points` false, the 9:16) has nobody point: what
 * is shown keeps the screen.
 */
export function castFramings(
  scenes: ReadonlyArray<FramedScene>,
  { points }: { readonly points: boolean }
): ReadonlyArray<CastFraming> {
  let last: Side | null = null
  return scenes.map((scene) => {
    if (scene.reason.kind === "point" && !points) return {}
    const framing = framingOf(scene, last)
    const side = Object.values(framing)[0]?.placement
    if (
      scene.reason.kind === "point" &&
      (side === "bottom-left" || side === "bottom-right")
    )
      last = side
    return framing
  })
}
