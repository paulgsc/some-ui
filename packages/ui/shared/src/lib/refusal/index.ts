/**
 * A refusal because something is full, and the key that lifts it (KEY1,
 * paulgsc/some-ui#3977). The owner, 2026-12-15: "If I'm going to block you,
 * I give you the key."
 *
 * **KEY1.** _Claim:_ every refusal for a full limit on the phone says what is
 * full and carries its `WayOut`. _Family:_ every store with a count or byte
 * cap, and the phone's room, on every phone screen that refuses a save at
 * one: the take pattern's `full` and a take that ended with no room
 * (`fullPage`, required), the bundle's full words, each Limits row that can
 * turn something away (`LimitWords`' `key`), and each notice built on
 * `Refusal`. _Proof:_ the types: none of these compiles without a key. What a
 * type can't reach (a plain `Notice` whose words say full) stays review's.
 *
 * A screen that won't keep something because a limit is reached says what is
 * full, in the person's terms, and carries its `WayOut`, which is required:
 *
 * - `act`: a step taken right there (let one go, download, try again);
 * - `open`: the page where room is made, one of `RoomPage`, which the host
 *   opens (`RoomPagesProvider`), so a package names the page without knowing
 *   the host's routes, and the host's table of them is total;
 * - `none`: no step lifts it, and `why` says so.
 *
 * Pure: `RefusalNotice` says it over the screen, and each page's label is
 * `ROOM_PAGE_WORDS`'s, tested for the person's terms.
 */

import type { Edge } from "../edges"

/** The pages that make room, as the host opens them. */
export type RoomPage =
  | "wordSets"
  | "phoneStorage"
  | "sendHome"
  | "reflections"
  | "videoNotes"

/**
 * A refusal's key: one of its node's edges (`../edges`, #3981), opening the
 * page that makes room or acting right there, or none, with why.
 */
export type WayOut =
  | Edge<RoomPage>
  | { readonly kind: "none"; readonly why: string }

/** What is full, said, and the key that lifts it. */
export type Refusal = {
  readonly said: string
  readonly wayOut: WayOut
}

/**
 * Each page that makes room: its button, which says that it opens the page
 * (it does nothing else), and where it is, for a host that opens none.
 */
export const ROOM_PAGE_WORDS: Readonly<
  Record<RoomPage, { readonly label: string; readonly where: string }>
> = {
  wordSets: {
    label: "Open Korean word sets",
    where: "Settings, My data, Korean word sets",
  },
  phoneStorage: {
    label: "Open what fills this phone",
    where: "Settings, My data, What fills this phone",
  },
  sendHome: {
    label: "Open Settings, Home",
    where: "Settings, Home",
  },
  reflections: {
    label: "Open your reflections",
    where: "Sessions, Reflections",
  },
  videoNotes: {
    label: "Open your video notes",
    where: "Studio, Video notes",
  },
}

/** Where `page` is, said once, for a host that opens no pages. */
export const elsewhere = (page: RoomPage): string =>
  `The page that makes room: ${ROOM_PAGE_WORDS[page].where}.`

/** A refusal whose key opens a page. */
export const toPage = (said: string, page: RoomPage): Refusal => ({
  said,
  wayOut: { kind: "open", page },
})
