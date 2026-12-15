/**
 * Here's what I heard (CLK9, #3712): the rows home read from a day said
 * aloud, each a line to tick, and what home left unread ("I didn't catch").
 * Nothing is kept unless it is ticked, and a line missing a piece (a start,
 * an end, which practice) is kept only once the owner gives it: the piece is
 * never filled from a guess (C1865). Keep keeps the ticked lines in order,
 * as Fill in does; a line kept leaves the list for good (`./heard-kept`), and
 * a refusal leaves the rest as given, with a Notice saying why.
 */
import type { JSX } from "react"
import { useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import {
  Button,
  Chip,
  Label,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"

import type { DayHearing } from "@/lib/clock/day-hearing"
import type { Draft, Offer } from "@/lib/clock/heard-day"
import { notReady, readyOf } from "@/lib/clock/heard-day"
import { markKept } from "@/lib/clock/heard-kept"
import { keepHeard } from "@/lib/clock/keeping"
import { timeOf } from "@/lib/clock/time"
import type { Day, Minute } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ClockNotice } from "@/components/clock/clock-notice"
import { EVENING, SHIFT_BACK, TimeSelect } from "./time-select"

const W = CLOCK_WORDS
const S = CLOCK_WORDS.said

type Row = { readonly offer: Offer; readonly ticked: boolean }

/** What a line says, its missing pieces said as such. */
function lineOf(draft: Draft): string {
  const at = (m: Minute | null): string | null =>
    m === null ? null : timeOf(m)
  switch (draft.k) {
    case "span": {
      return S.span(W.kind(draft.kind), at(draft.from), at(draft.until))
    }
    case "practice": {
      const what =
        draft.practice === null
          ? W.kind("practice")
          : W.practice(draft.practice)
      return draft.minutes === null
        ? S.span(what, at(draft.from), at(draft.until))
        : S.minutes(what, draft.minutes)
    }
    case "shift": {
      return S.shift(timeOf(draft.span.from), timeOf(draft.span.until))
    }
    case "now": {
      const what =
        draft.kind === "practice"
          ? draft.practice === null
            ? W.kind("practice")
            : W.practice(draft.practice)
          : W.kind(draft.kind)
      return S.now(what, timeOf(draft.from))
    }
    default: {
      return assertNever(draft)
    }
  }
}

/** A start or end the owner gives: a button until tapped, then a time. */
const Piece = ({
  id,
  label,
  value,
  fallback,
  day,
  back,
  upTo = (day + 1) * DAY,
  onPick,
}: {
  id: string
  label: string
  value: Minute | null
  /** Where the picker starts once the owner opens it. */
  fallback: Minute
  day: Day
  back: number
  /** The last time offered: the day's end, unless the piece may run past it. */
  upTo?: Minute
  onPick: (m: Minute) => void
}): JSX.Element =>
  value === null ? (
    <Button
      variant="outline"
      className="h-11 w-full"
      onClick={() => onPick(fallback)}
    >
      {label}
    </Button>
  ) : (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <TimeSelect
        id={id}
        value={value}
        day={day}
        upTo={upTo}
        back={back}
        onPick={onPick}
      />
    </div>
  )

/**
 * The pieces the owner gives a draft: each one home didn't give (a start, an
 * end, which practice), and both times again when they are all given but
 * end at or before they start, so no line is left with nothing to give.
 */
const Pieces = ({
  id,
  draft,
  day,
  given,
  order,
  onDraft,
}: {
  id: string
  draft: Draft
  day: Day
  /** The draft as home read it: its own pieces are shown, never asked. */
  given: Draft
  /** Its times are all given and out of order. */
  order: boolean
  onDraft: (next: Draft) => void
}): JSX.Element | null => {
  const noon = day * DAY + 12 * 60
  if (draft.k === "shift") {
    // Shown while out of order, and once changed, so the pickers stay while used.
    const changed =
      given.k === "shift" &&
      (given.span.from !== draft.span.from ||
        given.span.until !== draft.span.until)
    if (!order && !changed) return null
    const { span } = draft
    return (
      <div className="grid grid-cols-2 gap-3">
        <Piece
          id={`${id}-from`}
          label={S.from}
          value={span.from}
          fallback={span.from}
          day={day}
          back={SHIFT_BACK}
          onPick={(from) => onDraft({ ...draft, span: { ...span, from } })}
        />
        <Piece
          id={`${id}-until`}
          label={S.until}
          value={span.until}
          fallback={span.until}
          day={day}
          back={0}
          // A shift may end the next morning, as Facts' shift sheet offers.
          upTo={(day + 1) * DAY + DAY / 2}
          onPick={(until) => onDraft({ ...draft, span: { ...span, until } })}
        />
      </div>
    )
  }
  const asksPractice =
    (draft.k === "practice" ||
      (draft.k === "now" && draft.kind === "practice")) &&
    "practice" in given &&
    given.practice === null
  const timed = draft.k === "span" || draft.k === "practice" ? draft : null
  const givenTimed = given.k === "span" || given.k === "practice" ? given : null
  const byMinutes = timed?.k === "practice" && timed.minutes !== null
  // A time home didn't give, or one shown to put right, stays shown once changed.
  const asksFrom =
    givenTimed !== null &&
    timed !== null &&
    (order || givenTimed.from === null || timed.from !== givenTimed.from)
  const asksUntil =
    givenTimed !== null &&
    timed !== null &&
    !byMinutes &&
    (order || givenTimed.until === null || timed.until !== givenTimed.until)
  return (
    <div className="space-y-2">
      {asksPractice && (
        <div className="space-y-1">
          <Label>{S.which}</Label>
          <div className="flex flex-wrap gap-2">
            {W.practices.map((p) => (
              <Chip
                key={p}
                picked={"practice" in draft && draft.practice === p}
                onTap={() => onDraft({ ...draft, practice: p })}
              >
                {W.practice(p)}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {timed !== null && (asksFrom || asksUntil) && (
        <div className="grid grid-cols-2 gap-3">
          {asksFrom && (
            <Piece
              id={`${id}-from`}
              label={S.from}
              value={timed.from}
              fallback={(timed.until ?? noon) - 60}
              day={day}
              back={EVENING}
              onPick={(from) => onDraft({ ...timed, from })}
            />
          )}
          {asksUntil && (
            <Piece
              id={`${id}-until`}
              label={S.until}
              value={timed.until}
              fallback={(timed.from ?? noon) + 60}
              day={day}
              back={EVENING}
              onPick={(until) => onDraft({ ...timed, until })}
            />
          )}
        </div>
      )}
    </div>
  )
}

const Lines = ({
  take,
  day,
  initialOffers,
  unread,
  initialKept,
  onClose,
  onSaved,
}: {
  take: string
  day: Day
  /** Home's rows when the sheet opened: read once, then the owner's to tick and give. */
  initialOffers: ReadonlyArray<Offer>
  unread: ReadonlyArray<string>
  /** Home's ids of the rows already kept from this take, when it opened. */
  initialKept: ReadonlySet<string>
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [rows, setRows] = useState<ReadonlyArray<Row>>(() =>
    initialOffers
      .filter((o) => !initialKept.has(o.id))
      .map((offer) => ({ offer, ticked: false }))
  )
  const [refused, setRefused] = useState<string | null>(null)
  const set = (i: number, next: Partial<Row>): void =>
    setRows((now) => now.map((r, j) => (j === i ? { ...r, ...next } : r)))

  const save = (): void => {
    let saved = 0
    let unsaved = 0
    const left: Array<Row> = []
    let stopped: string | null = null
    for (const row of rows) {
      if (stopped !== null || !row.ticked) {
        left.push(row)
        continue
      }
      const ready = readyOf(row.offer)
      if (ready === null) {
        unsaved += 1
        left.push(row)
        continue
      }
      const done = keepHeard(ready)
      if (done === "kept") {
        markKept(take, row.offer.id)
        saved += 1
      } else {
        stopped = W.notKept(done)
        left.push(row)
      }
    }
    if (stopped !== null || unsaved > 0) {
      setRows(left)
      setRefused(stopped ?? S.unsaved(saved, unsaved))
      return
    }
    onSaved(S.saved(saved))
  }

  const given = new Map(initialOffers.map((o) => [o.id, o.draft]))
  return (
    <>
      {refused !== null && (
        <ClockNotice line={refused} onDismiss={() => setRefused(null)} />
      )}
      {rows.length === 0 && unread.length === 0 && (
        <p className="text-muted-foreground text-sm">{S.nothing}</p>
      )}
      <ol className="divide-y">
        {rows.map((row, i) => {
          const id = `clock-heard-${take}-${row.offer.id}`
          const why = notReady(row.offer)
          return (
            <li key={row.offer.id} className="space-y-2 py-3">
              <label htmlFor={`${id}-tick`} className="flex items-start gap-3">
                <input
                  id={`${id}-tick`}
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0"
                  checked={row.ticked}
                  onChange={(e) => set(i, { ticked: e.currentTarget.checked })}
                  aria-label={S.tick}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">
                    {lineOf(row.offer.draft)}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    “{row.offer.words}”
                  </span>
                  {why !== null && (
                    <span className="text-muted-foreground text-xs">
                      {why === "missing" ? S.needs : S.order}
                    </span>
                  )}
                </span>
              </label>
              <Pieces
                id={id}
                draft={row.offer.draft}
                day={day}
                given={given.get(row.offer.id) ?? row.offer.draft}
                order={why === "order"}
                onDraft={(draft) => set(i, { offer: { ...row.offer, draft } })}
              />
            </li>
          )
        })}
      </ol>
      {unread.length > 0 && (
        <section className="space-y-1">
          <p className="text-sm font-medium">{S.unread}</p>
          <ul className="text-muted-foreground space-y-1 text-sm">
            {unread.map((u, i) => (
              <li key={`${String(i)} ${u}`}>“{u}”</li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex gap-2">
        <Button className="h-11 min-w-0 flex-1" onClick={save}>
          {W.fill.save}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.fill.notNow}
        </Button>
      </div>
    </>
  )
}

/** Where home's reading stands, while it isn't rows yet. */
const Standing = ({
  hearing,
  onAskAgain,
}: {
  hearing: Exclude<DayHearing, { k: "heard" }> | undefined
  onAskAgain: () => void
}): JSX.Element => {
  const k = hearing?.k ?? "waiting"
  const line = k === "waiting" ? S.waiting : k === "unheard" ? S.unheard : S[k]
  return (
    <div className="space-y-3">
      <p className="text-sm">{line}</p>
      {(k === "held" || k === "going" || k === "failed") && (
        <Button variant="outline" className="h-11" onClick={onAskAgain}>
          {S.askAgain}
        </Button>
      )}
    </div>
  )
}

export const HeardSheet = ({
  take,
  day,
  hearing,
  kept,
  onAskAgain,
  onClose,
  onSaved,
}: {
  /** The take whose reading is shown, or null when the sheet is closed. */
  take: string | null
  day: Day
  hearing: DayHearing | undefined
  kept: ReadonlySet<string>
  onAskAgain: () => void
  onClose: () => void
  /** What the day says once Keep is done. */
  onSaved: (said: string) => void
}): JSX.Element => (
  <Sheet
    open={take !== null}
    onOpenChange={(next) => {
      if (!next) onClose()
    }}
  >
    <SheetContent
      side="bottom"
      data-scroll-intent
      className={
        // scroll-intent: the lines home heard, each with what it needs, read top to bottom
        "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
      }
    >
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">{S.sheetTitle}</SheetTitle>
      </SheetHeader>
      {take !== null &&
        (hearing?.k === "heard" ? (
          <Lines
            key={take}
            take={take}
            day={day}
            initialOffers={hearing.offers}
            unread={hearing.unread}
            initialKept={kept}
            onClose={onClose}
            onSaved={onSaved}
          />
        ) : (
          <Standing hearing={hearing} onAskAgain={onAskAgain} />
        ))}
    </SheetContent>
  </Sheet>
)
