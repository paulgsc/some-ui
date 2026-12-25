/**
 * A session's reflections read where the session is listed (the phone's
 * study list, EDGES #3981) and on its reflect panel: which there are to
 * read, and each as a line, in
 * the person's terms (`./__tests__/read-here.test.ts`), and those with no
 * session here to be read under (`elsewhere`). Pure: it reads the list it is
 * given, and sends nothing (LA24).
 */
import { lengthOf } from "@/lib/format"

import type { Reflection } from "./policy"
import { inView, QUESTIONS } from "./policy"

/**
 * The reflections on `sessionId` there are to read: each in its view (a
 * spoken one recorded again or set aside is kept, but not the session's),
 * oldest first.
 */
export function readHere(
  sessionId: string,
  kept: ReadonlyArray<Reflection>
): ReadonlyArray<Reflection> {
  return kept
    .filter((r) => r.sessionId === sessionId && inView(r))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export const READ_HERE = {
  /** Said above the lines. */
  title: "Reflections",
  read: (name: string): string => `Read the reflections on ${name}`,
  close: (name: string): string => `Close the reflections on ${name}`,
  voice: (length: string): string => `A voice note, ${length}`,
  deleted: "A voice note, deleted for good",
} as const

/** A written reflection: a typed line. */
type Typed = Reflection & {
  body: Extract<Reflection["body"], { kind: "text" }>
}

/**
 * The written reflections in `read` on none of `sessions`, newest first: a
 * session on another phone, or one no longer on this one. It is matched by
 * the session's id alone, never guessed from when each was said (C2875).
 */
export function elsewhere(
  read: ReadonlyArray<Reflection>,
  sessions: ReadonlySet<string>
): ReadonlyArray<Typed> {
  return read
    .filter(
      (r): r is Typed => r.body.kind === "text" && !sessions.has(r.sessionId)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export const ELSEWHERE = {
  title: "Reflections on other sessions",
  /** Said in the sheet, over the lines. */
  why: "Written about a study session that isn't in this phone's list.",
  newest: (day: string): string => `The newest is from ${day}`,
} as const

/**
 * One reflection, as a line: a typed one quoted, the one-tap answers as
 * "Worth it: yes · Pace: right", a spoken one by its length. The session's
 * reflect panel lists its written ones by it too.
 */
export function reflectionLine(reflection: Reflection): string {
  const { body } = reflection
  if (body.kind === "answers") {
    return QUESTIONS.flatMap((question) => {
      const picked = body.answers[question.key]
      const label = question.options.find(([key]) => key === picked)?.[1]
      return label === undefined
        ? []
        : [`${question.label}: ${label.toLowerCase()}`]
    }).join(" · ")
  }
  if (body.kind === "text") return `"${body.text}"`
  return body.deletedAt === undefined
    ? READ_HERE.voice(lengthOf(body.durationMs))
    : READ_HERE.deleted
}
