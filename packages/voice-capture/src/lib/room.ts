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
 */
export type StorageRoom = (bytes: number) => Promise<boolean>

let room: StorageRoom | null = null
let claimed = 0

export function setStorageRoom(check: StorageRoom): void {
  room = check
}

/**
 * A take's bytes for each second it may run: every screen records at 32 kbps
 * (4,000 bytes), and a quarter more for its container and a rate that runs
 * over.
 */
const TAKE_BYTES_PER_SECOND = 5_000

/**
 * Whether the device has room for a take as long as `maxMs`, asked before it
 * starts (FP1, `./held-takes`): 300 KB for a minute's. It claims nothing, so
 * room can still go while the take runs. Room that can't be measured lets it
 * start, and so does an app that installs no check, at once.
 */
export function roomForTake(maxMs: number): true | Promise<boolean> {
  if (room === null) return true
  const bytes = Math.ceil((maxMs / 1_000) * TAKE_BYTES_PER_SECOND)
  // Not measured: a take is not refused for want of a number.
  return room(bytes + claimed).catch(() => true)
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
        fits = await room(growth + others)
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
