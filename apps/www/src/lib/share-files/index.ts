/**
 * Files out through Android's share sheet: written to the app's cache, then
 * handed to `@capacitor/share`, so the person picks where they go (Drive,
 * say). Nothing here sends anything anywhere. Phone-only (`build.paths.ts`).
 *
 * A share can be let go (WT1, C2459): `ShareWait`'s signal stops the waiting,
 * and the share settles `abandoned` at once. Writing stops between files; a
 * sheet already open stays Android's, and `onSheet` told the caller it had
 * opened, so the screen can say the files may have gone. What a let go
 * abandons still holds its folder until its native work has ended, bounded
 * by that work's deadline, so a second share never deletes files a sheet
 * still holds open.
 */
import type {
  ForeignOutcome,
  ForeignPort,
  ForeignVerdict,
} from "@some-ui/intent-kit"
import {
  callForeign,
  ForeignDeadlineError,
  reportFailure,
} from "@some-ui/intent-kit"

import { isMissingPlugin } from "@/lib/intent/foreign"
import { LET_GO, unlessLetGo } from "@/lib/intent/unless-let-go"

/** What a share came to: the person sent the files on, or backed out. */
type Shared = Promise<ForeignOutcome<"shared" | "cancelled">>

/**
 * A share that didn't succeed, as a screen says it: `unavailable` when this
 * build has no share sheet, which no retry changes and whose control is
 * withdrawn (F1, #3972); `failed` for anything else.
 */
export function notShared(
  outcome: Exclude<ForeignOutcome<unknown>, { readonly status: "succeeded" }>
): "failed" | "unavailable" {
  return outcome.status === "failed" && outcome.error.kind === "unavailable"
    ? "unavailable"
    : "failed"
}

/**
 * A share the person may let go of (WT1, C2459): `signal` stops the waiting,
 * and `onSheet` is told once Android's share sheet opens, before the person
 * picks where the files go.
 */
export type ShareWait = {
  readonly signal: AbortSignal
  readonly onSheet: () => void
  /**
   * Told when its sheet must wait for an earlier one still in the app's
   * turn or open, a let-go one included (SHR1), so the screen can say what
   * it waits for.
   */
  readonly onBehind?: () => void
}

/**
 * `wait`, which also runs `say` as the sheet opens: never for a share let go
 * of before that, nor one whose files couldn't be written.
 */
export function atSheet(
  wait: ShareWait | undefined,
  say: () => void
): ShareWait {
  return {
    // Nobody can let go of a share asked for with no `wait`.
    signal: new AbortController().signal,
    ...wait,
    onSheet: (): void => {
      say()
      wait?.onSheet()
    },
  }
}

/** Thrown inside native work the person let go of, before its next step. */
class LetGoBeforeNative extends Error {
  constructor() {
    super("the share was let go before its next native step")
    this.name = "LetGoBeforeNative"
  }
}

/**
 * Watches a call's native work: `track` wraps its `start`, and `ended`
 * resolves once that work has settled, abandoned or not, at most
 * `deadlineMs` after it began; at once if it never began.
 */
function nativeWork(deadlineMs: number): {
  track: <T>(work: () => Promise<T>) => Promise<T>
  ended: () => Promise<unknown>
} {
  let ended: Promise<unknown> = Promise.resolve()
  return {
    track: <T>(work: () => Promise<T>): Promise<T> => {
      const running = work()
      ended = new Promise<void>((resolve) => {
        const bound = setTimeout(resolve, deadlineMs)
        const done = (): void => {
          clearTimeout(bound)
          resolve()
        }
        running.then(done, done)
      })
      return running
    },
    ended: (): Promise<unknown> => ended,
  }
}

/** `outcome`, or `abandoned` as soon as `signal` aborts first. */
async function orAbandoned<T>(
  outcome: Promise<ForeignOutcome<T>>,
  signal: AbortSignal | undefined
): Promise<ForeignOutcome<T>> {
  const settled = await unlessLetGo(outcome, signal)
  return settled === LET_GO ? { status: "abandoned" } : settled
}

