/**
 * The grammar-lens record's part of the one drain (`./drain`, LA15; HF5
 * #2180): each entry home does not hold as it is now, PUT to home's Korean
 * record as `lens` (paulgsc/server `routes::korean`, docs/identity.md
 * invariant 25, whose `lens` kind is this record), and counted as home's
 * only when home's answer carries the very entry sent. An entry is
 * rewritten on the phone when its item is seen further, and home keeps each
 * version as a revision, so `sent.lens` holds each entry's digest as home
 * read it back, and a changed entry goes again.
 *
 * Phone to home only. What home holds, as it is, may leave the phone to make
 * room at the record's bound (topik's `KoreanAtHome`, which
 * `components/player/device-routine-files` hands `lensEntriesAtHome`);
 * nothing here lets anything go.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { fingerprintOf, localStorageOrNull } from "@some-ui/core-utils"
import type { LensRecordExport } from "@some-ui/topik"
import type { HomeHolds } from "@some-ui/voice-capture"

import { pairing } from "./index"
import type { EachSent, LogReport } from "./leetype-log"
import { entryCarries, sendEach } from "./leetype-log"
import type { Sent } from "./sent"
import { homeHolds, sentUnder } from "./sent"

export type LensEntry = LensRecordExport["entries"][number]

/**
 * An entry's key on home: its item (session, line, showing), as a key home
 * takes (letters, digits, `.`, `_`, `~` and `-`).
 */
export function lensKey(entry: LensEntry): string {
  return `${entry.session}~${entry.line}~${entry.shownAt}`.replace(
    /[^\w.~-]/g,
    "-"
  )
}

/** `sent.lens`' digest of an entry as it is now. */
export const lensDigest = (entry: LensEntry): string => fingerprintOf(entry)

/** The entries home does not hold as they are now. */
export function lensToSend(
  entries: ReadonlyArray<LensEntry>,
  sent: Sent
): Array<LensEntry> {
  return entries.filter(
    (entry) => sent.lens[lensKey(entry)] !== lensDigest(entry)
  )
}

/** How `sendEach` sends an entry: counted held only once home carries it back. */
const LENS_SENT: EachSent<LensEntry> = {
  path: (entry) => `/korean/lens/${lensKey(entry)}`,
  body: (entry) => entry,
  heldAs: (entry, text, body) =>
    Promise.resolve(
      entryCarries(body, text) ? [lensKey(entry), lensDigest(entry)] : null
    ),
}

/** Sends `going` (`sendEach`); `held` hears each key `sent.lens` should remember. */
export async function sendLens(
  going: ReadonlyArray<LensEntry>,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void
): Promise<void> {
  await sendEach(going, LENS_SENT, send, report, held)
}

/**
 * Whether the paired home holds each entry as it is now, as this phone last
 * heard: none while unpaired, and `unread` while the phone still reads its
 * pairing (PO1), so none leaves then. One reading, made once per look at the record.
 */
export function lensEntriesAtHome(): (entry: LensEntry) => HomeHolds {
  const sent = sentUnder(localStorageOrNull(), pairing())
  return (entry) =>
    homeHolds(
      sent,
      (memory) => memory.lens[lensKey(entry)] === lensDigest(entry)
    )
}
