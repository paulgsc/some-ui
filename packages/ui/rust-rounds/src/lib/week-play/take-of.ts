/**
 * What a take said in a week is for (C2551): the closed family of purposes
 * a week's take serves, read from its line, which is also its voice note's
 * `ref` on home (paulgsc/server `voice_repo::RustRef`). One union,
 * so a new purpose is a new member the compiler walks, never a pattern of
 * its own somewhere else. A line is its week, then the bundle's item
 * (`./points`, which alone writes and reads a ticket's, a point's and an
 * opening question's item); a paste's and a friction take's lines are no
 * bundle item, and only here.
 *
 * - **ticket:** the whole ticket answered, `<week>:<ticket>` (RR13); nothing
 *   records one since RR24, and one recorded before still counts.
 * - **point:** one speak-to point, a fork of a `/2` week, answered,
 *   `<week>:<ticket>:<n>` from 1 (RR24, #3248).
 * - **opening:** an answer to the essay's opening question `n`,
 *   `<week>:opening:<n>` (#3269, C736).
 * - **paste:** the note on an error pasted in the week, `<week>:PASTE:<at>`
 *   (`./paste`, paulgsc/server#727).
 * - **friction:** what's in the way at a step of a ticket,
 *   `<week>:<ticket>:<step>:friction` (RR33, #4055). Never an answer: home
 *   refuses a send whose answer names a take said for anything else, so a
 *   friction take is never scored, and the routine reads it from the week's
 *   record (RR34).
 * - **focus:** a goal said for the routine to fold into the week, on the
 *   week rather than a ticket, `<week>:FOCUS:<at>` (RR34, #4056, C2551),
 *   `at` the moment it was started. Never an answer, as friction is; the
 *   routine reads it from the week's record, or through an ask whose `ref`
 *   it is (`lib/focus`).
 * - **reading:** a reflection said on reading `n` of a ticket, from 1,
 *   `<week>:<ticket>:reading:<n>:<at>` (RR40, #4156, C2755), `at` the moment
 *   it was started, so each is its own. Never an answer, as friction is; the
 *   routine reads it from the week's record, or through an ask for a reply
 *   (`lib/replies`). Its ticket is always there: a
 *   line without one is no reflection (home reads it as a card's note).
 *
 * A ticket's id is capitals, digits and a dash (`QM-311`), and a week's
 * `2026-w46`, so neither holds a colon, `opening`, `PASTE` or `FOCUS`.
 */
import { TICKET_KEY } from "@rust-rounds/lib/formats/week"
import { assertNever } from "@some-ui/core-utils"

import { itemOf, openingItem, openingOf, pointItem } from "./points"

/** The steps of a ticket's flow a friction take can be said at (`lib/flow`'s, less the opening). */
export const FRICTION_STEPS = ["read", "academy", "voice"] as const

export type FrictionStep = (typeof FRICTION_STEPS)[number]

type TakeOf =
  | { readonly kind: "ticket"; readonly week: string; readonly ticket: string }
  | {
      readonly kind: "point"
      readonly week: string
      readonly ticket: string
      readonly point: number
    }
  | { readonly kind: "opening"; readonly week: string; readonly n: number }
  | { readonly kind: "paste"; readonly week: string; readonly at: string }
  | { readonly kind: "focus"; readonly week: string; readonly at: string }
  | {
      readonly kind: "friction"
      readonly week: string
      readonly ticket: string
      readonly step: FrictionStep
    }
  | {
      readonly kind: "reading"
      readonly week: string
      readonly ticket: string
      readonly n: number
      readonly at: string
    }

const PASTE = "PASTE"
const FOCUS = "FOCUS"
const FRICTION = "friction"

/** A reflection's item: its ticket, its reading's place and when it was started. */
const READING = /^([^:]+):reading:([1-9]\d?):(.+)$/

const frictionStepOf = (part: string): FrictionStep | null =>
  FRICTION_STEPS.find((step) => step === part) ?? null

/**
 * What a take of `week`'s bundle item answers: `<week>:<item>`, its voice
 * note's `ref` too.
 */