/** Writing the files: a few megabytes at most (`SOUNDBITES_MAX_BYTES`). */
const WRITE_DEADLINE_MS = 60_000
/** The share sheet waits on a person choosing where the files go. */
const SHARE_DEADLINE_MS = 10 * 60_000

function classify(error: unknown): ForeignVerdict {
  if (error instanceof ForeignDeadlineError) {
    return {
      kind: "unreachable",
      retryable: true,
      summary: "The phone didn't finish sharing. Try again.",
    }
  }
  return isMissingPlugin(error)
    ? {
        kind: "unavailable",
        retryable: false,
        summary: "Sharing isn't available in this build of the app.",
      }
    : {
        kind: "unknown",
        retryable: true,
        summary: "Couldn't share the files. Try again.",
      }
}

const PORT: ForeignPort = {
  name: "share sheet (filesystem, share)",
  classify,
  report: reportFailure,
}

/**
 * Base64 without the `data:` prefix, which is what `writeFile` takes for
 * bytes, and the native request for a body of bytes.
 */
export function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (): void =>
      resolve(String(reader.result).replace(/^[^,]*,/, ""))
    reader.onerror = (): void =>
      reject(reader.error ?? new Error("read failed"))
    reader.readAsDataURL(blob)
  })
}

export type SharedFile = { name: string; data: string | Blob }

type Files = ReadonlyArray<SharedFile>

/**
 * Something the host hangs beside the share sheet, told when a share's sheet
 * opens; what `opening` returns runs once that sheet settles. `lookIn` names
 * where a kind of file the person picks back usually waits. It cannot change
 * a share, and one that throws is ignored. With none installed, shares are
 * the same and nothing is named.
 */
export type ShareSidecar = {
  opening: (dir: string) => (() => void) | void
  lookIn?: (kind: string) => string | undefined
}

let sidecar: ShareSidecar | undefined

export function installShareSidecar(next: ShareSidecar | undefined): void {
  sidecar = next
}

/** What the sidecar names for `kind`. */
export function lookIn(kind: string): string | undefined {
  try {
    return sidecar?.lookIn?.(kind)
  } catch {
    return undefined
  }
}

/** Tells the sidecar `dir`'s sheet is opening; returns its settle, never throwing. */
function sidecarOpening(dir: string): () => void {
  try {
    const settle = sidecar?.opening(dir)
    return () => {
      try {
        settle?.()
      } catch {
        return
      }
    }
  } catch {
    return () => undefined
  }
}

/** The share last started in each `dir`, settled or not. */
const sharing = new Map<string, Promise<unknown>>()

/**
 * Android shows one share sheet for the whole app and refuses a second
 * while one is presenting, so every sheet waits for the one before it to
 * end, whatever its folder (SHR1); a let-go sheet still open holds it until
 * its native work ends or passes its deadline.
 */
let sheetTurn: Promise<unknown> = Promise.resolve()

/** Sheets in the app's turn or open, a let-go one included. */
let sheetsUnderWay = 0

/** Shares asked for in each `dir` and not yet ended, queued included. */
const pending = new Map<string, number>()

/**
 * Each file a sheet holds, by its address, from the moment its share is
 * asked for (queued included) until that share's sheet ends.
 */
const held = new Map<string, Array<Promise<unknown>>>()

/**
 * Settles once no share, queued or with its sheet open (a let-go one
 * included), holds the file at `path` (its path under the cache, as its
 * address ends): what deletes it outside a share waits on this, so it never
 * deletes what a sheet holds or is about to open (C2459, SHR1). A share
 * asked for while it waits is waited on too. Bounded by the deadlines of the
 * sheets ahead of it; a file no share holds is free at once.
 */
export async function fileFree(path: string): Promise<void> {
  for (;;) {
    const holding = [...held.entries()]
      .filter(([uri]) => uri.endsWith(`/${path}`))
      .flatMap(([, ends]) => ends)
    if (holding.length === 0) return
    // Ignored: a hold only ever settles; what failed is its share's to say.
    await Promise.all(holding).catch(() => undefined)
  }
}

