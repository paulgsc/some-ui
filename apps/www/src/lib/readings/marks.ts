/**
 * Which readings the owner has read (C3141, #4684): home keeps it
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
  | { readonly kind: "known"; readonly read: ReadonlySet<string> }

type Mark = { readonly name: string; readonly isRead: boolean }

type Doing =
  | { readonly kind: "idle" }
  | { readonly kind: "asking" }
  | { readonly kind: "marking"; readonly mark: Mark }
  /** The mark got no answer, so home is asked what it kept. */
  | { readonly kind: "checking"; readonly mark: Mark }

/** What came of the last mark. */
type MarkSaid = "read" | "unread" | "notMarked" | "unsure"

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
  read: ReadonlySet<string>,
  { name, isRead }: Mark
): ReadonlySet<string> {
  const others = [...read].filter((other) => other !== name)
  return new Set(isRead ? [...others, name] : others)
}

/** What to say of a mark that got no answer, by what home says since. */
function saidOf({ name, isRead }: Mark, marks: MarksSeen): MarkSaid {
  if (marks.kind !== "known") return "unsure"
  if (marks.read.has(name) !== isRead) return "notMarked"
  return isRead ? "read" : "unread"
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
        marks: { kind: "known", read: withMark(marks.read, doing.mark) },
        doing: IDLE,
        said: doing.mark.isRead ? "read" : "unread",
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
  /** Rejects unless home says the reading stands so. */
  readonly mark: (mark: Mark) => Promise<void>
}

export type Marks = {
  readonly getSnapshot: () => MarksState
  readonly subscribe: (listener: () => void) => () => void
  readonly open: () => void
  readonly askAgain: () => void
  readonly mark: (name: string, isRead: boolean) => void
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
    mark: (name, isRead): void => {
      const mark = { name, isRead }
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

const ReadView = z.object({ read: z.array(z.object({ name: z.string() })) })
const MarkedView = z.object({ read: z.boolean() })

/** The ports over `transport`. */
export function homeMarks(transport: FileHostTransport): MarksPorts {
  return {
    read: async (): Promise<MarksSeen> => {
      try {
        const { read } = ReadView.parse(
          await requestJSON<unknown>(transport, "/readings")
        )
        return { kind: "known", read: new Set(read.map(({ name }) => name)) }
      } catch (error) {
        const isMissing =
          error instanceof FileHostResponseError && error.status === 404
        return { kind: isMissing ? "none-here" : "unread" }
      }
    },
    mark: async ({ name, isRead }): Promise<void> => {
      const { read } = MarkedView.parse(
        await requestJSON<unknown>(transport, `/readings/${name}`, {
          method: "PUT",
          body: JSON.stringify({ read: isRead }),
        })
      )
      if (read !== isRead) throw new Error("home kept it otherwise")
    },
  }
}
