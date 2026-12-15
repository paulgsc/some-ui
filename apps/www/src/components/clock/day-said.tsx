/**
 * Say your day (CLK9, #3712): a day said aloud for Clock, on a day that
 * isn't ahead. The take pattern's button records it (`lib/day-takes`, its
 * line the day's ISO date), the voice lane takes it home, and each take
 * said for the day opens Here's what I heard (`./heard-sheet`), which asks
 * home's reading through the runtime (`lib/clock/day-hearing-home`): the
 * waits are the runtime's, and this reads its snapshot and says what was
 * done. Phone-only, as Clock is.
 */
import type { JSX } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { Button, TakeList, toPage } from "@some-ui/shared"

import { phoneDayHearing } from "@/lib/clock/day-hearing-home"
import { saidAt } from "@/lib/clock/heard-day"
import { heardKept, keptRows, subscribeHeardKept } from "@/lib/clock/heard-kept"
import { timeOf, isoDateOf, minuteOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { phoneDayTakes } from "@/lib/day-takes"

import { HeardSheet } from "./heard-sheet"

const S = CLOCK_WORDS.said

export const DaySaid = ({
  day,
  onSaved,
}: {
  day: Day
  /** What the day says once rows are kept. */
  onSaved: (said: string) => void
}): JSX.Element => {
  const desk = phoneDayTakes()
  const { takes, full } = useSyncExternalStore(desk.subscribe, desk.getSnapshot)
  const runtime = phoneDayHearing()
  const hearings = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const marks = useSyncExternalStore(subscribeHeardKept, heardKept)
  const [open, setOpen] = useState<string | null>(null)
  const line = isoDateOf(day)
  // A take under way when the day turns or Clock closes is kept; one playing stops.
  useEffect(
    () => (): void => {
      if (desk.pattern.getSnapshot().answers === line) desk.pattern.leave()
    },
    [desk, line]
  )
  const said = takes
    .filter((t) => t.answers === line && t.standing === "current")
    .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1))
  const hear = (id: string, recordedAt: string): void => {
    runtime.hear(id, day, saidAt(recordedAt, day))
  }
  const opened = said.find((t) => t.id === open)
  return (
    <section aria-label={S.title} className="space-y-2">
      <h2 className="text-sm font-medium">{S.title}</h2>
      <p className="text-muted-foreground text-xs">{S.hint}</p>
      <TakeList
        fullPage="sendHome"
        pattern={desk.pattern}
        answers={line}
        takes={takes}
        label={S.say}
        full={full ? toPage(S.full, "sendHome") : undefined}
      />
      {said.map((t) => (
        <Button
          key={t.id}
          variant="outline"
          className="h-11 w-full justify-between"
          onClick={() => {
            setOpen(t.id)
            hear(t.id, t.recordedAt)
          }}
        >
          <span>{S.open(timeOf(minuteOf(new Date(t.recordedAt))))}</span>
          <span>›</span>
        </Button>
      ))}
      <HeardSheet
        take={opened === undefined ? null : opened.id}
        day={day}
        hearing={opened === undefined ? undefined : hearings.get(opened.id)}
        kept={opened === undefined ? new Set() : keptRows(marks, opened.id)}
        onAskAgain={() => {
          if (opened !== undefined) hear(opened.id, opened.recordedAt)
        }}
        onClose={() => setOpen(null)}
        onSaved={(line) => {
          setOpen(null)
          onSaved(line)
        }}
      />
    </section>
  )
}
