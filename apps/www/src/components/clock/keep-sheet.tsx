/**
 * Keep this? (#3845, C2137): what the slide is about to keep, to agree to.
 * Started is editable; Ended is grey "still going" until tapped, which makes
 * the window a closed one. Each kept stretch the window covers is named, with
 * the choices `lib/clock/dial-kept` gives. Nothing is kept until Keep it, and
 * a refusal keeps the window as it was, with a Notice saying why.
 */
import type { JSX } from "react"
import { useState } from "react"
import { cn } from "@some-ui/core-utils"
import {
  Button,
  Label,
  Notice,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"

import { inBounds } from "@/lib/clock/dial"
import type { Kept } from "@/lib/clock/dial-kept"
import { mayTake, meets, startAfter } from "@/lib/clock/dial-kept"
import type { Task } from "@/lib/clock/modes"
import { placeOf } from "@/lib/clock/modes"
import type { SensedSpan } from "@/lib/clock/sensors"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { whatOf } from "./dial-face"
import { ModeGlyph } from "./glyphs"
import { TimeSelect } from "./time-select"

const W = CLOCK_WORDS.dial

export type Keeping = {
  readonly task: Task
  readonly from: Minute
  readonly until?: Minute
}

export const KeepSheet = ({
  night,
  sensed,
  initial,
  kept,
  now,
  onCancel,
  onKeep,
}: {
  /** The session theme it is drawn in, as the dial is. */
  night: SessionThemeId
  /** The stretches each place was sensed in (C2133, C2240). */
  sensed: ReadonlyArray<SensedSpan>
  /** The window as the dial left it; read once, then edited here. Null: closed. */
  initial: Keeping | null
  kept: ReadonlyArray<Kept>
  now: Minute
  onCancel: () => void
  /** Keeps it; says why not, or null once kept. */
  onKeep: (keeping: Keeping) => string | null
}): JSX.Element => {
  const themed = sessionThemeProps(night)
  return (
    <Sheet
      open={initial !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <SheetContent
        side="bottom"
        data-scroll-intent
        data-theme={themed["data-theme"]}
        style={themed.style}
        className={cn(
          themed.className,
          // scroll-intent: one ask read top to bottom; a long list of what it covers passes the sheet's height
          "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        )}
      >
        <SheetHeader className="px-0 text-left">
          <SheetTitle className="text-xl">{W.keepTitle}</SheetTitle>
        </SheetHeader>
        {initial !== null && (
          <Draft
            key={`${initial.task} ${String(initial.from)} ${String(initial.until)}`}
            initialKeeping={initial}
            sensed={sensed}
            kept={kept}
            now={now}
            onCancel={onCancel}
            onKeep={onKeep}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

/** A time as the warning says it: with "yesterday" when it isn't today. */
const whenOf = (m: Minute, today: number): string =>
  dayOf(m) < today
    ? `${CLOCK_WORDS.day.yesterday.toLowerCase()} ${timeOf(m)}`
    : timeOf(m)

const Draft = ({
  initialKeeping,
  sensed,
  kept,
  now,
  onCancel,
  onKeep,
}: {
  /** The window to edit, read once: the sheet is keyed by it. */
  initialKeeping: Keeping
  sensed: ReadonlyArray<SensedSpan>
  kept: ReadonlyArray<Kept>
  now: Minute
  onCancel: () => void
  onKeep: (keeping: Keeping) => string | null
}): JSX.Element => {
  const [draft, setDraft] = useState<Keeping>(initialKeeping)
  const [refused, setRefused] = useState<string | null>(null)
  /** The stretch the owner said to keep over anyway: a different one warns again. */
  const [anyway, setAnyway] = useState<SensedSpan | null>(null)
  const end = draft.until ?? now
  const covered = meets(kept, draft.from, end)
  const takes = covered.filter(mayTake)
  const stays = covered.filter((k) => !mayTake(k))
  const after = takes.length === 0 ? null : startAfter(kept, draft.from, end)
  const today = dayOf(now)
  // A window at one place over a stretch another was sensed in: the phone
  // says where it sensed the owner then, and the owner may keep it anyway,
  // since a short trip out between two of home's answers falls inside a
  // stretch (C2133), and a sensor can be wrong (C2240).
  const over = sensed.filter((s) => s.from < end && s.until > draft.from)
  const own = over.filter((s) => s.place === placeOf(draft.task))
  // A stretch elsewhere that a stretch at the window's own place overlaps
  // (the car on the driveway, home's network still answering) is no warning.
  const there = over.find(
    (s) =>
      s.place !== placeOf(draft.task) &&
      !own.some((o) => o.from < s.until && o.until > s.from)
  )
  // A stretch is known by its place and start: its end grows as it is sensed.
  const warned =
    there !== undefined &&
    (there.from !== anyway?.from || there.place !== anyway.place)
  const inside =
    inBounds(draft.from, now) &&
    (draft.until === undefined ||
      (draft.until > draft.from && inBounds(draft.until, now)))
  const valid = inside && !warned
  return (
    <div className="space-y-4">
      {refused !== null && (
        <Notice tone="danger" onDismiss={() => setRefused(null)}>
          {refused}
        </Notice>
      )}
      <div className="flex items-center gap-3">
        <ModeGlyph mode={draft.task} placed className="size-10" />
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">{W.mode(draft.task)}</span>
          <span className="text-muted-foreground text-xs">
            {W.above(draft.task)}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="dial-from">{W.started}</Label>
          <TimeSelect
            id="dial-from"
            value={draft.from}
            day={today}
            upTo={now}
            back={DAY}
            onPick={(from) => setDraft({ ...draft, from })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="dial-until">{W.ended}</Label>
          {draft.until === undefined ? (
            <Button
              id="dial-until"
              variant="outline"
              className="text-muted-foreground h-11 w-full justify-start"
              onClick={() => setDraft({ ...draft, until: now })}
            >
              {W.stillGoing}
            </Button>
          ) : (
            <>
              <TimeSelect
                id="dial-until"
                value={draft.until}
                day={today}
                upTo={now}
                back={DAY}
                onPick={(until) => setDraft({ ...draft, until })}
              />
              <Button
                variant="ghost"
                className="h-11 w-full"
                onClick={() => setDraft({ task: draft.task, from: draft.from })}
              >
                {W.stillGoing}
              </Button>
            </>
          )}
        </div>
      </div>
      {covered.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">{W.meets}</h3>
          <ul className="space-y-1 text-sm">
            {takes.map((k) => (
              <li key={k.from}>
                {whatOf(k)} · {timeOf(k.from)}–{timeOf(k.until)}
              </li>
            ))}
            {stays.map((k) => (
              <li key={k.from} className="text-muted-foreground">
                {W.appStays(whatOf(k), timeOf(k.from), timeOf(k.until))}
              </li>
            ))}
          </ul>
          {takes.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-xs">{W.take}</p>
              <Button
                variant="outline"
                className="h-auto min-h-11 whitespace-normal"
                disabled={after === null || after === draft.from}
                onClick={() => {
                  if (after !== null) setDraft({ ...draft, from: after })
                }}
              >
                {W.after}
              </Button>
            </div>
          )}
        </section>
      )}
      <div className="text-muted-foreground flex min-h-10 items-center justify-between gap-2 text-sm">
        <span className="min-w-0">
          {!inside
            ? W.invalid
            : !warned
              ? null
              : W.sensedThen(
                  there.place,
                  whenOf(there.from, today),
                  whenOf(there.until, today)
                )}
        </span>
        {inside && warned && (
          <Button
            variant="ghost"
            className="h-10 shrink-0"
            onClick={() => setAnyway(there)}
          >
            {W.anyway}
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="h-11 min-w-0 flex-1"
          onClick={onCancel}
        >
          {W.cancel}
        </Button>
        <Button
          className="h-11 min-w-0 flex-1"
          disabled={!valid}
          onClick={() => setRefused(onKeep(draft))}
        >
          {W.agree}
        </Button>
      </div>
    </div>
  )
}
