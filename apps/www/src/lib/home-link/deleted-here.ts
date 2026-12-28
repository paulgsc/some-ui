/**
 * The recordings home deleted for good, on the owner's word, whose copy here
 * this phone hasn't let go of yet: noted from home's receipt before the store
 * is asked (`./voice-let-go`), and forgotten once it has let go. Their stores
 * can fail to remove one and keep nothing of the receipt, and this phone can
 * be paired with another home since, which must never be sent it (DHG1).
 *
 * **DHG1 (promise): a recording deleted for good is never offered to another
 * home.**
 * - _Claim:_ from home's receipt for a delete until this phone's copy has
 *   gone, under any other pairing no copy pass lists the recording
 *   (`candidates`) and no run sends its copy; and each start, each store
 *   handed in and each new pairing tries to let it go again. One whose row
 *   this build can't read goes, or stays noted, as any other does (#4422), so
 *   a later build that reads it has none to offer. The home that
 *   deleted it can be sent it, and only answers deleted for good (LA23).
 * - _Family:_ each kind (`VOICE_OFS`) × where the receipt came (My data's
 *   delete, one of several, or a run's `409`) × how the store failed (its
 *   audio stayed, its mark wasn't stored, its page hasn't handed it in) ×
 *   whether this build can read the row that names it × the
 *   app started again or not × the pairing after (the same home, another,
 *   none).
 * - _Proof:_ "DHG1" in `__tests__/once-home-holds-it.test.ts` (the desks and
 *   the reflections), `voice-held-bites.test.ts` (the game bites) and
 *   `voice-send.test.ts` (a store not handed in, a Studio project that can't
 *   be read), soundbites' `lib/__tests__/store.test.ts` and
 *   `lib/project/__tests__/home.test.ts` (a row or a project it can't read),
 *   and `delete-note.test.ts` (each receipt noted as it comes).
 * - _Tolerance:_ with storage so full that the note isn't stored, it holds for
 *   this launch alone. An interview take's `409` can mean its week closed
 *   (IA2), so it is noted once home's list says it was deleted. Until its
 *   copy goes, its row and My data go on listing it, on this phone. A game
 *   bite let go while no row of it could be read says, to a build that can,
 *   that its recording is gone, not that it was deleted. A Studio take named
 *   by a project no build can read stays here for good, and noted.
 */
import type { TakeKept } from "@some-ui/voice-capture"
import { ON_PHONE } from "@some-ui/voice-capture"

import { boundedList } from "@/lib/bounded-list"
import type { VoiceHomeState, VoiceOf } from "@/lib/voice-home/model"
import { VOICE_OFS } from "@/lib/voice-home/model"

type Deleted = {
  readonly id: string
  readonly of: VoiceOf
  /** The pairing whose home deleted it; null when none was known. */
  readonly pairing: string | null
}

const isDeleted = (value: unknown): value is Deleted =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  VOICE_OFS.some((of) => of === Reflect.get(value, "of")) &&
  ["string", "object"].includes(typeof Reflect.get(value, "pairing"))

/** Far past what any phone holds: each goes as its copy does. */
const DELETED_HERE_MAX = 5_000

const list = boundedList("some-ui:deleted-here", DELETED_HERE_MAX, isDeleted)

/** Those storage had no room to note, for this launch. */
let unstored: ReadonlyArray<Deleted> = []

/** Every one noted whose copy may still be here. */
export function deletedHere(): ReadonlyArray<Deleted> {
  return [...list.read(), ...unstored]
}

/** Notes that home deleted `ids` for good, before their store is asked. */
export function noteDeleted(
  of: VoiceOf,
  ids: ReadonlyArray<string>,
  pairing: string | null
): void {
  const known = new Set(deletedHere().map(({ id }) => id))
  for (const id of ids) {
    if (known.has(id)) continue
    const note = { id, of, pairing }
    if (list.put(note, (other) => other.id === id) === "unwritable")
      unstored = [...unstored, note]
  }
}

/** Forgets those whose copy here has gone. */
export function forgetDeleted(ids: ReadonlyArray<string>): void {
  const gone = new Set(ids)
  unstored = unstored.filter(({ id }) => !gone.has(id))
  if (list.read().some(({ id }) => gone.has(id)))
    list.remove(({ id }) => gone.has(id))
}

/** Those another home than that of `pairing` deleted: never to be sent it. */
export function deletedElsewhere(pairing: string | null): ReadonlySet<string> {
  return new Set(
    deletedHere()
      .filter((each) => each.pairing === null || each.pairing !== pairing)
      .map(({ id }) => id)
  )
}

/**
 * `where`, or on this phone for one said to be going home that another home
 * than `pairing`'s deleted: it goes to none.
 */
export function keptUnlessDeleted(
  where: TakeKept,
  id: string,
  pairing: string | null
): TakeKept {
  return where.place === "going" && deletedElsewhere(pairing).has(id)
    ? ON_PHONE
    : where
}

/** `state` with no copy waiting of one another home than `pairing`'s deleted. */
export function withoutDeleted(
  state: VoiceHomeState,
  pairing: string | null
): VoiceHomeState {
  const gone = deletedElsewhere(pairing)
  return state.waiting.some(({ id }) => gone.has(id))
    ? { ...state, waiting: state.waiting.filter(({ id }) => !gone.has(id)) }
    : state
}
