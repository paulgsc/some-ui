/**
 * Turning the dial, its time face (C2134) and its rings of modes (C2207):
 * the phone's fourth gesture runtime (GES5, beside the pager's, the pull's
 * and the pinch's; #3845), so it is the one place this gesture's pointer code
 * lives. The face or ring it is attached to carries
 * `data-claims-pointer="both"`, so the pull and the pager leave a touch there
 * to it.
 *
 * - **One finger turns** the face: each move reports the minutes turned
 *   since the last (`onTurn`), clockwise later; letting go reports
 *   `onSettle`.
 * - **A touch that never moved past `SLOP_PX` is a tap**, at its angle
 *   (`onTap`), never a turn.
 *
 * It holds no time of its own: the dial's `step` keeps the hand and its
 * bounds.
 */
import type { Point } from "./model"
import { angleOf, minutesOf, turnBetween } from "./model"

/** How far a finger moves before a touch is a turn, not a tap. */
const SLOP_PX = 8

export type DialTurnHandlers = {
  readonly onTurn: (minutes: number) => void
  readonly onSettle: () => void
  readonly onTap: (angle: number) => void
}

/** Starts listening on `face`; returns what stops it. */
export function attachDialTurn(
  face: HTMLElement,
  handlers: DialTurnHandlers
): () => void {
  let down: { id: number; first: Point; angle: number; moved: boolean } | null =
    null
  const centre = (): Point => {
    const r = face.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  const pointOf = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY })

  const onDown = (e: PointerEvent): void => {
    if (down !== null) return
    const p = pointOf(e)
    down = {
      id: e.pointerId,
      first: p,
      angle: angleOf(centre(), p),
      moved: false,
    }
  }
  const onMove = (e: PointerEvent): void => {
    if (down?.id !== e.pointerId) return
    const p = pointOf(e)
    if (
      !down.moved &&
      Math.hypot(p.x - down.first.x, p.y - down.first.y) <= SLOP_PX
    )
      return
    down.moved = true
    const angle = angleOf(centre(), p)
    handlers.onTurn(minutesOf(turnBetween(down.angle, angle)))
    down.angle = angle
  }
  const onUp = (e: PointerEvent): void => {
    if (down?.id !== e.pointerId) return
    const was = down
    down = null
    if (was.moved) handlers.onSettle()
    else if (e.type === "pointerup") handlers.onTap(was.angle)
  }
  face.addEventListener("pointerdown", onDown)
  face.addEventListener("pointermove", onMove)
  face.addEventListener("pointerup", onUp)
  face.addEventListener("pointercancel", onUp)
  return (): void => {
    face.removeEventListener("pointerdown", onDown)
    face.removeEventListener("pointermove", onMove)
    face.removeEventListener("pointerup", onUp)
    face.removeEventListener("pointercancel", onUp)
  }
}
