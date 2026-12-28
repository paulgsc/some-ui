/**
 * What becomes of a week's take a start brought back (KS1, `broughtBack`)
 * that no screen reaches any more (#4436, C3019): one of a week that is over,
 * whose screen nobody opens again, or the note on an error pasted whose draft
 * was lost. Each goes home, set aside if the owner never sent it
 * (`BundleTakes.drop`, C2929), so home keeps it and nothing there hears it.
 * One a send of its week names, or let go beside (`owed`), was sent: it goes
 * as it is.
 *
 * Asked once the desk has read what sits beside its audio, at the app's start
 * (www's `lib/rust-rounds`), of every week held. Nothing here deletes, and a
 * take whose owner can't be told keeps waiting:
 *
 * - an answer whose week isn't among those held, or is the one that opens
 *   now, whose own opening says what becomes of its takes (`./runtime`'s
 *   bundle); a paste's note goes by its paste, whatever is held of the week;
 * - the sends, the drafts or the pastes can't be read, or a copy of one moved
 *   aside because a build couldn't read it names the take or its paste: a
 *   later build may read it.
 *
 * One said to go home at once (`./take-of`'s `goesAtOnce`) goes from whichever
 * week opens next (`./said-takes`), so it is left alone here.
 */
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import type { KeyedStorage } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
import type { BundleTakes, PatternTake } from "@some-ui/voice-capture"

import { currentWeek } from "./runtime"
import { isClosed } from "./spec"
import { pasteStores, unreadNames, weekDrafts, weeksSent } from "./store"
import { takeOf } from "./take-of"

/** What becomes of one: it goes as sent, goes set aside, or keeps waiting. */
type Fate = "sent" | "aside" | "waits"

/** Whether the week `id` is over: closed, and not the one that opens now. */
function isOver(
  weeks: ReadonlyArray<HeldWeek>,
  id: string,
  now: number
): boolean {
  const week = weeks.find((each) => each.week.id === id)
  const open = currentWeek(weeks, now)
  return (
    week !== undefined &&
    open !== null &&
    Date.parse(week.week.opens) < Date.parse(open.week.opens) &&
    isClosed(week.week, new Date(now).toISOString())
  )
}

/** An answer's: whatever its week's sends say, once the week is over. */
function answerFate(
  storage: KeyedStorage | null,
  take: PatternTake,
  week: string
): Fate {
  const sends = weeksSent(storage).list()
  const draft = weekDrafts(storage, week).read()
  if (sends === null || draft === undefined) return "waits"
  const named = sends
    .filter((sent) => sent.week === week)
    .flatMap(({ answers, opening = [] }) => [...answers, ...opening])
  if (
    named.some((each) => each.take === take.id) ||
    draft?.owed?.includes(take.id) === true
  )
    return "sent"
  return unreadNames(storage, take.id) ? "waits" : "aside"
}

/** A pasted error's note: its paste kept, still being written, or lost. */
function pasteFate(
  storage: KeyedStorage | null,
  take: PatternTake,
  { week, at }: { readonly week: string; readonly at: string },
  over: boolean
): Fate {
  const { draft, pastes } = pasteStores(storage)
  if (!pastes.readable() || !draft.readable()) return "waits"
  const kept = pastes
    .list()
    .find((paste) => paste.week === week && paste.at === at)
  if (kept !== undefined) return kept.note === take.id ? "sent" : "aside"
  if (!over && draft.read(week)?.at === at) return "waits"
  return unreadNames(storage, at) ? "waits" : "aside"
}

function fateOf(
  storage: KeyedStorage | null,
  weeks: ReadonlyArray<HeldWeek>,
  take: PatternTake,
  now: number
): Fate {
  const of = takeOf(take.answers)
  if (of === null) return "waits"
  const over = isOver(weeks, of.week, now)
  switch (of.kind) {
    case "ticket":
    case "point":
    case "opening": {
      return over ? answerFate(storage, take, of.week) : "waits"
    }
    case "paste": {
      return pasteFate(storage, take, of, over)
    }
    case "friction":
    case "focus":
    case "reading": {
      return "waits"
    }
    default: {
      return assertNever(of)
    }
  }
}

/** Lets each such take on the week's desk go home, as its fate says. */
export function settleFoundAgain(
  takes: BundleTakes,
  weeks: ReadonlyArray<HeldWeek>,
  storage: KeyedStorage | null,
  now: number
): void {
  // One replaced since is the owner's draft, which its own week clears up.
  const back = takes.takes
    .getSnapshot()
    .filter(
      (take) =>
        take.waits === true &&
        take.broughtBack === true &&
        take.standing !== "earlier"
    )
  if (back.length === 0) return
  const going = (fate: Fate): ReadonlyArray<string> =>
    back
      .filter((take) => fateOf(storage, weeks, take, now) === fate)
      .map(({ id }) => id)
  const sent = going("sent")
  const aside = going("aside")
  // Ignored when not stored, either: asked again at the next start.
  if (sent.length > 0) takes.release(sent)
  if (aside.length > 0) takes.drop(aside)
}
