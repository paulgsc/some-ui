import { assertNever } from "./assert-never"

/**
 * A long piece of work saying where it is as it goes (#2793, CLI-PROGRESS):
 * the family of a command's status lines. A case is one of `ProgressEvent`
 * (a step begun, a wait with its reason, still working, finished), each said
 * in the person's terms: which step of how many, how long so far, and a
 * rough time left where an earlier run gives one, said as an estimate.
 *
 * `progressLine` is pure; `startProgress` is the runtime over two ports, a
 * clock that can call back once after a delay and a sink for lines, and it
 * never lets `heartbeatMs` pass without a line. Where the lines go is the
 * caller's: a command writes them to stderr, so what it produces stays the
 * same bytes (VR1).
 */

/** About how long, rounded so it never reads as exact. */
export function roughly(seconds: number): string {
  if (seconds < 90) return "about a minute"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `about ${String(minutes)} minutes`
  const hours = Math.round(minutes / 60)
  return hours === 1 ? "about an hour" : `about ${String(hours)} hours`
}

/**
 * `m:ss`, or `h:mm:ss` from an hour, for a span in milliseconds: a CLI's
 * progress and a YouTube chapter line both read it. `formatTimecode` is the
 * phone's, which keeps counting minutes past the hour.
 */
export function clockTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const s = total % 60
  const m = Math.floor(total / 60) % 60
  const h = Math.floor(total / 3600)
  const two = (n: number): string => String(n).padStart(2, "0")
  return h > 0 ? `${String(h)}:${two(m)}:${two(s)}` : `${String(m)}:${two(s)}`
}

/** A step of the work: its name, where it falls, and how long one took before. */
export type ProgressStep = {
  readonly name: string
  /** 1-based, with the count, when the steps are known. */
  readonly of?: { readonly index: number; readonly total: number }
  /** How long this step took on an earlier run, for a rough time left. */
  readonly expectedMs?: number
}

/** What a line says, given the work's label and the times it is said at. */
export type ProgressEvent =
  | { readonly kind: "step" }
  | { readonly kind: "working" }
  | { readonly kind: "waiting"; readonly why: string }
  | { readonly kind: "finished" }

export type ProgressAt = {
  readonly label: string
  readonly step: ProgressStep | null
  /** What the step is on inside itself: a scene of the run under way. */
  readonly part?: ProgressStep | null
  /** Since the work began, since its step began, and since that part did. */
  readonly elapsedMs: number
  readonly stepMs: number
  readonly partMs?: number
}

function stepName(step: ProgressStep | null): string {
  if (step === null) return ""
  const where =
    step.of === undefined
      ? ""
      : ` ${String(step.of.index)} of ${String(step.of.total)}`
  return where === "" ? step.name : `${step.name}${where}`
}

/** One status line, in the person's terms. */
export function progressLine(at: ProgressAt, event: ProgressEvent): string {
  const head = `[${at.label}]`
  const part = at.part ?? null
  const name = [at.step, part].map(stepName).filter(Boolean).join(", ")
  const elapsed = `${clockTime(at.elapsedMs)} so far`
  const expected = at.step?.expectedMs
  const left =
    expected === undefined
      ? null
      : expected > at.stepMs
        ? `${roughly((expected - at.stepMs) / 1000)} left, an estimate from the run before`
        : "taking longer than the run before"
  const parts = (...said: ReadonlyArray<string | null>): string =>
    [head, ...said.filter((s): s is string => s !== null && s !== "")].join(" ")
  switch (event.kind) {
    case "step": {
      return parts(`${name}:`, `started, ${elapsed}`, left && `· ${left}`)
    }
    case "working": {
      return parts(
        name === "" ? "" : `${name}:`,
        name === ""
          ? `still working, ${elapsed}`
          : `still working, ${clockTime(part === null ? at.stepMs : (at.partMs ?? 0))} on this step, ${elapsed}`,
        left && `· ${left}`
      )
    }
    case "waiting": {
      return parts(name === "" ? "" : `${name}:`, `waiting, ${event.why}`)
    }
    case "finished": {
      return parts(`done in ${clockTime(at.elapsedMs)}`)
    }
    default: {
      return assertNever(event)
    }
  }
}

