/**
 * How the cast is framed in each scene of a conversation essay (#3994): its
 * shot (close-up, medium or long) and its place, by what the scene asks for.
 * The rig draws every member of the closed unions (HOST1, HOST5); this module
 * is what chooses among them, so the cast punches in, pulls back and yields
 * rather than holding one corner shot for a whole essay.
 *
 * A scene is one of a closed family (`FramedScene`):
 *
 * - **shows**: a card or a picture takes the frame, and the cast yields to it
 *   (HOST17, #3569): both in long shot in their corners, in bubbles (C1548);
 * - **talk**: the cast is the picture. Who speaks is larger than who
 *   listens. The first talk scene of the essay, and the first after a shown
 *   one, opens wide (a long shot) and steps in to a medium on a long turn; a
 *   question is asked in close-up; any other line starts at a medium and
 *   punches in to a close-up once it has run `punchInMs`. The listener stays
 *   wide, and steps aside (fades out) while the speaker holds a close-up,
 *   which centers over the area the two share in the cards layout (C1547).
 *   A line no cast member says (the moderator's) holds both wide.
 *
 * It is pure: the same scenes give the same framing. Its promise is HFR1:
 * every scene's framing is a function of its kind, and an essay of talk and
 * shown scenes uses every shot in `SHOTS` (`__tests__/cast-framing.test.ts`).
 */

import { assertNever } from "@some-ui/core-utils"
import type {
  Frame,
  HostCharacter,
  Placement,
  Shot,
} from "@some-ui/styles/brand/host"

/** One scene, as far as its framing is concerned. */
export type FramedScene =
  | { readonly kind: "shows" }
  | {
      readonly kind: "talk"
      /** Who says the line; null for a voice no cast member is (the moderator). */
      readonly speaker: HostCharacter | null
      /** Whether the line is a question. */
      readonly asks: boolean
      readonly durationMs: number
    }

/** One character's framing from `atMs` into the scene, until the next. */
export type Framing = {
  readonly atMs: number
  readonly shot: Shot
  readonly placement: Placement
  readonly frame?: Frame
  /** Gone (0) while the other holds a close-up, which takes its area; drawn whole when absent. */
  readonly opacity?: 0
}

/** Each character's framings over one scene, in order, the first at 0. */
export type CastFraming = Readonly<
  Record<HostCharacter, ReadonlyArray<Framing>>
>

/**
 * When a long line steps in: at `punchInMs` into its scene, if at least
 * `holdMs` of the scene is left to hold the closer shot. Policy, moved with
 * the story (C771).
 */
export const CAST_FRAMING_POLICY = {
  punchInMs: 8000,
  holdMs: 4000,
} as const

/** Each character's own side of the frame: Mochi, the owner, left; Tin Bird right (PDIP2). */
export const CAST_CORNERS = {
  mochi: "bottom-left",
  "tin-owlet": "bottom-right",
} as const satisfies Readonly<Record<HostCharacter, Placement>>

/** How the scene opens: on the essay's start or after a shown scene, it opens wide. */
type Opening = "wide" | "running"

const at = (
  who: HostCharacter,
  atMs: number,
  shot: Shot
): Readonly<Framing> => ({ atMs, shot, placement: CAST_CORNERS[who] })

/** The speaker's framings in a talk scene: a shot, then a closer one on a long line. */
function speakerFraming(
  who: HostCharacter,
  first: Shot,
  closer: Shot | null,
  durationMs: number
): ReadonlyArray<Framing> {
  const { punchInMs, holdMs } = CAST_FRAMING_POLICY
  const steps = closer !== null && durationMs >= punchInMs + holdMs
  return steps
    ? [at(who, 0, first), at(who, punchInMs, closer)]
    : [at(who, 0, first)]
}

/** The framing of one scene, given how it opens. */
function framingOf(scene: FramedScene, opening: Opening): CastFraming {
  const each = (
    f: (who: HostCharacter) => ReadonlyArray<Framing>
  ): CastFraming => ({ mochi: f("mochi"), "tin-owlet": f("tin-owlet") })
  switch (scene.kind) {
    case "shows": {
      return each((who) => [{ ...at(who, 0, "long"), frame: "circle" }])
    }
    case "talk": {
      const { speaker, asks, durationMs } = scene
      if (speaker === null) return each((who) => [at(who, 0, "long")])
      const [first, closer]: readonly [Shot, Shot | null] =
        opening === "wide"
          ? ["long", "medium"]
          : asks
            ? ["close-up", null]
            : ["medium", "close-up"]
      const spoken = speakerFraming(speaker, first, closer, durationMs)
      // The listener stays wide, and steps aside while the speaker holds a
      // close-up, which takes the area they share in the cards layout.
      const heard = (who: HostCharacter): ReadonlyArray<Framing> =>
        spoken.map((s) => ({
          ...at(who, s.atMs, "long"),
          ...(s.shot === "close-up" ? { opacity: 0 as const } : {}),
        }))
      return each((who) => (who === speaker ? spoken : heard(who)))
    }
    default: {
      return assertNever(scene)
    }
  }
}

/**
 * The cast's framing over each scene of an essay, in order (`FramedScene`).
 * A scene opens wide when it is the first talk scene, or the first after a
 * shown one.
 */
export function castFraming(
  scenes: ReadonlyArray<FramedScene>
): ReadonlyArray<CastFraming> {
  return scenes.map((scene, i) =>
    framingOf(
      scene,
      i === 0 || scenes[i - 1]?.kind === "shows" ? "wide" : "running"
    )
  )
}
