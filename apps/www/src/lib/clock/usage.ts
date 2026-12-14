/**
 * Where the owner's time on their phones went (Clock epic #3703, C2256):
 * the minutes each app was in front, from the stretches every phone read
 * (`Happened.phoneUse`, kept by the phones themselves; `./signals`), summed
 * over days. App names only, never what was done in them. Two phones used
 * at once count both. Pure.
 */
import type { Day, PhoneUse } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

/** How many days Over time's phone use sums: the last week, today included. */
export const USAGE_DAYS = 7

/** An app and its minutes in front. */
export type AppTotal = { readonly name: string; readonly minutes: number }

/**
 * Each app's minutes in front on days `from` to `until` (exclusive), the
 * most first (a tie by name), and all apps' together.
 */
export function usageTotals(
  use: ReadonlyArray<PhoneUse>,
  from: Day,
  until: Day
): { readonly apps: ReadonlyArray<AppTotal>; readonly minutes: number } {
  const by = new Map<string, number>()
  for (const stretch of use) {
    const day = dayOf(stretch.from)
    if (day < from || day >= until) continue
    for (const app of stretch.apps)
      by.set(app.name, (by.get(app.name) ?? 0) + app.minutes)
  }
  const apps = [...by]
    .map(([name, minutes]) => ({ name, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name))
  return { apps, minutes: apps.reduce((n, a) => n + a.minutes, 0) }
}
