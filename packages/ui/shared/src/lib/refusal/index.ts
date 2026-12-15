/**
 * A refusal because something is full, and the key that lifts it (KEY1,
 * paulgsc/some-ui#3977). The owner, 2026-12-15: "If I'm going to block you,
 * I give you the key."
 *
 * A screen that won't keep something because a limit is reached says what is
 * full, in the person's terms, and carries its `WayOut`, which is required:
 *
 * - `action`: a step taken right there (let one go, download, try again);
 * - `page`: the page where room is made, one of `RoomPage`, which the host
 *   opens (`RoomPagesProvider`), so a package names the page without knowing
 *   the host's routes, and the host's table of them is total;
 * - `none`: no step lifts it, and `why` says so.
 *
 * Pure: `RefusalNotice` says it over the screen, and each page's label is
 * `ROOM_PAGE_WORDS`'s, tested for the person's terms.
 */

/** The pages that make room, as the host opens them. */
export type RoomPage =
  | "wordSets"
  | "phoneStorage"
  | "sendHome"
  | "reflections"
  | "videoNotes"

export type WayOut =
  | {
      readonly kind: "action"
      readonly label: string
      readonly run: () => void
    }
  | { readonly kind: "page"; readonly page: RoomPage }
  | { readonly kind: "none"; readonly why: string }

/** What is full, said, and the key that lifts it. */
export type Refusal = {
  readonly said: string
  readonly wayOut: WayOut
}

/** Each page that makes room: its button, and where it is, for a host that opens none. */
export const ROOM_PAGE_WORDS: Readonly<
  Record<RoomPage, { readonly label: string; readonly where: string }>
> = {
  wordSets: {
    label: "Archive a word set",
    where: "Settings, My data, Korean word sets",
  },
  phoneStorage: {
    label: "See what fills this phone",
    where: "Settings, This phone",
  },
  sendHome: {
    label: "Send to home",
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

/** A refusal whose key is a page. */
export const toPage = (said: string, page: RoomPage): Refusal => ({
  said,
  wayOut: { kind: "page", page },
})