/** Marks `uris` held until `ended`, then lets each go. */
function holdFiles(uris: ReadonlyArray<string>, ended: Promise<unknown>): void {
  for (const uri of uris) {
    held.set(uri, [...(held.get(uri) ?? []), ended])
  }
  void ended.finally(() => {
    for (const uri of uris) {
      const left = (held.get(uri) ?? []).filter((each) => each !== ended)
      if (left.length === 0) held.delete(uri)
      else held.set(uri, left)
    }
  })
}

/**
 * Writes `files` (text as UTF-8, a blob as its bytes) to the cache under
 * `dir`, replacing what an earlier share left there, so the cache holds at
 * most one share per `dir`; then opens the share sheet with them. Backing
 * out of the sheet is `cancelled`, not a failure. Shares to one `dir` run one
 * at a time, so a second never deletes files a sheet still holds open, even
 * one a let go abandoned. A let go (`wait`) settles it `abandoned` at once,
 * waiting its turn included.
 */
export function shareFiles(
  dir: string,
  title: string,
  files: Files,
  wait?: ShareWait
): Shared {
  return inTurn(dir, wait, (hold, behind) =>
    writeAndShare(dir, title, files, wait, hold, behind)
  ).outcome
}

/**
 * Runs `run` once every earlier share in `dir` has settled and its native
 * work ended (each `hold`s what it started), so one folder's shares never
 * overlap; a let go settles `outcome` `abandoned` at once, waiting its turn
 * included. `done` settles once its own native work has ended. A share that
 * will wait behind a sheet still under way is told so at once (SHR1).
 */
function inTurn(
  dir: string,
  wait: ShareWait | undefined,
  run: (hold: (ended: Promise<unknown>) => void, behind: () => void) => Shared
): { outcome: Shared; done: Promise<unknown> } {
  // Said once, as soon as it is known: at once when a sheet is under way or
  // an earlier share in this folder (whose sheet comes first) is, or later
  // when a sheet opened elsewhere while this one wrote its files.
  let told = false
  const behind = (): void => {
    if (told) return
    told = true
    wait?.onBehind?.()
  }
  if (sheetsUnderWay > 0 || (pending.get(dir) ?? 0) > 0) behind()
  pending.set(dir, (pending.get(dir) ?? 0) + 1)
  const holds: Array<Promise<unknown>> = []
  const start = (): Shared =>
    run((ended) => {
      holds.push(ended)
    }, behind)
  const share = (sharing.get(dir) ?? Promise.resolve()).then(start, start)
  const done = share.then(() => Promise.all(holds))
  sharing.set(dir, done)
  void done.finally(() => {
    const left = (pending.get(dir) ?? 1) - 1
    if (left === 0) pending.delete(dir)
    else pending.set(dir, left)
  })
  return { outcome: orAbandoned(share, wait?.signal), done }
}

async function writeAndShare(
  dir: string,
  title: string,
  files: Files,
  wait: ShareWait | undefined,
  hold: (ended: Promise<unknown>) => void,
  behind: () => void
): Shared {
  const writing = nativeWork(WRITE_DEADLINE_MS)
  const write = callForeign({
    port: PORT,
    deadlineMs: WRITE_DEADLINE_MS,
    ...(wait === undefined ? {} : { signal: wait.signal }),
    start: (signal) =>
      writing.track(async (): Promise<Array<string>> => {
        const { Directory, Encoding, Filesystem } =
          await import("@capacitor/filesystem")
        // Ignored: no folder from an earlier share is the usual case; writing
        // the files below fails in its own words if the folder is unusable.
        await Filesystem.rmdir({
          path: dir,
          directory: Directory.Cache,
          recursive: true,
        }).catch(() => undefined)
        const uris: Array<string> = []
        for (const { name, data } of files) {
          const text = typeof data === "string"
          // A blob is read before it is written: a let go during the read
          // writes nothing more.
          const bytes = text ? data : await base64(data)
          if (signal.aborted) throw new LetGoBeforeNative()
          const { uri } = await Filesystem.writeFile({
            path: `${dir}/${name}`,
            directory: Directory.Cache,
            data: bytes,
            recursive: true,
            ...(text ? { encoding: Encoding.UTF8 } : {}),
          })
          uris.push(uri)
        }
        return uris
      }),
  })
  hold(writing.ended())
  const written = await write.outcome
  if (written.status !== "succeeded") return written
  if (wait?.signal.aborted === true) return { status: "abandoned" }
  return openSheet(dir, title, written.value, wait, hold, behind)
}

