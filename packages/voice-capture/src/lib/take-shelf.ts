/**
 * A take's two halves on the phone: its audio on a shelf (`./blob-shelf`)
 * and its entry in its store's list, in another storage. What the entry says
 * is written with the audio, in one write, so the take is kept from then on,
 * whatever becomes of the list.
 *
 * **KS1: a take whose audio is on the phone is among its store's takes.**
 *
 * - _Claim:_ once `shelveTake`'s write lands, the take is kept: its store
 *   shows it at once, plays it, sends it and lets it go as any other, and
 *   finds it again at every later start (`openShelf`), whether or not its
 *   list could be written, or a build that can't read its row moved that
 *   list aside. Only letting it go removes it. Where a take stays
 *   shown once its audio has gone home, the mark that says so keeps its entry
 *   until the list is known to be saved so (AUL1, www's `lib/audio-leaves`).
 * - _Family:_ why the list lacks it (storage full, written only by a
 *   later try, a list that can't be read, one moved aside for a row this build can't read or couldn't then
 *   (#4416), the app closed between the two writes, or killed before the device
 *   saved the list), what is done to it since (said again, set aside, sent,
 *   let go, held by home) and whether the list was saved with that, when it
 *   is listed (with a later change that fits, at a later start), and the
 *   store (a takes desk of either kind, the scene
 *   notes, Jobs, the spoken reflections, whose list holds written ones too;
 *   Game Week's bites, whose own store does the same over this shelf).
 * - _Proof:_ `__tests__/take-shelf.test.ts` (what a start finds and clears)
 *   and `__tests__/held-takes.test.ts` (one written only by a later try);
 *   www's `held-list/__tests__` (each reason, over each change, and a start
 *   between; `walk.test.ts`, random orders of them with kills between, one
 *   begun while another is under way), and each store's own test: `takes-desk/__tests__/unlisted.test.ts`,
 *   `scene-voice/runtime.test.ts`, `jobs/__tests__/runtime.test.ts`,
 *   `reflection-voice/__tests__/index.test.ts`,
 *   `game-bites/__tests__/late-saved.test.ts`; and that one found again which
 *   nothing on the phone can show goes home, or waits (C3019):
 *   `rust-rounds/__tests__/found-again.test.ts`,
 *   packages/ui/rust-rounds' `week-play/__tests__/found-again.test.ts` and
 *   packages/ui/soundbites' `idea/__tests__/redo.test.ts`.
 * - _Tolerance:_ audio the shelf itself refused was never stored: on
 *   the screens that hold them (`HOLDS`, `./held-takes`) it is held in memory
 *   and written again when the person asks, and elsewhere it is lost. An
 *   entry is cleared at the first start that finds its take listed; a page
 *   loaded again without the app closing counts as one, so a kill in the
 *   seconds after it can still lose the list's last change, as one can at any
 *   time of a take whose entry was cleared. A change to one whose entry is
 *   still there is written beside its audio after it is shown, and a shelf
 *   that refuses it (a full phone) leaves it to the list alone; where the
 *   list has no room for that take either, the change is shown as kept, and is
 *   lost at the next start. One let go on
 *   a phone too full to note it, whose removal then failed as well, is shown
 *   again, as it was first kept. One said again whose later take was
 *   let go, where neither the list nor the shelf could be written with that,
 *   is current again. A row no build can read keeps its audio, unshown,
 *   which each start tells the phone's log of; an entry beside the audio that
 *   this build can't read keeps it too, and is told nowhere. One brought back from
 *   a list moved aside is as the newest that can be read had it: what was said
 *   again in its place meanwhile leaves both current. One let go since, where
 *   only a damaged list says so, is current again, its owed mark taken back,
 *   and goes home as one never let go. The later is the one
 *   shown. Any still waiting for its Send that a start gives back, the list
 *   lacking it, waits behind it, shown once that is deleted, and goes home set
 *   aside, named by no answer, once its item has gone without it: no clean-up of
 *   drafts deletes it (C2929). So does one of a week that is over, one on a
 *   paste whose draft was lost, and one said again for an idea set aside
 *   before it was found (C3019): a week's at the first start once the next is
 *   on the phone, an idea's as Ideas on home is next open and home answers.
 *   An answer whose week isn't on this phone, or one whose week's own record
 *   it can't read, waits on, unshown; with the phone's clock ahead past the
 *   next week's start, that one on the phone already, one goes early. After
 *   Delete all on an idea, it is an answer no idea names. What only a list that
 *   can't be read says of it is lost to it, and one whose audio had left for
 *   home by then is at home alone. One home deleted for good while a build
 *   from before this couldn't list it comes back, saying it is on home. A
 *   take whose card or paste in Rust Rounds waited on it as the app closed is
 *   kept, but goes without that place when the shelf then can't be read twice
 *   running. A take said again before a start could read the one already said
 *   again in its place may leave both current, once the later is listed. A
 *   note in Jobs goes with its audio once home holds it, so a kill before
 *   that was saved can show the one it was said again for as current again;
 *   on a phone without the room to say that one is earlier, it waits. An
 *   answer to a bite home already took, made while the shelf can't be read
 *   after such a kill, gives way to the one home has; an Undo made then takes
 *   the bite off the phone, though home keeps it. A phone too full to write
 *   that a bite goes, in one write with its going, writes it just after; a
 *   kill between the two, or a device slow to give the room back, leaves it to
 *   the record.
 */
