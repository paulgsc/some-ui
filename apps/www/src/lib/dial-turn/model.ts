/**
 * The dial's turn as numbers (#3845, C2134): where a finger is on the face
 * as an angle, clockwise from twelve o'clock; how far it turned between two
 * readings, never more than half a turn (so crossing twelve is a small step,
 * not a whole turn back); and the twelve hours a face shows. Pure; the
 * pointer code is `./runtime`'s alone.
 */

const TAU = 2 * Math.PI

/** One turn of the face, in minutes: twelve hours. */
export const FACE_MINUTES = 720

export type Point = { readonly x: number; readonly y: number }

/** The angle of `p` about `centre`, clockwise from twelve o'clock, in [0, 2π). */
export function angleOf(centre: Point, p: Point): number {
  const a = Math.atan2(p.x - centre.x, centre.y - p.y)
  return a < 0 ? a + TAU : a
}

/** The turn from `from` to `to`, the short way: in (-π, π]. */
export function turnBetween(from: number, to: number): number {
  let d = (to - from) % TAU
  if (d <= -Math.PI) d += TAU
  if (d > Math.PI) d -= TAU
  return d
}

/** A turn as minutes on the face: clockwise is later. */
export const minutesOf = (turn: number): number => (turn / TAU) * FACE_MINUTES

/** Where minute `m` stands on the face, as an angle. */
export const angleAt = (m: number): number =>
  ((((m % FACE_MINUTES) + FACE_MINUTES) % FACE_MINUTES) / FACE_MINUTES) * TAU

/**
 * The twelve hours the face shows while its hand is at `hand`: the stretch
 * ending at now that holds the hand, or the one twelve hours before it, and
 * so on back. Its first minute.
 */
export function bandStart(hand: number, now: number): number {
  const back = Math.max(0, Math.floor((now - hand) / FACE_MINUTES))
  return now - (back + 1) * FACE_MINUTES
}

/** The minute at `angle` within the band starting at `start`. */
export function minuteAt(angle: number, start: number): number {
  const target = (angle / TAU) * FACE_MINUTES
  const at = (((target - start) % FACE_MINUTES) + FACE_MINUTES) % FACE_MINUTES
  return start + at
}
