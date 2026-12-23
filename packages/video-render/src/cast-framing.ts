/**
 * How the cast is framed in each scene of a conversation essay (#3994): the
 * shot and place of each character, chosen per scene from the rig's closed
 * unions (HOST1, HOST5). The rules are C2420's, and
 * `docs/conversation-essays.md` ("What is on screen") says them in words.
 *
 * Promise HFR1 (`__tests__/cast-framing.test.ts`): a scene's framing is a
 * function of its kind; an essay of talk and shown scenes uses every shot in
 * `SHOTS`; and `framedBeats` puts each word in one framing's window, a
 * window with none of its own repeating its nearest. HFR1 is a promise about
 * an essay whose cast is `always` there.
 *
 * A guide (#2980, the owner's pick of the explainer's look; C2673) keeps the
 * screen for what the owner acts on: its cast is there (`CastPresence`
 * "guide") only in the opening, every scene before its first card or walk of the app (footage
 * or a picture included), and in a talk scene that asks (a question asked
 * over a card leaves the card the screen), and gone (opacity 0) in every
 * other scene, framed there as it would be. A guide with no card keeps its
 * cast throughout. So at a pause card, or over a live log, nobody
 * covers the steps.
 */

import { assertNever } from "@some-ui/core-utils"
import type {
  Frame,
  HostCharacter,
  Placement,
  Shot,
} from "@some-ui/styles/brand/host"

import { CUT_LAYOUTS } from "./conversation-cut"
import type { Shot as CutShot } from "./cut-list"

/**
 * When the cast is drawn: in every scene (`always`, a conversation essay's
 * rule), or only in a guide's opening and its questions (`guide`).
 */
export type CastPresence = "always" | "guide"

/** One scene, as far as its framing is concerned. */
export type FramedScene =
  | {
      readonly kind: "shows"
      /** Whether it is a card drawn over the scene (a burn-in) or a walk of the app, not a picture or footage: what a guide's viewer acts on. */
      readonly card: boolean
    }
  | {
      readonly kind: "talk"
      /** Who says the line; null for a voice neither cast member is (the agent's sparrow). */
      readonly speaker: HostCharacter | null
      /** Whether the line is a question. */
      readonly asks: boolean
      readonly durationMs: number
      /** Whether the two are drawn in one area (the cards layout), where a close-up covers the other. */
      readonly shared: boolean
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
      const { speaker, asks, durationMs, shared } = scene
      if (speaker === null) return each((who) => [at(who, 0, "long")])
      const [first, closer]: readonly [Shot, Shot | null] =
        opening === "wide"
          ? ["long", "medium"]
          : asks
            ? ["medium", null]
            : ["medium", "close-up"]
      const spoken = speakerFraming(speaker, first, closer, durationMs)
      const heard = (who: HostCharacter): ReadonlyArray<Framing> =>
        spoken.map((s) => ({
          ...at(who, s.atMs, "long"),
          ...(shared && s.shot === "close-up" ? { opacity: 0 as const } : {}),
        }))
      return each((who) => (who === speaker ? spoken : heard(who)))
    }
    default: {
      return assertNever(scene)
    }
  }
}

/**
 * A cut list's scene as `castFraming` reads it: a card or a picture shows;
 * anything else is talk, by `speaker` (null for a voice neither cast member
 * is) and whether it `asks`, sharing one area only in the cards layout
 * (`CUT_LAYOUTS`), which a scene naming none takes from its series' default;
 * every other layout gives each character its own stage (`drawHost`).
 */
export function framedScene(
  shot: CutShot,
  speaker: HostCharacter | null,
  asks: boolean
): FramedScene {
  return shot.picture.kind !== "card" || shot.burnIns.length > 0
    ? {
        kind: "shows",
        card: shot.burnIns.length > 0 || shot.picture.kind === "composition",
      }
    : {
        kind: "talk",
        speaker,
        asks,
        durationMs: shot.durationMs,
        shared:
          (shot.layout ?? CUT_LAYOUTS.portrait.talk) ===
          CUT_LAYOUTS.portrait.talk,
      }
}

/**
 * The cast's framing over each scene of an essay, in order (`FramedScene`).
 * A scene opens wide when it is the first talk scene, or the first after a
 * shown one. Under `guide`, a scene the cast sits out keeps its framing,
 * every step gone.
 */
export function castFraming(
  scenes: ReadonlyArray<FramedScene>,
  presence: CastPresence
): ReadonlyArray<CastFraming> {
  // The opening runs to the first card: footage or a picture behind it is
  // still the opening, where the cast introduces the guide.
  const firstCard = scenes.findIndex((s) => s.kind === "shows" && s.card)
  const opening = firstCard === -1 ? scenes.length : firstCard
  return scenes.map((scene, i) => {
    const framing = framingOf(
      scene,
      i === 0 || scenes[i - 1]?.kind === "shows" ? "wide" : "running"
    )
    const there =
      presence === "always" ||
      i < opening ||
      (scene.kind === "talk" && scene.asks)
    return there ? framing : gone(framing)
  })
}

/** `framing` with every step gone. */
const gone = (framing: CastFraming): CastFraming => ({
  mochi: framing.mochi.map((f) => ({ ...f, opacity: 0 })),
  "tin-owlet": framing["tin-owlet"].map((f) => ({ ...f, opacity: 0 })),
})

/** A span of the scene's clock, in ms. */
type Span = { readonly startMs: number; readonly endMs: number }

/**
 * Each span in `spans` that starts in [from, to); when none does, the
 * nearest one: the last that started before, else the first after. So a
 * step is never left without a word while the scene has any, which a
 * covered beat needs (`@some-ui/burn-ins`).
 */
function windowed<W extends Span>(
  spans: ReadonlyArray<W>,
  from: number,
  to: number
): ReadonlyArray<W> {
  const own = spans.filter((w) => w.startMs >= from && w.startMs < to)
  if (own.length > 0) return own
  const near = spans.filter((w) => w.startMs < from).at(-1) ?? spans[0]
  return near === undefined ? [] : [near]
}

/**
 * One character's beat over its framings in a scene: a beat per framing,
 * each with the words it says and hears in that framing's window (HN1's
 * split). The first window takes every word that starts before the second;
 * the last runs to the scene's end. A window holding no word of its own
 * repeats its nearest, the one place a word rides two beats.
 */
export function framedBeats<
  B extends {
    readonly words?: ReadonlyArray<Span>
    readonly hears?: ReadonlyArray<Span>
  },
>(
  framings: ReadonlyArray<Framing>,
  beat: B
): ReadonlyArray<
  Omit<B, "words" | "hears"> &
    Framing & { readonly words?: B["words"]; readonly hears?: B["hears"] }
> {
  return framings.map((f, i) => {
    const from = i === 0 ? 0 : f.atMs
    const to = framings[i + 1]?.atMs ?? Infinity
    const heard = beat.hears === undefined ? [] : windowed(beat.hears, from, to)
    return {
      ...beat,
      ...f,
      ...(beat.words === undefined
        ? {}
        : { words: windowed(beat.words, from, to) }),
      hears: heard.length > 0 ? heard : undefined,
    }
  })
}
