/**
 * The weeks of the work tracker's spans, and the work the owner's desk
 * measured (RR43), as home last gave them (HS8, #4277;
 * `./kinds`' `workSpans`, `COPIES.workWeeks`), kept so a week's time says
 * the same away from home and after a restart.
 *
 * - **Read with the weeks, or after a send** (`./rust-spans`), never by an ask of its
 *   own: each week home gives whole takes the place of what was kept of it.
 * - **Under the pairing it was read under.** Another home's weeks are never
 *   shown, nor any while the phone still reads which home it has.
 * - **Past its bytes the week home gave longest ago goes** from what is
 *   kept, never from the open page. Of one run's weeks the first asked for,
 *   the open week, goes last. Home still holds each, and this phone's own
 *   record holds the spans it made (`workSpans`).
 * - **Which span is open is not kept.** Home may have heard it stopped since.
 */
import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import { isRecord, onJson, openKept, writeKept } from "@some-ui/core-utils"
import type { HomeWork } from "@some-ui/rust-rounds"
import { HomeWorkSchema } from "@some-ui/rust-rounds"

import { COPIES } from "./copy-keys"
import type { Pairing } from "./model"

const { key: KEY, bytes: MAX } = COPIES.workWeeks

/** A week as home last gave it. */
type WeekWork = HomeWork & { readonly week: string }

type Kept = {
  /** The pairing the weeks were read under; null before any. */
  readonly pairing: string | null
  /** The week home gave longest ago first. */
  readonly weeks: ReadonlyArray<WeekWork>
}

const NOTHING: Kept = { pairing: null, weeks: [] }
const NO_WORK: HomeWork = { spans: [], desk: [] }

const read = onJson((value): Salvaged<Kept> | null => {
  if (!isRecord(value) || !Array.isArray(value.weeks)) return null
  const { pairing, weeks: held } = value
  const weeks = held.flatMap((each: unknown) => {
    const week = HomeWorkSchema.safeParse(each)
    return week.success ? [week.data] : []
  })
  return {
    value: { pairing: typeof pairing === "string" ? pairing : null, weeks },
    whole: weeks.length === held.length,
  }
})

/** What was last read of `of`, and all home gave since: what the page shows. */
let copy: { readonly of: KeyedStorage | null; readonly kept: Kept } | null =
  null

function keptIn(storage: KeyedStorage | null): Kept {
  if (copy?.of !== storage)
    copy = { of: storage, kept: openKept(storage, KEY, read, NOTHING).value }
  return copy.kept
}

/**
 * Keeps each of `weeks`, the most wanted first, as home just gave it to the
 * phone paired as `pairing`.
 */
export function keepHomeWeeks(
  storage: KeyedStorage | null,
  pairing: string,
  weeks: Readonly<Record<string, HomeWork>>
): void {
  const given = Object.entries(weeks)
    .map(([week, work]) => ({ week, ...work }))
    .reverse()
  if (given.length === 0) return
  const was = keptIn(storage)
  const others = was.pairing === pairing ? was.weeks : []
  const next: Kept = {
    pairing,
    weeks: [
      ...others.filter(({ week }) => !Object.hasOwn(weeks, week)),
      ...given,
    ],
  }
  let fits = next
  const isOver = (): boolean => JSON.stringify(fits).length > MAX
  while (isOver() && fits.weeks.length > 1)
    fits = { pairing, weeks: fits.weeks.slice(1) }
  // One week past it by itself lets the desk's work go before the spans.
  if (isOver())
    fits = { pairing, weeks: fits.weeks.map((of) => ({ ...of, desk: [] })) }
  if (isOver()) fits = { pairing, weeks: [] }
  writeKept(storage, KEY, fits, read)
  copy = { of: storage, kept: next }
}

/** Week `week`'s work as home last gave it under `pairing`; none when it hasn't. */
export function homeWeekIn(
  storage: KeyedStorage | null,
  pairing: Pairing,
  week: string
): HomeWork {
  if (pairing.kind !== "paired") return NO_WORK
  const kept = keptIn(storage)
  if (kept.pairing !== pairing.id) return NO_WORK
  return kept.weeks.find((each) => each.week === week) ?? NO_WORK
}
