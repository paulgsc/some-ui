/**
 * Pinch to zoom, and one finger to move what is zoomed: the phone's third
 * gesture runtime (GES5, beside the pager's and the pull's; C1673), so it is
 * the one place this gesture's pointer code lives. The surface it is attached
 * to carries `data-claims-pointer="both"`, so the pull and the pager leave a
 * touch there to it.
 *
 * - **Two fingers pinch** from the zoom they started at; **one finger moves**
 *   the content once it is zoomed in. Neither runs at 1x with one finger, so
 *   a tap stays a tap.
 * - **A gesture is not a tap**: once fingers moved past `SLOP_PX`, the click
 *   that ends it is stopped before the surface's own handler sees it.
 */
import { createListeners } from "@some-ui/core-utils"

import type { Box, Zoom } from "./model"
import { panned, pinched, stepped, UNZOOMED } from "./model"

/** How far fingers move before a touch counts as a gesture, not a tap. */
const SLOP_PX = 8

export type PinchZoom = {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => Zoom
  /** A button's step in (positive) or out. */
  readonly step: (by: number) => void
  readonly reset: () => void
  /** Starts listening on `surface`; returns what stops it. */
  readonly attach: (surface: HTMLElement) => () => void
}

type Point = { readonly x: number; readonly y: number }

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

export function createPinchZoom(): PinchZoom {
  const listeners = createListeners()
  let zoom: Zoom = UNZOOMED
  let box: Box = { width: 0, height: 0 }
  const set = (next: Zoom): void => {
    if (next === zoom) return
    zoom = next
    listeners.notify()
  }

  return {
    subscribe: listeners.add,
    getSnapshot: () => zoom,
    step: (by): void => set(stepped(zoom, by, box)),
    reset: (): void => set(UNZOOMED),
    attach: (surface): (() => void) => {
      const down = new Map<number, Point>()
      let start: { zoom: Zoom; points: ReadonlyArray<Point> } | null = null
      let moved = false
      const measure = (): void => {
        box = { width: surface.clientWidth, height: surface.clientHeight }
      }
      const begin = (): void => {
        start = { zoom, points: [...down.values()] }
      }
      const onDown = (event: PointerEvent): void => {
        measure()
        if (down.size === 0) moved = false
        down.set(event.pointerId, { x: event.clientX, y: event.clientY })
        begin()
      }
      const onMove = (event: PointerEvent): void => {
        if (!down.has(event.pointerId) || start === null) return
        down.set(event.pointerId, { x: event.clientX, y: event.clientY })
        const now = [...down.values()]
        const was = start.points
        const [a, b] = now
        const [a0, b0] = was
        if (now.length >= 2 && was.length >= 2) {
          if (Math.abs(apart(a, b) - apart(a0, b0)) > SLOP_PX) moved = true
          set(pinched(start.zoom, apart(a0, b0), apart(a, b), box))
        } else if (
          now.length === 1 &&
          was.length >= 1 &&
          start.zoom.scale > 1
        ) {
          if (apart(a, a0) > SLOP_PX) moved = true
          set(panned(start.zoom, a.x - a0.x, a.y - a0.y, box))
        }
      }
      const onUp = (event: PointerEvent): void => {
        down.delete(event.pointerId)
        // The fingers left go on from where the zoom stands now.
        begin()
      }
      const onClick = (event: MouseEvent): void => {
        if (!moved) return
        moved = false
        event.stopPropagation()
        event.preventDefault()
      }
      surface.addEventListener("pointerdown", onDown)
      surface.addEventListener("pointermove", onMove)
      surface.addEventListener("pointerup", onUp)
      surface.addEventListener("pointercancel", onUp)
      surface.addEventListener("click", onClick, { capture: true })
      return (): void => {
        surface.removeEventListener("pointerdown", onDown)
        surface.removeEventListener("pointermove", onMove)
        surface.removeEventListener("pointerup", onUp)
        surface.removeEventListener("pointercancel", onUp)
        surface.removeEventListener("click", onClick, { capture: true })
      }
    },
  }
}
