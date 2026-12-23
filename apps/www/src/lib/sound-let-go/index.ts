/**
 * Letting sound go from the phone: what each store of recordings removes it
 * through. A removal is noted in this device's storage first, and the note
 * goes once the sound has, so one that failed, or that the app closed on, is
 * finished at the next start (`finish`). One exception: a take that leaves
 * because home holds it (`lib/takes-desk`'s `letGo`) isn't noted, and only
 * the next `letGo` finishes it, on home's word.
 *
 * **SWP1: sound is removed only when it was let go by name.**
 *
 * - _Claim:_ a store of recordings removes sound only for an id it was told
 *   to let go. That no record names a sound is never a reason: a record can
 *   be unreadable, lost, or older than the sound. At a start only ids noted
 *   go, or ones the record itself says were deleted, and never one it still
 *   keeps or one put again since.
 * - _Family:_ what became of the record (not text this build reads, an entry
 *   it can't read, gone, moved aside or gone at an earlier start and begun
 *   since, storage that throws, or not saved before the app was killed), and
 *   the store: the takes desks (Rust Rounds' and the interview week's among
 *   them), the scene notes, Jobs, the reflections, and the copies on their
 *   way home.
 * - _Proof:_ `__tests__` here (a removal that failed is finished, one never
 *   asked for is not, nor one put again, nor any with storage that throws or
 *   an earlier build's, which has no notes), and each store's own test over
 *   the states of `test-support/unread-record.ts`; the scene notes' over
 *   audio no note names.
 * - _Tolerance:_ sound put on the shelf that no record came to name, with no
 *   entry beside it to list it by (KS1), or whose record was lost before
 *   home's word finished its leaving, stays there, taking room. So does
 *   sound let go when its note
 *   couldn't be written and its removal failed as well.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { onJson, openKept, salvageList, writeKept } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { BlobShelf, TakeShelf } from "@some-ui/voice-capture"

export type SoundShelf<Shelf extends BlobShelf = BlobShelf> = Shelf & {
  /**
   * Finishes the removals noted and not done, but of an id `named` holds: its
   * record still names it, so it stays. The shelf isn't opened when there
   * are none. One that fails again is reported and stays noted: it never
   * keeps a start from what it does next.
   */
  readonly finish: (named: () => Iterable<string>) => Promise<void>
  /** Notes that these are to go; `remove` or a start's `finish` does it. */
  readonly owe: (ids: ReadonlyArray<string>) => void
  /** The ids whose removal is noted and not done. */
  readonly owed: () => ReadonlyArray<string>
}

const ids = onJson(
  salvageList((value: unknown): value is string => typeof value === "string")
)

/** `shelf`, each removal from it noted in `storage` under `name` first. */
export function letGoNoted<Shelf extends BlobShelf>(
  storage: () => KeyedStorage | null,
  name: string,
  shelf: Shelf
): SoundShelf<Shelf> {
  const key = `some-ui:sound-let-go:${name}`
  const noted = (): Array<string> => openKept(storage(), key, ids, []).value
  const note = (next: ReadonlyArray<string>): void => {
    writeKept(storage(), key, next, ids)
  }
  const forget = (gone: ReadonlyArray<string>): void =>
    note(noted().filter((id) => !gone.includes(id)))

  const owe = (going: ReadonlyArray<string>): void =>
    note([...new Set([...noted(), ...going])])

  const remove = async (going: ReadonlyArray<string>): Promise<void> => {
    if (going.length === 0) return
    owe(going)
    await shelf.remove(going)
    forget(going)
  }
  const put: TakeShelf["put"] = shelf.put
  return {
    ...shelf,
    // What is written beside the sound goes with it (KS1).
    put: async (id: string, blob: Blob, entry?: object): Promise<void> => {
      await put(id, blob, entry)
      // Kept anew under an id let go before: that removal isn't this sound's.
      if (noted().includes(id)) forget([id])
    },
    remove,
    owe,
    owed: noted,
    finish: async (named): Promise<void> => {
      const left = noted()
      if (left.length === 0) return
      const stays = new Set(named())
      forget(left.filter((id) => stays.has(id)))
      await remove(left.filter((id) => !stays.has(id))).catch(
        (error: unknown) =>
          reportFailure({ port: "sound let go", error: toIntentError(error) })
      )
    },
  }
}
