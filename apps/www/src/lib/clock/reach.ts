/** How far Clock's pager reaches either side of today (CLK3): a week back, a week ahead. */
export const CLOCK_REACH = 6

/** A day offset from today the pager reaches, from a link; today otherwise. */
export function dayOffsetOf(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isInteger(n) && Math.abs(n) <= CLOCK_REACH ? n : 0
}
