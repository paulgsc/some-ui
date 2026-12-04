/**
 * Zoom on a surface held in the hand: how far in, and where it sits. Pure:
 * the gesture's runtime (`./runtime`) and the screen's buttons both step it.
 *
 * - **Never smaller than the surface**: the scale is held between 1 and
 *   `MAX_SCALE`, and at 1 it sits where it started.
 * - **Never off its frame**: the content may move only as far as it is
 *   larger than its box, so no empty edge shows.
 */
export type Zoom = {
  readonly scale: number
  /** How far the content has moved from centre, in pixels of the box. */
  readonly x: number
  readonly y: number
}

export type Box = { readonly width: number; readonly height: number }

export const MAX_SCALE = 4

export const UNZOOMED: Zoom = { scale: 1, x: 0, y: 0 }

const within = (value: number, bound: number): number =>
  Math.min(bound, Math.max(-bound, value))

/** `zoom` held to its bounds in `box`. */
export function held(zoom: Zoom, box: Box): Zoom {
  const scale = Math.min(MAX_SCALE, Math.max(1, zoom.scale))
  if (scale === 1) return UNZOOMED
  return {
    scale,
    x: within(zoom.x, ((scale - 1) * box.width) / 2),
    y: within(zoom.y, ((scale - 1) * box.height) / 2),
  }
}

/** Two fingers that started `from` apart are now `to` apart. */
export const pinched = (
  start: Zoom,
  from: number,
  to: number,
  box: Box
): Zoom =>
  from > 0 ? held({ ...start, scale: (start.scale * to) / from }, box) : start

/** One finger moved by `dx`, `dy` since `start`. */
export const panned = (start: Zoom, dx: number, dy: number, box: Box): Zoom =>
  held({ ...start, x: start.x + dx, y: start.y + dy }, box)

/** A button's step in or out, about the centre. */
export const stepped = (zoom: Zoom, by: number, box: Box): Zoom =>
  held({ ...zoom, scale: zoom.scale + by }, box)

/** The CSS transform that shows `zoom`. */
export const transformOf = (zoom: Zoom): string =>
  `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`