/** The runtime's two ports: the time, and a call back once after a delay. */
export type ProgressClock = {
  readonly now: () => number
  readonly after: (ms: number, then: () => void) => () => void
}

export type Progress = {
  readonly step: (step: ProgressStep) => void
  /**
   * What the step under way is on now, said beside it, so work called from
   * inside a step names its own (a render's scenes, in run 2 of 2) and the
   * step keeps its count and its time left. The next step clears it.
   */
  readonly part: (part: ProgressStep) => void
  readonly waiting: (why: string) => void
  readonly finish: () => void
  /** Stops the clock with no line: the work ended some other way. */
  readonly stop: () => void
}

/** Says nothing: for work asked to be quiet, or that isn't a command's own. */
export const SILENT_PROGRESS: Progress = {
  step: () => undefined,
  part: () => undefined,
  waiting: () => undefined,
  finish: () => undefined,
  stop: () => undefined,
}

/**
 * The real clock: `Date.now`, and a timer that never keeps a process alive
 * on its own (`unref` where the host has it), so a command that throws
 * before `finish` still ends.
 */
export const systemClock: ProgressClock = {
  now: () => Date.now(),
  after: (ms, then) => {
    const timer = setTimeout(then, ms)
    // Node's timer is an object with `unref`; a browser's is a number.
    const handle: unknown = timer
    const unref: unknown =
      typeof handle === "object" && handle !== null
        ? Reflect.get(handle, "unref")
        : undefined
    if (typeof unref === "function") Reflect.apply(unref, handle, [])
    return (): void => {
      clearTimeout(timer)
    }
  },
}

/**
 * A clock that moves only when told, calling back what falls due on the
 * way: for a test, or a replay, of work that takes minutes.
 */
export function manualClock(): {
  readonly clock: ProgressClock
  readonly advance: (ms: number) => void
} {
  let now = 0
  let timer: { at: number; then: () => void } | null = null
  return {
    clock: {
      now: () => now,
      after: (ms, then) => {
        const mine = { at: now + ms, then }
        timer = mine
        return (): void => {
          if (timer === mine) timer = null
        }
      },
    },
    advance: (ms): void => {
      const end = now + ms
      while (timer !== null && timer.at <= end) {
        const due = timer
        timer = null
        now = due.at
        due.then()
      }
      now = end
    },
  }
}

/** The longest a long step goes without a line, by default. */
export const HEARTBEAT_MS = 15_000

/**
 * Says each step as it begins and, from the start, a line at least every
 * `heartbeatMs`: never a spinner, one line at a time, so a log stays
 * readable. `finish` says the total and stops the clock; `stop` stops it
 * without a line, for work that ended in a refusal.
 */
export function startProgress(
  label: string,
  clock: ProgressClock,
  write: (line: string) => void,
  heartbeatMs: number = HEARTBEAT_MS
): Progress {
  const startedAt = clock.now()
  let step: ProgressStep | null = null
  let stepAt = startedAt
  let part: ProgressStep | null = null
  let partAt = startedAt
  let cancel: () => void = () => undefined
  let done = false
  const say = (event: ProgressEvent): void => {
    const now = clock.now()
    write(
      progressLine(
        {
          label,
          step,
          part,
          elapsedMs: now - startedAt,
          stepMs: now - stepAt,
          partMs: now - partAt,
        },
        event
      )
    )
    cancel()
    if (!done) cancel = clock.after(heartbeatMs, () => say({ kind: "working" }))
  }
  // Armed from the start, so the work is never silent before its first step.
  cancel = clock.after(heartbeatMs, () => say({ kind: "working" }))
  return {
    step: (next): void => {
      step = next
      stepAt = clock.now()
      part = null
      say({ kind: "step" })
    },
    part: (next): void => {
      part = next
      partAt = clock.now()
      say({ kind: "step" })
    },
    waiting: (why): void => {
      say({ kind: "waiting", why })
    },
    finish: (): void => {
      if (done) return
      done = true
      say({ kind: "finished" })
    },
    stop: (): void => {
      done = true
      cancel()
    },
  }
}
