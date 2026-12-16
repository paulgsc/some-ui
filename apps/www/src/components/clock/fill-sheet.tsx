/**
 * Fill in (#3707, CLK4): the day's gaps as lines, each unticked, with Clock's
 * guess beside it. Nothing is saved unless it is ticked (C1750: a guess is
 * never kept as what happened), and a ticked line keeps exactly its own
 * times: no guess beside it is taken in or dropped, since Fill in shows no
 * preview of that. A planned hour offers "Skipped" first, and every line has
 * a note. Save keeps the ticked lines in order. If the phone refuses one, or
 * a ticked line can't be kept as it stands, the lines already kept leave the
 * list, the rest stay as typed, and a Notice says why.
 */
import type { JSX } from "react"
import { useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import {
  Button,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"

import type { FillLine } from "@/lib/clock/correct"
import { plannedIn } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import type { Kept } from "@/lib/clock/keeping"
import { keepAnswer, keepSkip } from "@/lib/clock/keeping"
import { CLOCK_NOTE_MAX } from "@/lib/clock/records"
import type { Kind, Minute, PracticeId } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ClockNotice } from "@/components/clock/clock-notice"
import { EVENING, TimeSelect } from "./time-select"

const W = CLOCK_WORDS

/** What a line says happened. */
type What =
  | { readonly k: "skip" }
  | { readonly k: "kind"; readonly kind: Exclude<Kind, "practice"> }
  | { readonly k: "practice"; readonly practice: PracticeId }

type Row = {
  readonly line: FillLine
  readonly ticked: boolean
  readonly from: Minute
  readonly until: Minute
  readonly what: What
  readonly note: string
}

const rowOf = (line: FillLine): Row => ({
  line,
  ticked: false,
  from: line.from,
  until: line.until,
  what:
    line.first.k === "skip"
      ? { k: "skip" }
      : line.first.kind === "practice"
        ? { k: "practice", practice: "topik" }
        : { k: "kind", kind: line.first.kind },
  note: "",
})

/** The choices a line's What offers, each with the value its option carries. */
function choicesOf(
  line: FillLine
): ReadonlyArray<{ value: string; what: What; label: string }> {
  const skip =
    line.first.k === "skip"
      ? [
          {
            value: "skip",
            what: { k: "skip" } as const,
            label: W.fill.skipped(W.practice(line.first.planned.practice)),
          },
        ]
      : []
  const kinds = W.answers
    .filter((k) => k !== "practice")
    .map((kind) => ({
      value: `kind ${kind}`,
      what: { k: "kind", kind } as const,
      label: W.kind(kind),
    }))
  const practices = W.practices.map((practice) => ({
    value: `practice ${practice}`,
    what: { k: "practice", practice } as const,
    label: W.fill.practice(W.practice(practice)),
  }))
  return [...skip, ...kinds, ...practices]
}

const valueOf = (what: What): string => {
  switch (what.k) {
    case "skip": {
      return "skip"
    }
    case "kind": {
      return `kind ${what.kind}`
    }
    case "practice": {
      return `practice ${what.practice}`
    }
    default: {
      return assertNever(what)
    }
  }
}

function guessOf(line: FillLine): string {
  const g = line.guess
  if (g === null) return W.fill.noGuess
  return g.k === "planned"
    ? W.fill.guessed(W.fill.planned(W.practice(g.practice)))
    : W.fill.guessed(g.label)
}

/** Keeps one row: the skip of its planned hours, or what it says happened. */
function keepRow(row: Row, view: DayView): Kept | "nothing" {
  switch (row.what.k) {
    case "skip": {
      const planned = plannedIn(row, view.day, view.shown)
      return planned === null ? "nothing" : keepSkip(planned, row.note)
    }
    case "kind": {
      return keepAnswer(
        {
          kind: row.what.kind,
          since: row.from,
          until: row.until,
          note: row.note,
          via: "tap",
        },
        view.day,
        null,
        "span-only"
      )
    }
    case "practice": {
      return keepAnswer(
        {
          kind: "practice",
          practice: row.what.practice,
          since: row.from,
          until: row.until,
          note: row.note,
          via: "tap",
        },
        view.day,
        null,
        "span-only"
      )
    }
    default: {
      return assertNever(row.what)
    }
  }
}

const Lines = ({
  initialLines,
  view,
  onClose,
  onSaved,
}: {
  /** The gaps when the sheet opened: read once, then the owner's to tick and change. */
  initialLines: ReadonlyArray<FillLine>
  view: DayView
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [rows, setRows] = useState(() => initialLines.map(rowOf))
  const [refused, setRefused] = useState<string | null>(null)
  const { day, world } = view
  const upTo = Math.min((day + 1) * DAY, Math.floor(world.now / STEP) * STEP)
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
      const kept = row.until <= row.from ? "nothing" : keepRow(row, view)
      if (kept === "kept") saved += 1
      else if (kept === "nothing") {
        unsaved += 1
        left.push(row)
      } else {
        stopped = W.notKept(kept)
        left.push(row)
      }
    }
    if (stopped !== null || unsaved > 0) {
      setRows(left)
      setRefused(stopped ?? W.fill.unsaved(saved, unsaved))
      return
    }
    onSaved(W.fill.saved(saved))
  }

  return (
    <>
      {refused !== null && (
        <ClockNotice line={refused} onDismiss={() => setRefused(null)} />
      )}
      <p className="text-muted-foreground text-sm">
        {rows.length === 0 ? W.fill.none : W.fill.hint}
      </p>
      <ol className="divide-y">
        {rows.map((row, i) => {
          const id = `clock-fill-${String(row.line.from)}`
          const choices = choicesOf(row.line)
          return (
            <li key={row.line.from} className="space-y-2 py-3">
              <div className="flex items-center gap-3">
                <input
                  id={`${id}-tick`}
                  type="checkbox"
                  className="size-5"
                  checked={row.ticked}
                  onChange={(e) => set(i, { ticked: e.currentTarget.checked })}
                  aria-label={W.fill.tick}
                />
                <p className="text-muted-foreground text-xs">
                  {guessOf(row.line)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor={`${id}-from`}>{W.correct.from}</Label>
                  <TimeSelect
                    id={`${id}-from`}
                    value={row.from}
                    day={day}
                    upTo={upTo - STEP}
                    back={i === 0 ? EVENING : 0}
                    onPick={(from) => set(i, { from })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-to`}>{W.correct.to}</Label>
                  <TimeSelect
                    id={`${id}-to`}
                    value={row.until}
                    day={day}
                    upTo={Math.max(upTo, row.until)}
                    onPick={(until) => set(i, { until })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-what`}>{W.fill.what}</Label>
                <select
                  id={`${id}-what`}
                  value={valueOf(row.what)}
                  onChange={(e) => {
                    const picked = choices.find(
                      (c) => c.value === e.currentTarget.value
                    )
                    if (picked !== undefined) set(i, { what: picked.what })
                  }}
                  className="border-border bg-background h-11 w-full rounded-md border px-2 text-base"
                >
                  {choices.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-note`}>{W.correct.note}</Label>
                <Input
                  id={`${id}-note`}
                  value={row.note}
                  maxLength={CLOCK_NOTE_MAX}
                  placeholder={W.fill.notePlaceholder(row.what.k === "skip")}
                  onChange={(e) => set(i, { note: e.target.value })}
                />
              </div>
            </li>
          )
        })}
      </ol>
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

export const FillSheet = ({
  lines,
  view,
  onClose,
  onSaved,
}: {
  /** The gaps as Fill in opened on them, or null when the sheet is closed. */
  lines: ReadonlyArray<FillLine> | null
  view: DayView
  onClose: () => void
  /** What the day says once Save is done. */
  onSaved: (said: string) => void
}): JSX.Element => (
  <Sheet
    open={lines !== null}
    onOpenChange={(next) => {
      if (!next) onClose()
    }}
  >
    <SheetContent
      side="bottom"
      data-scroll-intent
      className={
        // scroll-intent: a list of lines, each with its times, what and note, read top to bottom
        "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
      }
    >
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">{W.fill.title}</SheetTitle>
      </SheetHeader>
      {lines !== null && (
        <Lines
          key={view.day}
          initialLines={lines}
          view={view}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </SheetContent>
  </Sheet>
)
