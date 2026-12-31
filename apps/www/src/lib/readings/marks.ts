/**
 * Which readings the owner has read (C3141, #4684), and which pages they say
 * are saved on their computer (C3144, #4692): home keeps both
 * (paulgsc/server `reading_mark`, `GET /readings` and `PUT /readings/:name`),
 * and this asks home as the page opens and marks one at a time.
 *
 * `step` is the whole of what the page can show. A mark whose answer was lost
 * may have been kept, so home is read again before anything is said of it, and
 * one home then says nothing of is said to be unsure, never to have failed.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import { z } from "zod"

import type { FileHostTransport } from "@/lib/file-host-config/client"
import {
  FileHostResponseError,
  requestJSON,
} from "@/lib/file-host-config/client"

/** A name home takes: its `reading_mark_repo::is_name`, held to the same examples. */
export const isReadingName = (name: string): boolean =>
  /^[a-z0-9][a-z0-9-]{0,63}$/.test(name)

/** What home says of what was read. */
export type MarksSeen =
  | { readonly kind: "reading" }
  /** A home from before marks: there is nothing to mark on. */
  | { readonly kind: "none-here" }
  | { readonly kind: "unread" }
  | {
      readonly kind: "known"
      readonly read: ReadonlySet<string>
      /** Null for a home from before it kept this. */
      readonly saved: ReadonlySet<string> | null
    }

type MarkKind = "read" | "saved"
/** One mark, made (`isOn`) or taken back. */
export type Mark = {
  readonly name: string
  readonly kind: MarkKind
  readonly isOn: boolean
}

type Doing =
  | { readonly kind: "idle" }
  | { readonly kind: "asking" }
  | { readonly kind: "marking"; readonly mark: Mark }
  /** The mark got no answer, so home is asked what it kept. */
  | { readonly kind: "checking"; readonly mark: Mark }

/** What came of the last mark. */
type MarkSaid = Kept | "notMarked" | "unsure"
type Kept = "read" | "unread" | "saved" | "unsaved"

type MarksState = {
  readonly marks: MarksSeen
  readonly doing: Doing
  readonly said: MarkSaid | null
}

type MarksEvent =
  | { readonly type: "askPressed" }
  | { readonly type: "seen"; readonly marks: MarksSeen }
  | { readonly type: "markPressed"; readonly mark: Mark }
  | { readonly type: "marked" }
  | { readonly type: "unanswered" }
  | { readonly type: "dismissed" }

const INITIAL: MarksState = {
  marks: { kind: "reading" },
  doing: { kind: "idle" },
  said: null,
}

const IDLE = { kind: "idle" } as const

function withMark(
  marks: MarksSeen & { readonly kind: "known" },
  { name, kind, isOn }: Mark
): MarksSeen {
  const others = [...(marks[kind] ?? [])].filter((other) => other !== name)
  return { ...marks, [kind]: new Set(isOn ? [...others, name] : others) }
}

const KEPT: Readonly<Record<MarkKind, readonly [on: Kept, off: Kept]>> = {
  read: ["read", "unread"],
  saved: ["saved", "unsaved"],
}
const keptAs = ({ kind, isOn }: Mark): Kept => KEPT[kind][isOn ? 0 : 1]

/** What to say of a mark that got no answer, by what home says since. */
function saidOf(mark: Mark, marks: MarksSeen): MarkSaid {
  const standing = marks.kind === "known" ? marks[mark.kind] : null
  if (standing === null) return "unsure"
  return standing.has(mark.name) === mark.isOn ? keptAs(mark) : "notMarked"
}

function step(state: MarksState, event: MarksEvent): MarksState {
  const { marks, doing } = state
  switch (event.type) {
    case "askPressed": {
      return doing.kind === "idle" && marks.kind === "unread"
        ? { marks, doing: { kind: "asking" }, said: null }
        : state
    }
    case "seen": {
      return {
        marks: event.marks,
        doing: IDLE,
        said:
          doing.kind === "checking" ? saidOf(doing.mark, event.marks) : null,
      }
    }
    case "markPressed": {
      return doing.kind === "idle" && marks.kind === "known"
        ? { marks, doing: { kind: "marking", mark: event.mark }, said: null }
        : state
    }
    case "marked": {
      if (doing.kind !== "marking" || marks.kind !== "known") return state
      return {
        marks: withMark(marks, doing.mark),
        doing: IDLE,
        said: keptAs(doing.mark),
      }
    }
    case "unanswered": {
      return doing.kind === "marking"
        ? { ...state, doing: { kind: "checking", mark: doing.mark } }
        : state
    }
    case "dismissed": {
      return { ...state, said: null }
    }
    default: {
      return assertNever(event)
    }
  }
}

/** What is asked of home. `read` never rejects: "unread" is its failure. */
export type MarksPorts = {
  readonly read: () => Promise<MarksSeen>
  /** Rejects unless home says the mark stands so. */
  readonly mark: (mark: Mark) => Promise<void>
}

export type Marks = {
  readonly getSnapshot: () => MarksState
  readonly subscribe: (listener: () => void) => () => void
  readonly open: () => void
  readonly askAgain: () => void
  readonly mark: (mark: Mark) => void
  readonly dismiss: () => void
}

export function createMarks(ports: MarksPorts): Marks {
  let state = INITIAL
  let isOpened = false
  const listeners = createListeners()

  const dispatch = (event: MarksEvent): boolean => {
    const next = step(state, event)
    if (next === state) return false
    state = next
    listeners.notify()
    return true
  }
  const ask = (): void => {
    void ports.read().then((marks) => dispatch({ type: "seen", marks }))
  }

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    open: (): void => {
      // Once: a second first read would land late, over a mark.
      if (isOpened) return
      isOpened = true
      ask()
    },
    askAgain: (): void => {
      if (dispatch({ type: "askPressed" })) ask()
    },
    mark: (mark): void => {
      if (!dispatch({ type: "markPressed", mark })) return
      ports.mark(mark).then(
        () => dispatch({ type: "marked" }),
        () => {
          if (dispatch({ type: "unanswered" })) ask()
        }
      )
    },
    dismiss: () => void dispatch({ type: "dismissed" }),
  }
}

const Names = z
  .array(z.object({ name: z.string() }))
  .transform((marks) => new Set(marks.map(({ name }) => name)))
const ReadView = z.object({ read: Names, saved: Names.nullish() })
const MarkedView = z.object({
  read: z.boolean().optional(),
  saved: z.boolean().optional(),
})

/** The ports over `transport`. */
export function homeMarks(transport: FileHostTransport): MarksPorts {
  return {
    read: async (): Promise<MarksSeen> => {
      try {
        const { read, saved } = ReadView.parse(
          await requestJSON<unknown>(transport, "/readings")
        )
        return { kind: "known", read, saved: saved ?? null }
      } catch (error) {
        const isMissing =
          error instanceof FileHostResponseError && error.status === 404
        return { kind: isMissing ? "none-here" : "unread" }
      }
    },
    mark: async ({ name, kind, isOn }): Promise<void> => {
      const answer = MarkedView.parse(
        await requestJSON<unknown>(transport, `/readings/${name}`, {
          method: "PUT",
          body: JSON.stringify({ [kind]: isOn }),
        })
      )
      if (answer[kind] !== isOn) throw new Error("home kept it otherwise")
    },
  }
}
