/**
 * What fills this phone (#3976): the figure Settings shows as "Everything on
 * this phone", broken down by what holds it, so it adds up. Pure: `./runtime`
 * reads the parts, `./words` says them.
 *
 * The figure is the database plus the WebView's own storage, against the
 * app's budget, which is Android's backup limit for one app
 * (`device-backend/storage`). So the breakdown is:
 *
 * - **the database**: sessions, curriculum and the other records the app's
 *   own store keeps, measured exactly;
 * - **each kind of recording**, from My data's read of this phone's copies
 *   (`PhoneNote`), split into what home has too and what is only here;
 * - **everything else in the WebView**: the rest of what the browser counts
 *   (lists, notes, copies on their way home), what is left of its estimate
 *   once the recordings are taken out, never below nothing.
 *
 * Nothing here sends, lets go or deletes: each row names its way to do so
 * (its edges, #3981), and the page holds them.
 */
import type { Of, PhoneNote } from "@/lib/my-data/model"
import { KINDS } from "@/lib/my-data/model"

/** The parts the figure is made of, as `device-backend/storage` reads them. */
export type RoomParts = {
  readonly databaseBytes: number
  readonly webViewBytes: number
  readonly quotaBytes: number
}

/** One kind of recording on this phone. */
export type KindRoom = {
  readonly of: Of
  /** Bytes of copies home holds too, and how many. */
  readonly homeToo: { readonly bytes: number; readonly count: number }
  /** Bytes only on this phone (not on home yet, or not known), and how many. */
  readonly onlyHere: { readonly bytes: number; readonly count: number }
}

export type Breakdown = {
  /** The figure: the database plus the WebView's estimate. */
  readonly total: number
  readonly quotaBytes: number
  readonly databaseBytes: number
  /** Each kind with anything on this phone, the largest first. */
  readonly kinds: ReadonlyArray<KindRoom>
  /** The rest of the WebView's estimate, past what the recordings hold. */
  readonly otherBytes: number
}

const sumOf = (notes: ReadonlyArray<PhoneNote>): number =>
  notes.reduce((sum, note) => sum + note.bytes, 0)

/** `parts` broken down by `notes`, My data's read of this phone's copies. */
export function breakdownOf(
  parts: RoomParts,
  notes: ReadonlyArray<PhoneNote>
): Breakdown {
  const found = KINDS.flatMap((of): ReadonlyArray<KindRoom> => {
    const mine = notes.filter((note) => note.of === of)
    if (mine.length === 0) return []
    const home = mine.filter((note) => note.place === "home")
    const here = mine.filter((note) => note.place !== "home")
    return [
      {
        of,
        homeToo: { bytes: sumOf(home), count: home.length },
        onlyHere: { bytes: sumOf(here), count: here.length },
      },
    ]
  })
  const size = (kind: KindRoom): number =>
    kind.homeToo.bytes + kind.onlyHere.bytes
  const kinds = [...found].sort((a, b) => size(b) - size(a))
  return {
    total: parts.databaseBytes + parts.webViewBytes,
    quotaBytes: parts.quotaBytes,
    databaseBytes: parts.databaseBytes,
    kinds,
    otherBytes: Math.max(0, parts.webViewBytes - sumOf(notes)),
  }
}

/**
 * The kinds whose copies home holds leave this phone through LG1's let-go
 * (`letGoHeld`, `lib/home-link/voice-let-go`): game bites, Jobs notes, scene
 * notes, Rust Rounds' notes and Studio's takes, as the owner chose for
 * Studio. Every other kind keeps its copy until its own cap makes room.
 */
const LETS_GO_HELD: ReadonlySet<Of> = new Set<Of>([
  "game",
  "jobs",
  "scene",
  "rust-round",
  "studio",
])

/** Whether the page offers to let go of what home holds of `kind` now. */
export const offersLetGo = (kind: KindRoom): boolean =>
  kind.homeToo.count > 0 && LETS_GO_HELD.has(kind.of)
