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
 *   (`PhoneRead`), split by where each is kept (`PART_OF`);
 * - **everything else in the WebView**: the rest of what the browser counts,
 *   what is left of its estimate once the recordings are taken out, never
 *   below nothing.
 *
 * Nothing here sends, lets go or deletes: each row names its way on (its
 * edges, #3981), and the page holds them.
 */
import type { TakePlace } from "@some-ui/voice-capture"

import type { StorageUse } from "@/lib/device-backend/storage"
import type { Of, PhoneNote, PhoneRead } from "@/lib/my-data/model"
import { KINDS } from "@/lib/my-data/model"

/** A share of a kind's copies: their bytes, and how many. */
type Part = { readonly bytes: number; readonly count: number }

/** The parts a kind's copies split into, by where each is kept. */
type PartName = "homeToo" | "onlyHere" | "notTaken" | "notKnown"

/**
 * Where each place puts a copy: home has it too; only on this phone, here
 * or on its way home; one home wouldn't take (#3975), which its own page
 * lists, with Try again where that can help; or not placed yet, while the
 * pairing record is read.
 * Exhaustive, so a new place is placed here before it compiles.
 */
const PART_OF: Readonly<Record<TakePlace, PartName>> = {
  home: "homeToo",
  phone: "onlyHere",
  going: "onlyHere",
  refused: "notTaken",
  unknown: "notKnown",
}

/** One kind of recording on this phone. */
export type KindRoom = Readonly<Record<PartName, Part>> & {
  readonly of: Of
  /** Its parts together. */
  readonly bytes: number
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
  /** Stores not open yet, whose recordings are in `otherBytes`. */
  readonly uncounted: PhoneRead["unread"]
}

const sumOf = (notes: ReadonlyArray<PhoneNote>): number =>
  notes.reduce((sum, note) => sum + note.bytes, 0)

/** `use` broken down by `phone`, My data's read of this phone's copies. */
export function breakdownOf(use: StorageUse, phone: PhoneRead): Breakdown {
  const found = KINDS.flatMap((of): ReadonlyArray<KindRoom> => {
    const mine = phone.notes.filter((note) => note.of === of)
    if (mine.length === 0) return []
    const part = (name: PartName): Part => {
      const these = mine.filter((note) => PART_OF[note.place] === name)
      return { bytes: sumOf(these), count: these.length }
    }
    return [
      {
        of,
        homeToo: part("homeToo"),
        onlyHere: part("onlyHere"),
        notTaken: part("notTaken"),
        notKnown: part("notKnown"),
        bytes: sumOf(mine),
      },
    ]
  })
  return {
    total: use.databaseBytes + use.webViewBytes,
    quotaBytes: use.quotaBytes,
    databaseBytes: use.databaseBytes,
    kinds: [...found].sort((a, b) => b.bytes - a.bytes),
    otherBytes: Math.max(0, use.webViewBytes - sumOf(phone.notes)),
    uncounted: phone.unread,
  }
}
