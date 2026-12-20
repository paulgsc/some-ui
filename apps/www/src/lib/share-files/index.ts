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
  const holds: Array<Promise<unknown>> = []
  const run = (): Shared =>
    writeAndShare(dir, title, files, wait, (ended) => {
      holds.push(ended)
    })
  const share = (sharing.get(dir) ?? Promise.resolve()).then(run, run)
  sharing.set(
    dir,
    share.then(() => Promise.all(holds))
  )
  return orAbandoned(share, wait?.signal)
}

async function writeAndShare(
  dir: string,
  title: string,
  files: Files,
  wait: ShareWait | undefined,
  hold: (ended: Promise<unknown>) => void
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
  return shareUris(dir, title, written.value, wait, hold)
}

/**
 * Opens the share sheet with files already in the cache under `dir`, at
 * `uris` (an episode's video of a feed, which `lib/call-videos` fetched there
 * a part at a time). Backing out is
 * `cancelled`, not a failure.
 */
export function shareUris(
  dir: string,
  title: string,
  uris: ReadonlyArray<string>,
  wait?: ShareWait,
  hold: (ended: Promise<unknown>) => void = () => undefined
): Shared {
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
  return share.outcome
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
