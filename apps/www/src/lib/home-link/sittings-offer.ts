/**
 * What this phone sent of Rust Rounds' sittings and home no longer has goes
 * home again (LG2, #4277): home put back from a backup older than a sitting,
 * or than the last cards of one, lacks them, while the phone may still hold
 * them in its copy of home's.
 *
 * - **On home's whole list alone**, heard under the pairing it was asked
 *   under (`./listed-copy`'s `listed`), and only while that stands: a read
 *   that failed, or an old home's, offers nothing. Home's log refuses
 *   deletes, and a sitting goes only with its account, so one its list lacks
 *   was never deleted: home has lost it.
 * - **An earlier version is told by its hash.** Home lists each one's
 *   SHA-256. Where that isn't this phone's, home's is read, and only one this
 *   phone's goes on from is lost: home may hold more than a phone that was
 *   itself put back.
 * - **Only this phone's own**, which `./sent` names: one made on another
 *   phone is that phone's to send.
 * - **By the way it first went.** It goes back into the phone's log and is
 *   forgotten as sent, so the lane sends it as any other, under its own id,
 *   and it leaves again once home has given it back. Offered twice, home
 *   answers that nothing changed. The log is written first: closed before it
 *   is forgotten, it only leaves for the copy again, and the next list finds
 *   it missing still.
 * - **As long as home refuses deletes.** A home that let the owner delete a
 *   sitting would be sent it back: this has to change with it.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  jsonOf,
  sha256Hex,
} from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { RoundsStore } from "@some-ui/rust-rounds"
import { isEarlier, LOG_SCHEMA } from "@some-ui/rust-rounds"

import type { Held } from "./home-copy"
import { askHome } from "./home-read"
import type { Listed } from "./listed-copy"
import { forgetSittings, readSent } from "./sent"
import type { Asked } from "./while-busy"

export type OfferPorts = {
  readonly storage: KeyedStorage | null
  readonly store: Pick<RoundsStore, "takeBack" | "open">
  /** The phone's copy of home's sittings. */
  readonly copied: () => ReadonlyArray<Held>
  /** Keeps these in the copy again, should making room have let it go. */
  readonly adopt: (records: ReadonlyArray<Held>) => void
  /** Home's own version of a sitting it lists. */
  readonly askOne: (id: string) => Promise<Asked>
  /** Whether the phone is still paired under this pairing. */
  readonly stands: (pairing: string) => boolean
}

/** Whether home, listing `mark` for it, holds less of `ours` than this phone. */
async function holdsLess(
  ours: Held,
  mark: string,
  askOne: OfferPorts["askOne"]
): Promise<boolean> {
  if ((await sha256Hex(canonicalJson(ours))) === mark) return false
  // Waits its turn: the copy's own reads start at the same moment.
  const asked = await askHome(() => askOne(ours.id))
  return (
    asked.kind === "answered" &&
    asked.answer.status === 200 &&
    isEarlier(jsonOf(asked.answer.body), ours)
  )
}

/** How many times something was offered again since the page loaded. */
let offers = 0
/** The same, for the lane's revision: what waits has moved. */
export const offersMade = (): number => offers

/** The sittings this phone sent and still holds as sent, that home lacks. */
async function lostOf(
  { storage, store, copied, askOne }: OfferPorts,
  listed: ReadonlyArray<Listed>,
  pairing: string
): Promise<ReadonlySet<string>> {
  const marks = new Map(listed.map(({ id, mark }) => [id, mark]))
  const { roundLog } = readSent(storage, pairing)
  // The log's after the copy's, which it stands over.
  const here = new Map<string, Held>([
    ...copied().map((each): [string, Held] => [each.id, each]),
    ...store
      .open()
      .log.sessions.map((each): [string, Held] => [
        each.id,
        { schema: LOG_SCHEMA, ...each },
      ]),
  ])
  const lost = new Set<string>()
  for (const [id, ours] of here) {
    // Another phone's; or one with more in it since, which goes anyway.
    if (roundLog[id] !== fingerprintOf(ours)) continue
    const mark = marks.get(id)
    if (mark === undefined || (await holdsLess(ours, mark, askOne)))
      lost.add(id)
  }
  return lost
}

/**
 * Offers again what the home of `pairing` was sent and `listed`, its whole
 * list, lacks; true when there is something to send. Never rejects.
 */
export async function offerLost(
  ports: OfferPorts,
  listed: ReadonlyArray<Listed>,
  pairing: string
): Promise<boolean> {
  const { storage, store, copied, adopt, stands } = ports
  try {
    const lost = await lostOf(ports, listed, pairing)
    if (lost.size === 0 || !stands(pairing)) return false
    const kept = copied().filter(({ id }) => lost.has(id))
    if (kept.length > 0) {
      const isBack = store.takeBack(kept)
      // Either way: making room for the log may have let the copy go.
      adopt(kept)
      if (!isBack) return false
    }
    // Only what is in the log can go again.
    const going = store
      .open()
      .log.sessions.flatMap(({ id }) => (lost.has(id) ? [id] : []))
    if (going.length === 0) return false
    forgetSittings(storage, pairing, going)
    offers += 1
    return true
  } catch (error) {
    reportFailure({
      port: "Rust Rounds: what home has lost",
      error: {
        ...toIntentError(error),
        summary: "What home has lost of the cards couldn't be looked for.",
      },
    })
    return false
  }
}
