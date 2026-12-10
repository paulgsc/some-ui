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
 * Pure: the splice (`./conversation-cut`) lays what it returns into each
 * scene's picture.
 */

import type { Picture } from "./cut-list"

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
    }

/** A picture a turn's scene starts to show. */
export type TurnPicture = {
  readonly turn: string
  readonly picture: ShownPicture
}

/**
 * How a promo plays on (C771: policy): a scene that would come this close
 * to the clip's end starts it over instead, so no scene ends on the clip's
 * last frame held.
 */
export const PROMO_POLICY = { tailMs: 200 } as const

/** A scene in order: its turn, how long it runs, and whether it shows a card. */
export type SceneSlot = {
  readonly turn: string
  readonly durationMs: number
  readonly card: boolean
}

/** Each scene's picture, by its turn: a still as it is, a promo from where it plays. */
export function scenePictures(
  slots: ReadonlyArray<SceneSlot>,
  pictures: ReadonlyArray<TurnPicture>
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
    if (held.kind === "still") {
      out.set(slot.turn, {
        kind: "still",
        source: held.source,
        ...(held.content === undefined ? {} : { content: held.content }),
      })
      continue
    }
    const at = played.get(held.source) ?? 0
    const inMs = at + slot.durationMs > held.ms - PROMO_POLICY.tailMs ? 0 : at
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