export const ticketLine = (week: string, item: string): string =>
  `${week}:${item}`

/** The line a take of `of` is said on: its voice note's `ref`. */
export function lineOf(of: TakeOf): string {
  switch (of.kind) {
    case "ticket": {
      return ticketLine(of.week, of.ticket)
    }
    case "point": {
      return ticketLine(of.week, pointItem(of.ticket, of.point))
    }
    case "opening": {
      return ticketLine(of.week, openingItem(of.n))
    }
    case "paste": {
      return ticketLine(of.week, `${PASTE}:${of.at}`)
    }
    case "focus": {
      return ticketLine(of.week, `${FOCUS}:${of.at}`)
    }
    case "friction": {
      return ticketLine(of.week, `${of.ticket}:${of.step}:${FRICTION}`)
    }
    case "reading": {
      return ticketLine(of.week, `${of.ticket}:reading:${of.n}:${of.at}`)
    }
    default: {
      return assertNever(of)
    }
  }
}

/** What a week's take on `line` is for; null for a line no week names. */
export function takeOf(line: string): TakeOf | null {
  const at = line.indexOf(":")
  if (at <= 0) return null
  const week = line.slice(0, at)
  const item = line.slice(at + 1)
  if (item.startsWith(`${PASTE}:`)) {
    const pasted = item.slice(PASTE.length + 1)
    return pasted === "" ? null : { kind: "paste", week, at: pasted }
  }
  if (item.startsWith(`${FOCUS}:`)) {
    const started = item.slice(FOCUS.length + 1)
    return started === "" ? null : { kind: "focus", week, at: started }
  }
  if (item.endsWith(`:${FRICTION}`)) {
    const [ticket, step, ...more] = item
      .slice(0, -(FRICTION.length + 1))
      .split(":")
    const said = frictionStepOf(step ?? "")
    return ticket === undefined ||
      !TICKET_KEY.test(ticket) ||
      said === null ||
      more.length > 0
      ? null
      : { kind: "friction", week, ticket, step: said }
  }
  const [, on, place, said] = READING.exec(item) ?? []
  if (on !== undefined && place !== undefined && said !== undefined)
    return TICKET_KEY.test(on)
      ? { kind: "reading", week, ticket: on, n: Number(place), at: said }
      : null
  const n = openingOf(item)
  if (n !== null) return { kind: "opening", week, n }
  const { ticket, point } = itemOf(item)
  if (!TICKET_KEY.test(ticket)) return null
  return point === null
    ? { kind: "ticket", week, ticket }
    : { kind: "point", week, ticket, point }
}

/**
 * Whether a take of `of` goes home as soon as it is said (`./said-takes`):
 * what's in the way at a step (RR33), a focus (RR34) and a reflection on a
 * reading (RR40), which no Send ever names as an answer.
 */
export function goesAtOnce(of: TakeOf): boolean {
  switch (of.kind) {
    case "friction":
    case "focus":
    case "reading": {
      return true
    }
    case "ticket":
    case "point":
    case "opening":
    case "paste": {
      return false
    }
    default: {
      return assertNever(of)
    }
  }
}

/** Whether a take under way on `answers` (a pattern's) is one that goes home as soon as it is said. */
export function isSaidAtOnceLine(answers: string | null): boolean {
  const of = answers === null ? null : takeOf(answers)
  return of !== null && goesAtOnce(of)
}

/**
 * Whether a take of `of` may go only to a home that serves this build: a
 * home older than the purpose refuses its `ref`, and a note refused is
 * never sent again (RR24's points, #3269's opening, RR33's friction, RR34's
 * focus, RR40's reflection). A
 * whole ticket's take and a paste's note go to any home.
 */
export function waitsOnServed(of: TakeOf): boolean {
  switch (of.kind) {
    case "point":
    case "opening":
    case "friction":
    case "focus":
    case "reading": {
      return true
    }
    case "ticket":
    case "paste": {
      return false
    }
    default: {
      return assertNever(of)
    }
  }
}
