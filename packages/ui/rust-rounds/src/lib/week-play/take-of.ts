/**
 * What a take said in a week is for (C2551): the closed family of purposes
 * a week's take serves, read from its line, which is also its voice note's
 * `ref` on home (paulgsc/server `voice_repo::is_rust_round_ref`). One union,
 * so a new purpose is a new member the compiler walks, never a pattern of
 * its own somewhere else.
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
 *
 * A ticket's id is capitals, digits and a dash (`QM-311`), and a week's
 * `2026-w46`, so neither holds a colon, `opening` or `PASTE`.
 */
import { assertNever } from "@some-ui/core-utils"

/** The steps of a ticket's flow a friction take can be said at (`lib/flow`'s, less the opening). */
export const FRICTION_STEPS = ["read", "academy", "voice"] as const

export type FrictionStep = (typeof FRICTION_STEPS)[number]

export type TakeOf =
  | { readonly kind: "ticket"; readonly week: string; readonly ticket: string }
  | {
      readonly kind: "point"
      readonly week: string
      readonly ticket: string
      readonly point: number
    }
  | { readonly kind: "opening"; readonly week: string; readonly n: number }
  | { readonly kind: "paste"; readonly week: string; readonly at: string }
  | {
      readonly kind: "friction"
      readonly week: string
      readonly ticket: string
      readonly step: FrictionStep
    }

const OPENING = "opening"
const PASTE = "PASTE"
const FRICTION = "friction"

const frictionStepOf = (part: string): FrictionStep | null =>
  FRICTION_STEPS.find((step) => step === part) ?? null

/** A point's place, 1 to 99 with no leading zero, as home reads one. */
const placeOf = (part: string): number | null =>
  /^[1-9]\d?$/.test(part) ? Number(part) : null

/** The line a take of `of` is said on: its voice note's `ref`. */
export function lineOf(of: TakeOf): string {
  switch (of.kind) {
    case "ticket": {
      return `${of.week}:${of.ticket}`
    }
    case "point": {
      return `${of.week}:${of.ticket}:${of.point}`
    }
    case "opening": {
      return `${of.week}:${OPENING}:${of.n}`
    }
    case "paste": {
      return `${of.week}:${PASTE}:${of.at}`
    }
    case "friction": {
      return `${of.week}:${of.ticket}:${of.step}:${FRICTION}`
    }
    default: {
      return assertNever(of)
    }
  }
}

/** What a week's take on `line` is for; null for a line no week names. */
export function takeOf(line: string): TakeOf | null {
  const [week, second, ...rest] = line.split(":")
  if (week === undefined || week === "" || second === undefined) return null
  if (second === "") return null
  if (second === PASTE) {
    return rest.length === 0
      ? null
      : { kind: "paste", week, at: rest.join(":") }
  }
  if (second === OPENING) {
    const n = rest.length === 1 ? placeOf(rest[0] ?? "") : null
    return n === null ? null : { kind: "opening", week, n }
  }
  const [third, fourth, ...more] = rest
  if (third === undefined) return { kind: "ticket", week, ticket: second }
  if (fourth === undefined) {
    const point = placeOf(third)
    return point === null
      ? null
      : { kind: "point", week, ticket: second, point }
  }
  const step = frictionStepOf(third)
  return more.length === 0 && fourth === FRICTION && step !== null
    ? { kind: "friction", week, ticket: second, step }
    : null
}

/**
 * Whether a take of `of` may go only to a home that serves this build: a
 * home older than the purpose refuses its `ref`, and a note refused is
 * never sent again (RR24's points, #3269's opening, RR33's friction). A
 * whole ticket's take and a paste's note go to any home.
 */
export function waitsOnServed(of: TakeOf): boolean {
  switch (of.kind) {
    case "point":
    case "opening":
    case "friction": {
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
