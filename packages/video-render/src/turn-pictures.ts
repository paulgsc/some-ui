/**
 * The pictures a conversation essay's scenes show (#3827): a still drawn
 * beforehand by code (a chart, a source excerpt), or a promo, a clip of the
 * app composed beforehand, each named on the turn it starts at. A turn shows
 * a card (`TurnCard`) or a picture, never both.
 *
 * - **A picture holds.** It stays up from its turn through the turns after
 *   it, the owner's included, until a turn that shows its own card or
 *   picture: the next part's chapter card ends it, as any card does.
 * - **A promo plays on.** Held over several scenes, each scene picks the
 *   clip up where the scene before it left off, so it never restarts under
 *   a turn; when what is left of the clip can't cover a scene, it starts
 *   over from its beginning. A scene longer than the whole clip plays it to
 *   its end and holds that frame (`outMs`).
 *
 * - **An episode's own clip plays once** (`once`, C2745). Its changes are
 *   timed to words, so it starts on the turn that names it and holds its last
 *   frame rather than starting over.
 * - **A walk's last screen holds** (C2742). A turn that starts a walk of the
 *   app plays it in step with its words (`./walk-words`); one that holds it keeps the screen it ended on.
 *
 * Pure: the splice (`./conversation-cut`) lays what it returns into each
 * scene's picture.
 */

import type { Picture } from "./cut-list"
import type { WalkFile } from "./walk"
import { walkSlice } from "./walk"
import type { SaidWord } from "./walk-words"
import { walkInStep } from "./walk-words"
import type { WalkAside } from "./zoom"
import { walkPicture, wayTimes } from "./zoom"

/** A still's `content`: the part of its file that holds the picture. */
type StillContent = NonNullable<Extract<Picture, { kind: "still" }>["content"]>

/** What a turn's scene shows instead of a card. */
export type ShownPicture =
  | {
      readonly kind: "still"
      readonly source: string
      readonly content?: StillContent
    }
  | {
      readonly kind: "promo"
      readonly source: string
      /** The clip's length, in ms: where it starts over. */
      readonly ms: number
      /** Drawn for its turns (C2745): from its start on the turn that names it, then its last frame, never over again. */
      readonly once?: true
    }
  /** Steps of an app's walk, their pictures in order, and what is said beside them where the frame has room. */
  | {
      readonly kind: "walk"
      readonly walk: WalkFile
      readonly files: ReadonlyArray<string>
      readonly aside: WalkAside
    }

/** A picture a turn's scene starts to show. */
export type TurnPicture = {
  readonly turn: string
  readonly picture: ShownPicture
}

/**
 * How a promo plays on (C771: policy): a scene that would come this close
 * to the clip's end starts it over instead, so no scene ends on the clip's
 * last frame held. One that plays `once` holds that frame, `frameMs` long at
 * the least, so a clip of 10 frames a second or more has one to hold.
 */
export const PROMO_POLICY = { tailMs: 200, frameMs: 100 } as const

/** A scene in order: its turn, how long it runs, and whether it shows a card. */
export type SceneSlot = {
  readonly turn: string
  readonly durationMs: number
  readonly card: boolean
  /** What is said over it, in ms into the scene: what a walk keeps step with. */
  readonly words?: ReadonlyArray<SaidWord>
}

/**
 * How a walk is drawn in a cut: with its words beside it (the 16:9 frame),
 * or alone above a `foot` kept clear for the captions (the 9:16).
 */
export type WalkRoom = {
  readonly place: "beside" | { readonly foot: number }
  /** The series' ground, so a walk and a card sit on one. */
  readonly ground?: string
}

type ShownWalk = Extract<ShownPicture, { kind: "walk" }>

/** `shown` drawn in `room`. */
const walkScene = (
  { walk, files, aside }: ShownWalk,
  { place, ground }: WalkRoom
): Picture =>
  walkPicture(walk, files, {
    dir: "pictures",
    ...(place === "beside" ? { aside } : { foot: place.foot }),
    ...(ground === undefined ? {} : { ground }),
  })

/** `shown` once played: its last screen, no tap to land again, each it showed marked. */
const rested = ({ kind, walk, files, aside }: ShownWalk): ShownWalk => {
  const last = walk.snips.length - 1
  return {
    kind,
    walk: { ...walkSlice(walk, last, last + 1), taps: [] },
    files: files.slice(last),
    aside: {
      ...aside,
      made: wayTimes(walk, aside).filter((at) => at !== null).length,
      here: 0,
    },
  }
}

/** Each scene's picture, by its turn: a still as it is, a promo from where it plays, a walk played then held. */
export function scenePictures(
  slots: ReadonlyArray<SceneSlot>,
  pictures: ReadonlyArray<TurnPicture>,
  room: WalkRoom = { place: "beside" }
): ReadonlyMap<string, Picture> {
  const own = new Map(pictures.map((p) => [p.turn, p.picture]))
  const played = new Map<string, number>()
  const out = new Map<string, Picture>()
  let held: ShownPicture | null = null
  for (const slot of slots) {
    const mine = own.get(slot.turn)
    if (mine !== undefined) held = mine
    else if (slot.card) held = null
    if (held === null) continue
    if (held.kind === "walk") {
      const { walk } = held
      const shown: ShownWalk =
        mine === undefined
          ? held
          : {
              ...held,
              walk: walkInStep(walk, slot.words ?? [], slot.durationMs),
            }
      out.set(slot.turn, walkScene(shown, room))
      if (mine !== undefined) held = rested(shown)
      continue
    }
    if (held.kind === "still") {
      out.set(slot.turn, {
        kind: "still",
        source: held.source,
        ...(held.content === undefined ? {} : { content: held.content }),
      })
      continue
    }
    const at =
      held.once === true && mine !== undefined
        ? 0
        : (played.get(held.source) ?? 0)
    const over = at + slot.durationMs > held.ms - PROMO_POLICY.tailMs
    const inMs =
      held.once === true
        ? Math.max(0, Math.min(at, held.ms - PROMO_POLICY.frameMs))
        : over
          ? 0
          : at
    played.set(held.source, inMs + slot.durationMs)
    out.set(slot.turn, {
      kind: "capture",
      source: held.source,
      inMs,
      ...(inMs + slot.durationMs > held.ms ? { outMs: held.ms } : {}),
      speed: 1,
      cssWidth: 412,
      framing: { mode: "full" },
      taps: [],
    })
  }
  return out
}
