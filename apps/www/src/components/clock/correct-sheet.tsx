/**
 * What a tap on a block of the day opens (#3707, CLK4). It shows one of four
 * things:
 *
 * - **What happened here?**, for a block before now. It has From and To,
 *   what it was and a note, and says what saving changes before you save.
 *   Saving Work over the shift corrects that day's shift.
 * - **Skip**, for planned practice: past and not done, or still ahead.
 * - **Undo the skip**, for planned practice the owner skipped.
 * - **The app's record**, for practice an app recorded, shown as it is.
 *
 * It reads `lib/clock/correct` for what to ask and what saving changes, and
 * keeps through `lib/clock/keeping`. When the phone refuses to keep it,
 * everything typed stays and a Notice says why.
 */
import type { JSX } from "react"
import { useMemo, useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import {
  Button,
  Chip,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"

import type { Block } from "@/lib/clock/blocks"
import type { Answer, Ask, Change, Outcome, Planned } from "@/lib/clock/correct"
import {
  changesOf,
  editSpan,
  keptEndOf,
  lastStep,
  leavesGap,
  outcomeOf,
} from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import type { Kept } from "@/lib/clock/keeping"
import { keepAnswer, keepSkip, keepUndo } from "@/lib/clock/keeping"
import type { World } from "@/lib/clock/observed"
import { CLOCK_NOTE_MAX } from "@/lib/clock/records"
import { timeOf } from "@/lib/clock/time"
import type { PlanVersion, Kind, Minute, PracticeId } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ClockNotice } from "@/components/clock/clock-notice"
import { EVENING, SHIFT_BACK, TimeSelect } from "./time-select"

const W = CLOCK_WORDS

/** A tap on a block, and what it asks. */
export type Asking = { readonly block: Block; readonly ask: Ask }

type Answered = (typeof CLOCK_WORDS.answers)[number]

/** The answer as picked so far. */
type Draft = {
  readonly from: Minute
  readonly until: Minute
  readonly kind: Answered
  readonly practice: PracticeId
  readonly note: string
  /** An edit of something still going, its end left alone: it stays going (CLE1). */
  readonly going: boolean
}

function answerOf(d: Draft): Answer {
  const base = {
    since: d.from,
    until: d.until,
    note: d.note,
    via: "tap" as const,
    ...(d.going ? { going: true as const } : {}),
  }
  return d.kind === "practice"
    ? { ...base, kind: "practice", practice: d.practice }
    : { ...base, kind: d.kind satisfies Exclude<Kind, "practice"> }
}

const isAnswered = (kind: Kind): kind is Answered =>
  CLOCK_WORDS.answers.some((k) => k === kind)

/**
 * What "What happened here?" opens with: the block's times, and what was said
 * there, its note kept. Over a shift it opens with the whole shift as Clock
 * holds it, so a save that changes one end keeps the other.
 */
function draftOf(
  block: Block,
  ask: Extract<Ask, { k: "past" }>,
  view: DayView
): Draft {
  const now = view.world.now
  const shift =
    ask.shiftDay === null ? null : view.world.facts.shiftOn(ask.shiftDay)
  if (shift !== null)
    return {
      from: shift.from,
      until: shift.until,
      kind: "work",
      practice: "topik",
      note: "",
      going: false,
    }
  const said = ask.said
  // An edit opens on the whole saying, which saving replaces (CLE1).
  if (said !== null) {
    const { from, until, going } = editSpan(said, view.world)
    return {
      from,
      until,
      going,
      kind: isAnswered(said.kind) ? said.kind : "other",
      practice: said.practice ?? "topik",
      note: said.note ?? "",
    }
  }
  const kind = block.kind ?? "other"
  // A gap's block ends where the next saying starts, on any minute
  // (`blocksOf` cuts there), so it opens at that minute, up to now.
  return {
    from: block.from,
    until:
      block.source === "not-said"
        ? Math.max(block.from + 1, Math.min(block.until, now))
        : Math.max(block.from + STEP, Math.min(block.until, lastStep(now))),
    kind: isAnswered(kind) ? kind : "other",
    practice: ask.planned?.practice ?? "topik",
    note: "",
    going: false,
  }
}

/** A note's stand-in in the preview: only whether one is given changes what saving does. */
const NOTED = "note"

/** What saving `answer` previews: its outcome, its changes, and the boundary the owner can keep, with the edit that keeps it (C2322). */
type Preview = {
  readonly outcome: Outcome
  readonly changes: ReadonlyArray<Change>
  readonly later: Extract<Change, { k: "boundary" }> | null
  readonly keptEnd: Answer | null
}

function previewOf(
  answer: Answer,
  plan: PlanVersion | null,
  world: World,
  ask: Extract<Ask, { k: "past" }>
): Preview {
  const outcome = outcomeOf(answer, plan, world, ask.shiftDay, ask.said)
  const changes = changesOf(outcome, world, ask.said)
  let later: Preview["later"] = null
  let keptEnd: Answer | null = null
  for (const c of changes) {
    if (c.k !== "boundary" || later !== null) continue
    const end = keptEndOf(c, ask.said, world, outcome)
    if (end !== null) {
      later = c
      keptEnd = end
    }
  }
  return { outcome, changes, later, keptEnd }
}

const Refused = ({
  why,
  onDismiss,
}: {
  why: string | null
  onDismiss: () => void
}): JSX.Element | null =>
  why === null ? null : <ClockNotice line={why} onDismiss={onDismiss} />

const AnswerBody = ({
  initialDraft,
  gap,
  ask,
  view,
  onSkip,
  onClose,
  onSaved,
}: {
  /** What it opens with: read once, then the owner's to change. */
  initialDraft: Draft
  gap: Block | null
  ask: Extract<Ask, { k: "past" }>
  view: DayView
  onSkip: () => void
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [draft, setDraft] = useState(initialDraft)
  const [refused, setRefused] = useState<string | null>(null)
  const set = (next: Partial<Draft>): void => setDraft({ ...draft, ...next })
  const answer = answerOf(draft)
  const { world, day } = view
  const reviewingGap = gap !== null
  const plan = reviewingGap ? null : view.kept
  // The preview reads Today over the edit's window, before and after the
  // save (`changesOf`, `keptEndOf`): read once per draft's times and kind,
  // and whether a note is given, not again for each letter of it. A note
  // matters only in that it saves a task dialled as a check-in (#3955).
  const { from, until, kind, practice, going } = draft
  const noted = draft.note.trim() !== ""
  const { outcome, changes, later, keptEnd } = useMemo(
    () =>
      previewOf(
        answerOf({
          from,
          until,
          kind,
          practice,
          going,
          note: noted ? NOTED : "",
        }),
        plan,
        world,
        ask
      ),
    [from, until, kind, practice, going, noted, plan, world, ask]
  )
  // A linked start moved later: the owner may keep the report before at its
  // old end, leaving the minutes between unsaid (C2322).
  const [keepEnd, setKeepEnd] = useState(false)
  const keeping = keepEnd && keptEnd !== null
  const outsideGap = reviewingGap && leavesGap(changes)
  const dayEnd = (day + 1) * DAY
  // A shift can end the next morning, so its end reaches half a day past midnight.
  const upTo =
    ask.shiftDay === null
      ? Math.min(dayEnd, lastStep(world.now))
      : dayEnd + DAY / 2

  const save = (): void => {
    if (outsideGap || outcome.k === "empty") return
    const kept: Kept = keepAnswer(
      answer,
      day,
      ask.shiftDay,
      reviewingGap ? "span-only" : "as-previewed",
      ask.said
    )
    if (kept !== "kept") {
      setRefused(W.notKept(kept))
      return
    }
    // The edit first: refused after it, the report before runs on to the
    // new start (C2320), the default, and nothing of it is said over.
    if (keeping && later !== null) {
      const end = keepAnswer(keptEnd, day, null, "span-only", later.was)
      // The edit is kept, so the sheet closes either way, saying so.
      if (end !== "kept") {
        onSaved(W.correct.endNotKept(W.notKept(end)))
        return
      }
    }
    if (outcome.k === "shift")
      onSaved(
        W.correct.shiftSaved(
          timeOf(outcome.span.from),
          timeOf(outcome.span.until)
        )
      )
    else {
      const what =
        answer.kind === "practice"
          ? W.practice(answer.practice)
          : W.kind(answer.kind)
      onSaved(
        outcome.going
          ? W.correct.savedGoing(what, timeOf(outcome.save.from))
          : W.correct.saved(
              what,
              timeOf(outcome.save.from),
              timeOf(outcome.save.until)
            )
      )
    }
  }

  return (
    <>
      <Refused why={refused} onDismiss={() => setRefused(null)} />
      {ask.planned !== null && (
        <Button variant="outline" className="h-11 w-full" onClick={onSkip}>
          {W.correct.skipInstead(W.practice(ask.planned.practice))}
        </Button>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="clock-from">{W.correct.from}</Label>
          <TimeSelect
            id="clock-from"
            value={draft.from}
            day={day}
            upTo={dayEnd - STEP}
            back={ask.shiftDay === null ? EVENING : SHIFT_BACK}
            onPick={(from) => set({ from })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="clock-to">{W.correct.to}</Label>
          <TimeSelect
            id="clock-to"
            value={draft.until}
            day={day}
            upTo={upTo}
            onPick={(until) => set({ until, going: false })}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {W.answers.map((k) => (
          <Chip
            key={k}
            picked={draft.kind === k}
            onTap={() => set({ kind: k })}
          >
            {W.kind(k)}
          </Chip>
        ))}
      </div>
      {draft.kind === "practice" && (
        <div className="flex flex-wrap gap-2">
          {W.practices.map((p) => (
            <Chip
              key={p}
              picked={draft.practice === p}
              onTap={() => set({ practice: p })}
            >
              {W.practice(p)}
            </Chip>
          ))}
        </div>
      )}
      {outcome.k !== "shift" && (
        <div className="space-y-1">
          <Label htmlFor="clock-correct-note">{W.correct.note}</Label>
          <Input
            id="clock-correct-note"
            value={draft.note}
            maxLength={CLOCK_NOTE_MAX}
            placeholder={W.correct.notePlaceholder}
            onChange={(e) => set({ note: e.target.value })}
          />
        </div>
      )}
      {ask.shiftDay !== null && (
        <p className="text-muted-foreground text-sm">{W.correct.shiftHint}</p>
      )}
      {outsideGap && (
        <p className="text-muted-foreground text-sm" role="status">
          {W.correct.stayInGap}
        </p>
      )}
      {!outsideGap && changes.length > 0 && (
        <ul
          className="text-muted-foreground space-y-1 text-sm"
          aria-live="polite"
        >
          {changes.map((c) => {
            const line =
              keeping && later !== null && c === later
                ? W.correct.keptEnd(
                    c.was,
                    timeOf(keptEnd.until),
                    timeOf(outcome.k === "said" ? outcome.save.from : c.at),
                    world.policy.modes
                  )
                : W.correct.change(c, timeOf, world.policy.modes)
            return <li key={line}>{line}</li>
          })}
        </ul>
      )}
      {!outsideGap && keptEnd !== null && later !== null && (
        <div className="flex flex-wrap gap-2">
          <Chip picked={keepEnd} onTap={() => setKeepEnd(!keepEnd)}>
            {W.correct.keepEnd(
              later.was,
              timeOf(keptEnd.until),
              world.policy.modes
            )}
          </Chip>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          className="h-11 min-w-0 flex-1"
          disabled={outsideGap || outcome.k === "empty"}
          onClick={save}
        >
          {W.correct.save}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.correct.cancel}
        </Button>
      </div>
    </>
  )
}

const SkipBody = ({
  planned,
  past,
  onClose,
  onSaved,
}: {
  planned: Planned
  past: boolean
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [reason, setReason] = useState<string | null>(null)
  const [own, setOwn] = useState("")
  const [refused, setRefused] = useState<string | null>(null)
  const practice = W.practice(planned.practice)
  const first = planned.hours.at(0)

  const save = (): void => {
    const kept = keepSkip(planned, own.trim() === "" ? (reason ?? "") : own)
    if (kept !== "kept") {
      setRefused(W.notKept(kept))
      return
    }
    onSaved(W.skip.saved(practice))
  }

  return (
    <>
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">
          {W.skip.title(
            practice,
            past && first !== undefined ? timeOf(first) : null
          )}
        </SheetTitle>
      </SheetHeader>
      <Refused why={refused} onDismiss={() => setRefused(null)} />
      <p className="text-muted-foreground text-sm">{W.skip.ask}</p>
      <div className="flex flex-wrap gap-2">
        {W.skip.reasons.map((r) => (
          <Chip key={r} picked={reason === r} onTap={() => setReason(r)}>
            {r}
          </Chip>
        ))}
      </div>
      <div className="space-y-1">
        <Label htmlFor="clock-skip-why">{W.skip.own}</Label>
        <Input
          id="clock-skip-why"
          value={own}
          maxLength={CLOCK_NOTE_MAX}
          placeholder={W.skip.ownPlaceholder}
          onChange={(e) => setOwn(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button className="h-11 min-w-0 flex-1" onClick={save}>
          {W.skip.save}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.skip.cancel}
        </Button>
      </div>
    </>
  )
}

const UndoBody = ({
  block,
  skips,
  onClose,
  onSaved,
}: {
  block: Block
  skips: Extract<Ask, { k: "skipped" }>["skips"]
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [refused, setRefused] = useState<string | null>(null)
  const undo = (): void => {
    const kept = keepUndo(skips)
    if (kept !== "kept") {
      setRefused(W.notKept(kept))
      return
    }
    onSaved(W.unskip.done)
  }
  return (
    <>
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">{block.label}</SheetTitle>
      </SheetHeader>
      <Refused why={refused} onDismiss={() => setRefused(null)} />
      <p className="text-muted-foreground text-sm">{W.unskip.about}</p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="h-11 min-w-0 flex-1"
          onClick={undo}
        >
          {W.unskip.undo}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.unskip.close}
        </Button>
      </div>
    </>
  )
}

const Body = ({
  asking: { block, ask },
  view,
  onClose,
  onSaved,
}: {
  asking: Asking
  view: DayView
  onClose: () => void
  onSaved: (said: string) => void
}): JSX.Element => {
  const [skipping, setSkipping] = useState(false)
  switch (ask.k) {
    case "recorded": {
      const practice = W.practice(ask.practice)
      return (
        <>
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="text-xl">
              {W.recorded.title(
                practice,
                timeOf(block.from),
                timeOf(block.until)
              )}
            </SheetTitle>
          </SheetHeader>
          <p className="text-muted-foreground text-sm">
            {W.recorded.about(practice)}
          </p>
          <Button variant="ghost" className="h-11" onClick={onClose}>
            {W.recorded.close}
          </Button>
        </>
      )
    }
    case "skipped": {
      return (
        <UndoBody
          block={block}
          skips={ask.skips}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    }
    case "ahead": {
      return (
        <>
          <p className="text-muted-foreground text-sm">
            {W.skip.ahead(block.label)}
          </p>
          <SkipBody
            planned={ask.planned}
            past={false}
            onClose={onClose}
            onSaved={onSaved}
          />
        </>
      )
    }
    case "past": {
      if (skipping && ask.planned !== null)
        return (
          <SkipBody
            planned={ask.planned}
            past
            onClose={onClose}
            onSaved={onSaved}
          />
        )
      return (
        <>
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="text-xl">
              {block.source === "not-said"
                ? W.correct.gapTitle
                : W.correct.title}
            </SheetTitle>
            <p className="text-muted-foreground text-sm">
              {block.source === "not-said"
                ? W.correct.gapAbout(
                    block.label === W.source("not-said") ? null : block.label
                  )
                : W.correct.showing(
                    block.label,
                    block.endUnconfirmed === true
                      ? W.timeline.openReport
                      : block.source === "free"
                        ? ""
                        : W.source(block.source)
                  )}
            </p>
          </SheetHeader>
          <AnswerBody
            initialDraft={draftOf(block, ask, view)}
            gap={block.source === "not-said" ? block : null}
            ask={ask}
            view={view}
            onSkip={() => setSkipping(true)}
            onClose={onClose}
            onSaved={onSaved}
          />
        </>
      )
    }
    default: {
      return assertNever(ask)
    }
  }
}

export const CorrectSheet = ({
  asking,
  view,
  onClose,
  onSaved,
}: {
  /** The block tapped and what it asks, or null when the sheet is closed. */
  asking: Asking | null
  view: DayView
  onClose: () => void
  /** What the day says once something is kept. */
  onSaved: (said: string) => void
}): JSX.Element => (
  <Sheet
    open={asking !== null}
    onOpenChange={(next) => {
      if (!next) onClose()
    }}
  >
    <SheetContent
      side="bottom"
      data-scroll-intent
      className={
        // scroll-intent: one ask read top to bottom; its times, kinds and note pass a phone's height
        "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
      }
    >
      {asking !== null && (
        <Body
          key={`${String(view.day)} ${String(asking.block.from)}`}
          asking={asking}
          view={view}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </SheetContent>
  </Sheet>
)