import type { TakeShelf } from "./blob-shelf"
import { ShelfFullError } from "./blob-shelf"
import type { Take } from "./recorder"
import type { KeepResult } from "./take-kit"

/**
 * Keeps a take: its audio on `audio` with its `entry` beside it, then `list`
 * shows it. `done` hears how it ended: kept, or the shelf refused the audio,
 * with that same write to make again: one that lands later is found by the
 * next start, as any its list lacks.
 * `saving` marks the id as this run's before it is written.
 */
export function shelveTake(
  ports: {
    readonly audio: TakeShelf
    readonly saving: (id: string) => void
  },
  id: string,
  take: Take,
  entry: object,
  list: () => void,
  done: (result: KeepResult) => void
): void {
  const write = async (): Promise<KeepResult["outcome"]> => {
    ports.saving(id)
    try {
      await ports.audio.put(id, take.blob, entry)
      return "kept"
    } catch (error) {
      return error instanceof ShelfFullError ? "full" : "failed"
    }
  }
  void write().then((outcome) => {
    if (outcome !== "kept") {
      done({ outcome, again: write })
      return
    }
    list()
    done({ outcome, id })
  })
}

/**
 * What a start finds on the shelf (KS1): each entry whose take the list
 * lacks is given to `hold`, and each whose take the list was saved with
 * (`named`) is cleared, but one that says more of it than the list was saved
 * with (`isBehind`), which goes to `hold` too. A take kept since (`fresh`)
 * is passed over: its list may not have been saved yet. An entry with no
 * audio (`TakeShelf.mark`) goes to `marked`. Audio that neither the list nor
 * an entry names is looked for in the lists moved aside (`aside`), and given
 * its entry back from there, so it is held as any other. Resolves the ids that
 * have audio.
 */
export async function openShelf(ports: {
  readonly audio: TakeShelf
  /** The ids the list was saved with, as far as this page load can tell. */
  readonly named: () => Iterable<string>
  /** Whether this run put the id on the shelf. */
  readonly fresh: (id: string) => boolean
  /** Whether the list was saved before `entry`, of a take it names, said so. */
  readonly isBehind?: ((id: string, entry: unknown) => boolean) | undefined
  /** `id` is where on the shelf it sat. */
  readonly hold: (entry: unknown, id: string) => void
  readonly marked?: ((id: string, entry: unknown) => void) | undefined
  /**
   * What has to be written before any entry goes, all of them given by now:
   * one about to go may be all that says it. Rejects to keep them all.
   */
  readonly beforeClear?: (() => Promise<void>) | undefined
  /**
   * The entry of `id` in a list moved aside; `unread` when one has it and
   * this build can't read it, null when none does.
   */
  readonly aside?: ((id: string) => object | "unread" | null) | undefined
  /** How many are named only by a row this build can't read. */
  readonly unread?: ((count: number) => void) | undefined
}): Promise<ReadonlySet<string>> {
  const { audio } = ports
  const before = new Set(ports.named())
  const stored = new Set(await audio.ids())
  const saved: Array<string> = []
  const entries = await audio.unlisted()
  const named = new Set([...before, ...entries.map(({ id }) => id)])
  let unread = 0
  for (const id of stored) {
    if (named.has(id) || ports.fresh(id)) continue
    const entry = ports.aside?.(id) ?? null
    if (entry === "unread") unread += 1
    if (entry === null || entry === "unread") continue
    // Ignored: held for this launch, and looked for again at the next.
    await audio.mark(id, entry).catch(() => undefined)
    ports.hold(entry, id)
  }
  if (unread > 0) ports.unread?.(unread)
  for (const { id, entry } of entries) {
    if (ports.fresh(id)) continue
    if (before.has(id) && ports.isBehind?.(id, entry) !== true) saved.push(id)
    else if (stored.has(id)) ports.hold(entry, id)
    else ports.marked?.(id, entry)
  }
  // Ignored: an entry left is cleared at the next start.
  await (ports.beforeClear?.() ?? Promise.resolve())
    .then(() => audio.listed(saved))
    .catch(() => undefined)
  return stored
}
