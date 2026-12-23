/**
 * The device's one storage budget, as the audio stores see it. A write that
 * grows the device by `bytes` runs inside `withRoom`; the app installs the
 * check once, where it can measure everything the device holds
 * (`setStorageRoom`). A store keeps its own cap besides, which is its rule,
 * not the budget's.
 *
 * A write's growth is claimed before the budget is measured and held until
 * the write settles (`claimedRoom`), so two writes that overlap cannot both
 * pass on one measurement, and a database save in between counts them too.
 *
 * Without an installed check every write fits: the web builds, and tests.
 * A check that fails to measure lets the write through: a save is not
 * refused for want of a number.
 *
 * **FP1: on a full phone a take is refused before it is said.**
 *
 * - _Claim:_ `takeRunner`, which every screen that records runs, opens no
 *   microphone while the device has no room for the longest the take may run,
 *   three minutes at most (`roomForTake`), and ends it `blocked`, `full`, whose words say so.
 * - _Family:_ how much room is left (none, less than the take may need,
 *   enough, not measurable) × the longest it may run × the take let go, or its
 *   deadline passed, while the room is measured × the runtime (the kit's,
 *   the pattern's, Studio's own, Game Week's).
 * - _Proof:_ `__tests__/room.test.ts` "FP1" (the kit and the pattern over
 *   each); Studio's `studio.test.ts` "FP1"; www's `storage-bounds.test.ts`
 *   "FP1" (the phone's own check, which offers nothing up for a start);
 *   `bundle.test.ts` "FP1" (a week's card says there was no room).
 *   Game Week runs its takes through the pattern's own `takeRecording`.
 * - _Tolerance:_ the room is measured as a take starts and claims nothing,
 *   so room that goes while it runs, or a take that runs past three minutes
 *   into the last of it, can still have what was said refused (#4253, still
 *   open), as can a store that is full or fails for a reason of its own. A
 *   take that would replace another is refused too, though what that one
 *   frees might have been enough.
 */
export type StorageRoom = (
  bytes: number,
  /** A save under way, or a take about to start, which has nothing to lose. */
  asked: "save" | "start"
) => Promise<boolean>

let room: StorageRoom | null = null
let claimed = 0

/** Installs the app's check; null for none, as before one is installed. */
export function setStorageRoom(check: StorageRoom | null): void {
  room = check
}

/**
 * A take's bytes for each second it may run: every screen records at 32 kbps
 * (4,000 bytes), and a quarter more for its container and a rate that runs
 * over.
 */
const TAKE_BYTES_PER_SECOND = 5_000

/** The longest take whose room is asked for: a longer one still starts with this much. */
const ASKED_FOR_MS = 180_000

/**
 * Whether the device has room for a take as long as `maxMs`, or for three
 * minutes of one that may run longer (FP1): 300 KB for a minute's, 900 KB at
 * most. Room that can't be measured lets it start, and so does an app that
 * installs no check, at once.
 */
export function roomForTake(maxMs: number): true | Promise<boolean> {
  if (room === null) return true
  const seconds = Math.min(maxMs, ASKED_FOR_MS) / 1_000
  const bytes = Math.ceil(seconds * TAKE_BYTES_PER_SECOND)
  return roomFor(bytes)
}

/**
 * Whether the device has room for `bytes` more now, asked as a start is, so
 * nobody is told the phone is full; true where it can't be measured.
 */
export async function roomFor(bytes: number): Promise<boolean> {
  if (room === null) return true
  return room(bytes + claimed, "start").catch(() => true)
}

/** The growth of writes that passed the check and have not settled yet. */
export function claimedRoom(): number {
  return claimed
}

/**
 * Runs `write` if `bytes` more fit beside what the device holds and what
 * other writes have claimed, else throws `full()`. `bytes` is the write's
 * growth, less what it replaces or displaces (`bytesOf`); one that grows
 * nothing always runs, even on a device already over. Measure what it frees
 * before opening its IndexedDB transaction, and open it inside `write`: one
 * left waiting on the check while another store is read auto-commits.
 *
 * What it frees can change before `write` runs (another write on the same
 * key lands first), so `write` gets the growth it was given room for, and
 * aborts when its transaction would grow the device by more.
 */
export async function withRoom<T>(
  bytes: number,
  write: (claim: number) => Promise<T>,
  full: () => Error
): Promise<T> {
  const growth = Math.max(0, bytes)
  const others = claimed
  claimed += growth
  try {
    let fits = true
    if (growth > 0 && room !== null) {
      try {
        fits = await room(growth + others, "save")
      } catch {
        // Ignored: not measured: a save is not refused for want of a number.
      }
    }
    if (!fits) throw full()
    return await write(growth)
  } finally {
    claimed -= growth
  }
}
