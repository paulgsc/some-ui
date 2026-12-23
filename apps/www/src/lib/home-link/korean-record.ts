/**
 * The rest of Korean's part of the one drain (`./drain`, LA15; KO-HOME KH3,
 * #2103): each word set, word pace and sentence tally row read aloud, and
 * the practice record, the set left unfinished and the last answers, PUT to
 * home's Korean record under its kind (paulgsc/server `routes::korean`,
 * docs/identity.md invariant 25) and counted as home's only when home's
 * answer carries the very body sent. The grammar lens's entries go the same
 * way as their own part (`./lens-record`). Home keeps each change as a new
 * revision, so `sent.korean` holds each entry's digest as home read it back,
 * under `<kind>/<key>`, and a changed entry goes again.
 *
 * Phone to home only, and nothing here lets anything go: the phone reads
 * Korean from its own stores until it reads from home (KH4, #2104). What
 * home holds, as it is, may leave the phone to make room: a word set at its
 * cap (topik's `wordSetsHeldByHome`, which `./voice-held` hands
 * `koreanEntriesHeld`; C2415).
 */
import type { HomeCall } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"
import type { KoreanEntry } from "@some-ui/topik"
import type { HomeHolds } from "@some-ui/voice-capture"

import { pairing } from "./index"
import type { EachSent, LogReport } from "./leetype-log"
import { entryCarries, sendEach } from "./leetype-log"
import type { Sent } from "./sent"
import { fingerprintOf, heldUnder, homeHolds, sentUnder } from "./sent"

/** An entry's key in `sent.korean`: its kind and its key on home. */
export const koreanKey = ({ kind, key }: KoreanEntry): string =>
  `${kind}/${key}`

const koreanDigest = ({ body }: KoreanEntry): string => fingerprintOf(body)

/** Whether `sent` says home holds the entry as it is now. */
const holdsKorean = (sent: Sent, entry: KoreanEntry): boolean =>
  sent.korean[koreanKey(entry)] === koreanDigest(entry)

/** The entries home does not hold as they are now. */
export function koreanToSend(
  entries: ReadonlyArray<KoreanEntry>,
  sent: Sent
): Array<KoreanEntry> {
  return entries.filter((entry) => !holdsKorean(sent, entry))
}

const KOREAN_SENT: EachSent<KoreanEntry> = {
  path: ({ kind, key }) => `/korean/${kind}/${key}`,
  body: ({ body }) => body,
  heldAs: (entry, text, body) =>
    Promise.resolve(
      entryCarries(body, text) ? [koreanKey(entry), koreanDigest(entry)] : null
    ),
}

/** Sends `going` (`sendEach`); `held` hears each key `sent.korean` should remember. */
export async function sendKorean(
  going: ReadonlyArray<KoreanEntry>,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void
): Promise<void> {
  await sendEach(going, KOREAN_SENT, send, report, held)
}

/**
 * Whether the paired home holds each Korean entry as it is now, as this
 * phone last heard: none while unpaired, or while the pairing is still being
 * read, so nothing leaves early. One reading, made once per look.
 */
export function koreanEntriesHeld(): (entry: KoreanEntry) => boolean {
  const sent = heldUnder(localStorageOrNull(), pairing())
  if (sent === null) return () => false
  return (entry) => holdsKorean(sent, entry)
}

/**
 * The same, for a screen that says it (My data's word sets): `unread` while
 * the phone still reads its pairing, which no screen says as home not having
 * it (PO1).
 */
export function koreanEntriesAtHome(): (entry: KoreanEntry) => HomeHolds {
  const sent = sentUnder(localStorageOrNull(), pairing())
  return (entry) => homeHolds(sent, (memory) => holdsKorean(memory, entry))
}