/**
 * Opens the share sheet with files already in the cache under `dir`, at
 * `uris` (an episode's video of a feed, which `lib/call-videos` fetched there
 * a part at a time). Backing out is `cancelled`, not a failure. In turn with
 * `dir`'s other shares, as `shareFiles` is: a sheet let go of while still
 * open is never joined by a second one (#3972).
 */
export function shareUris(
  dir: string,
  title: string,
  uris: ReadonlyArray<string>,
  wait?: ShareWait
): Shared {
  const { outcome, done } = inTurn(dir, wait, (hold, behind) =>
    openSheet(dir, title, uris, wait, hold, behind)
  )
  // Held from now, queued included, so nothing deletes a file a sheet is
  // about to open.
  holdFiles(uris, done)
  return outcome
}

/** The sheet itself, in `dir`'s turn and then the app's (SHR1). */
async function openSheet(
  dir: string,
  title: string,
  uris: ReadonlyArray<string>,
  wait: ShareWait | undefined,
  hold: (ended: Promise<unknown>) => void,
  behind: () => void
): Shared {
  const before = sheetTurn
  // A sheet opened elsewhere while this one waited or wrote its files.
  if (sheetsUnderWay > 0) behind()
  sheetsUnderWay += 1
  let freeTurn: () => void = () => undefined
  const mine = new Promise<void>((resolve) => {
    freeTurn = resolve
  })
  const release = (): void => {
    sheetsUnderWay -= 1
    freeTurn()
  }
  sheetTurn = before.then(() => mine)
  // The folder holds until this sheet's turn ends too.
  hold(mine)
  await before
  // Let go while it waited its turn: no sheet, and the sidecar hears none.
  if (wait?.signal.aborted === true) {
    release()
    return { status: "abandoned" }
  }
  const settle = sidecarOpening(dir)
  const sheet = nativeWork(SHARE_DEADLINE_MS)
  const share = callForeign({
    port: PORT,
    deadlineMs: SHARE_DEADLINE_MS,
    ...(wait === undefined ? {} : { signal: wait.signal }),
    start: (signal) =>
      sheet.track(async (): Promise<"shared" | "cancelled"> => {
        const { Share } = await import("@capacitor/share")
        // Let go while the sheet's code loaded: it never opens.
        if (signal.aborted) throw new LetGoBeforeNative()
        wait?.onSheet()
        try {
          await Share.share({ title, files: [...uris] })
          return "shared"
        } catch (error) {
          if (error instanceof Error && error.message === "Share canceled") {
            return "cancelled"
          }
          throw error
        }
      }),
  })
  hold(sheet.ended())
  void sheet.ended().finally(settle)
  // The app's turn passes on once the sheet's native work has ended, read
  // after the call settles, a let go included, so a let-go sheet still
  // open keeps it.
  void share.outcome.then(() => sheet.ended()).finally(release)
  return await share.outcome
}

/**
 * Whether this page runs inside the native app, read from the
 * `window.Capacitor` the native bridge injects before the page loads,
 * rather than from `@capacitor/core`, which would put the runtime in every
 * build's main bundle to answer one question.
 */
export function runsNatively(host: object = globalThis): boolean {
  const capacitor: unknown = Reflect.get(host, "Capacitor")
  if (typeof capacitor !== "object" || capacitor === null) return false
  const isNative: unknown = Reflect.get(capacitor, "isNativePlatform")
  return (
    typeof isNative === "function" &&
    Reflect.apply(isNative, capacitor, []) === true
  )
}
