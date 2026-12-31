/**
 * The work the owner's desk measured (RR43, paulgsc/some-ui#4660;
 * paulgsc/server#1866), as `GET /rust-work-spans?week=` lists it beside the
 * phone's spans.
 *
 * A stretch is work on one exercise with no pause over ten minutes, from an
 * opening or a run to the last run before the pause, as the desk's own log has it. It is whole when
 * it reaches home and never changes. How often its program ran is kept there
 * and not read here, since no screen shows it. `done` says a program the owner had
 * changed compiled and exited 0; `false` says only that this stretch had
 * none, so an exercise is shown as worked, or worked through, and never as
 * not done.
 */
import type { Week } from "@rust-rounds/lib/formats/week"
import { z } from "zod"

const DeskStretchSchema = z.object({
  id: z.string(),
  week: z.string(),
  ticket: z.string(),
  /** From 1, in its ticket's academy. */
  exercise: z.number().int().positive(),
  /** When it began, ISO. */
  at: z.string(),
  seconds: z.number().int().nonnegative(),
  done: z.boolean(),
})

export type DeskStretch = z.infer<typeof DeskStretchSchema>

/**
 * A week's stretches in home's answer. None from a home that lists none, or
 * from a list this build can't read: the spans beside it are still read.
 */
export const DeskListSchema = z.array(DeskStretchSchema).default([]).catch([])

/** A piece of time, in milliseconds since the epoch. */
export type Piece = { readonly from: number; readonly until: number }

/** Each stretch, in the order they began, with the part of it no earlier one covers. */
export function piecesOf(
  desk: ReadonlyArray<DeskStretch>
): ReadonlyArray<{ readonly of: DeskStretch; readonly piece: Piece }> {
  let covered = Number.NEGATIVE_INFINITY
  return desk
    .map((of) => ({ of, from: Date.parse(of.at) }))
    .filter(({ from }) => !Number.isNaN(from))
    .sort((a, b) => a.from - b.from || a.of.id.localeCompare(b.of.id))
    .map(({ of, from }) => {
      const end = from + of.seconds * 1000
      const piece = { from: Math.max(from, covered), until: end }
      covered = Math.max(covered, end)
      return { of, piece }
    })
}

/** The milliseconds of `span` that `pieces`, which don't overlap, cover. */
export function overlap(span: Piece, pieces: ReadonlyArray<Piece>): number {
  let covered = 0
  for (const { from, until } of pieces) {
    covered += Math.max(
      0,
      Math.min(span.until, until) - Math.max(span.from, from)
    )
  }
  return covered
}

/** What the desk measured of one exercise. */
export type DeskWork = {
  /** Its own time, each moment once, whatever else was open beside it. */
  readonly seconds: number
  /** Whether a program the owner had changed ran clean. */
  readonly isThrough: boolean
  /** The stretches `seconds` adds up, in the order they began (FG1). */
  readonly stretches: ReadonlyArray<DeskStretch>
}

/** What `desk` has of each exercise of `ticket` in `week`, by number from 1. */
export function deskWork(
  desk: ReadonlyArray<DeskStretch>,
  week: string,
  ticket: Week["tickets"][number]
): ReadonlyMap<number, DeskWork> {
  const work = new Map<number, DeskWork>()
  for (const [i] of ticket.academy.entries()) {
    const mine = desk.filter(
      (each) =>
        each.week === week &&
        each.ticket === ticket.id &&
        each.exercise === i + 1
    )
    if (mine.length === 0) continue
    const pieces = piecesOf(mine)
    const ms = pieces.reduce(
      (sum, { piece }) => sum + Math.max(0, piece.until - piece.from),
      0
    )
    work.set(i + 1, {
      seconds: Math.floor(ms / 1000),
      isThrough: mine.some(({ done }) => done),
      stretches: pieces.map(({ of }) => of),
    })
  }
  return work
}
