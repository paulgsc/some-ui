/**
 * An ask's own screen, on the phone (JOBMAIL-STEP, JOBMAIL-ACT, #3789; JC4,
 * #4552): four slides, turned by the one pager (`PagedDeck`, GES5) or picked
 * by name (`./ask-slides`), under the levels of Today it sits in. On the last
 * I say what I did: scheduled (on a day when there is one), done, or not this
 * one and why (the owner, 2026-12-09: "all the APK does is record that I did
 * that"). Each is one tap, and may carry a line of my own.
 *
 * The slide on screen is the route's (`card`), so nothing here holds a copy
 * of it. What it shows comes from the record (`briefView`); what I answer is
 * an `answered` event, kept like every other.
 */
import type { JSX } from "react"
import { useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import type { StepState } from "@some-ui/job-desk"
import {
  MAX_ANSWER_NOTE,
  NEXT_STEP_REASONS,
  pacificDay,
} from "@some-ui/job-desk"
import {
  Button,
  Input,
  Label,
  Notice,
  PagedDeck,
  Textarea,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock } from "@/lib/clock"
import { phoneJobs } from "@/lib/jobs"
import { ASK_WORDS, SLIDES } from "@/lib/jobs/ask-words"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import type { BriefView } from "@/lib/jobs/briefs"
import { briefView } from "@/lib/jobs/briefs"
import type { Ask, NextStep } from "@/lib/jobs/concerns"
import { asksOf, concernOf } from "@/lib/jobs/concerns"
import type { Answer } from "@/lib/jobs/model"
import { inboxWaitsWhy } from "@/lib/jobs/words"

import {
  ActionSlide,
  AppliedSlide,
  AskSlide,
  CompanySlide,
  SlideTabs,
} from "./ask-slides"
import { Trail } from "./concerns"
import { useJobs } from "./parts"

/**
 * An ask as it stood when I opened it: its next step among Today's, what else
 * its job waits on me for, and its deck. Held while its screen is open, so no
 * news, a deck come late or a rejection, moves it under me (HS1); only where
 * the step stands, my answer first, is read as it is now.
 */
function useOpenedAt(initialOutcomeId: string): {
  readonly step: NextStep | undefined
  readonly others: ReadonlyArray<Ask>
  readonly view: BriefView
} {
  const { state } = useJobs()
  const [opened] = useState(() => {
    const view = briefView(state, initialOutcomeId)
    const asks = asksOf(state)
    return {
      step: asks.find((a) => a.id === initialOutcomeId)?.step,
      others: asks.filter(
        (a) =>
          view.job !== null && a.job === view.job && a.id !== initialOutcomeId
      ),
      view,
    }
  })
  const { step, answer } = briefView(state, initialOutcomeId)
  return { ...opened, view: { ...opened.view, step, answer } }
}

/** Back to the wing: the phone's alone, as the deck is (`apk`). */
const BackLink = (): JSX.Element | null =>
  hasAudience("apk") ? (
    <Link
      to="/jobs"
      className="text-muted-foreground flex items-center gap-1 text-sm"
    >
      <ChevronLeft aria-hidden className="size-4" />
      {W.back}
    </Link>
  ) : null

/**
 * Where the step stands, in words, or null while it is owed: what I said, or
 * what my mail showed when I said nothing. A kept `go` reads as it was said.
 */
function saidOf(
  step: StepState,
  wentThrough: boolean,
  mailed: boolean
): string | null {
  switch (step.state) {
    case "owed": {
      return null
    }
    case "scheduled": {
      if (step.by === "signal") return W.said.mailScheduled(step.on)
      return wentThrough ? W.said.go : W.said.scheduled(step.on ?? undefined)
    }
    case "done": {
      return step.by === "signal" ? W.said.mailDone : W.said.done
    }
    case "declined": {
      return W.said["no-go"](step.reason, mailed)
    }
    case "lapsed": {
      return W.said.lapsed
    }
    case "cancelled": {
      return W.said.cancelled
    }
    default: {
      return assertNever(step)
    }
  }
}

type Kept = "kept" | "not-kept" | null

/** What the last card's answer is being said with: kept above the deck, so a page turn loses nothing. */
type Saying = {
  readonly open: "scheduled" | "no-go" | null
  /** The day being set, `""` while none is. */
  readonly day: string
  readonly note: string
}

/** The last card's answer: one tap records it, with my words if I wrote some. */
const Decide = ({
  outcomeId,
  said,
  saying,
  onSaying,
  onKept,
}: {
  outcomeId: string
  said: string | null
  saying: Saying
  onSaying: (saying: Saying) => void
  onKept: (kept: Kept) => void
}): JSX.Element => {
  const { open, day, note } = saying
  const toggle = (to: NonNullable<Saying["open"]>): void =>
    onSaying({ ...saying, open: open === to ? null : to })
  const answer = (a: Answer): void => {
    const kept = phoneJobs().answerOutcome(outcomeId, a, note)
    onKept(kept ? "kept" : "not-kept")
    if (kept) onSaying({ open: null, day: "", note: "" })
  }
  const label = (words: string): string =>
    said === null ? words : `${W.changeMind}: ${words}`
  return (
    <div className="flex flex-col gap-3">
      {said !== null && <p className="text-sm font-medium">{said}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={open === "scheduled" ? "default" : "outline"}
          aria-expanded={open === "scheduled"}
          onClick={() => toggle("scheduled")}
        >
          {label(W.scheduled)}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => answer({ answer: "done" })}
        >
          {label(W.done)}
        </Button>
        <Button
          type="button"
          variant={open === "no-go" ? "default" : "outline"}
          aria-expanded={open === "no-go"}
          onClick={() => toggle("no-go")}
        >
          {label(W.noGo)}
        </Button>
      </div>
      {open === "scheduled" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{W.whenAsk}</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`day-${outcomeId}`}>{W.day}</Label>
              <Input
                id={`day-${outcomeId}`}
                type="date"
                value={day}
                onChange={(e) => onSaying({ ...saying, day: e.target.value })}
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={day === ""}
              onClick={() => answer({ answer: "scheduled", on: day })}
            >
              {W.keepDay}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => answer({ answer: "scheduled" })}
            >
              {W.noDay}
            </Button>
          </div>
        </div>
      )}
      {open === "no-go" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{W.whyAsk}</p>
          <div role="group" className="flex flex-wrap gap-2">
            {NEXT_STEP_REASONS.map((reason) => (
              <Button
                key={reason}
                type="button"
                size="sm"
                variant="outline"
                className="h-auto rounded-full py-1.5 text-left whitespace-normal"
                onClick={() => answer({ answer: "no-go", reason })}
              >
                {W.reason[reason]}
              </Button>
            ))}
          </div>
        </div>
      )}
      {/* Typing here never turns the page. */}
      <div data-claims-pointer="x">
        <Textarea
          aria-label={W.ownWords}
          placeholder={W.ownWords}
          value={note}
          maxLength={MAX_ANSWER_NOTE}
          rows={2}
          onChange={(e) => onSaying({ ...saying, note: e.target.value })}
        />
      </div>
      <p className="text-muted-foreground text-xs">{W.ownWordsStay}</p>
    </div>
  )
}

/**
 * The ask recorded as `outcomeId`, at slide `card` (the route's). One screen
 * an ask: the route gives each its own.
 */
export const BriefScreen = ({
  outcomeId,
  card,
  onCard,
}: {
  outcomeId: string
  card: number
  onCard: (card: number) => void
}): JSX.Element => {
  const today = pacificDay(useMinuteClock())
  const { step, others, view } = useOpenedAt(outcomeId)
  const [kept, setKept] = useState<Kept>(null)
  // What I'm saying on the last slide, kept while I turn them.
  const [saying, setSaying] = useState<Saying>({
    open: null,
    day: "",
    note: "",
  })
  const said = saidOf(view.step, view.answer?.answer === "go", view.mailed)
  const names = view.names
  const page = Math.min(Math.max(card, 0), SLIDES.length - 1)
  const slide = SLIDES[page]
  // The deck grows to the foot of the screen (the route fills, C2050), so a
  // swipe anywhere on it turns the slide; what is taller scrolls as a page.
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 pb-6">
      {step === undefined || !hasAudience("apk") ? (
        <BackLink />
      ) : (
        <Trail concern={concernOf(step)} step={step} />
      )}
      {kept !== null && (
        <Notice
          tone={kept === "kept" ? "neutral" : "warning"}
          onDismiss={() => setKept(null)}
        >
          {kept === "kept" ? W.kept : W.notKept}
        </Notice>
      )}
      {names === null ? (
        <p className="text-muted-foreground text-sm">{W.noAsk}</p>
      ) : (
        <PagedDeck
          page={page}
          pageCount={SLIDES.length}
          onPage={onCard}
          label={ASK_WORDS.slides}
          lead={
            <>
              <div className="flex flex-col gap-1">
                <h1 className="text-xl font-bold tracking-tight">
                  {W.title(names.company, names.role)}
                </h1>
                {view.unmatched && (
                  <p className="text-muted-foreground text-sm">
                    {inboxWaitsWhy}
                  </p>
                )}
              </div>
              <SlideTabs at={page} onPick={onCard} />
            </>
          }
          className="flex flex-1 flex-col"
        >
          {slide === "ask" && (
            <AskSlide view={view} said={said} others={others} today={today} />
          )}
          {slide === "applied" && <AppliedSlide applied={view.applied} />}
          {slide === "company" && (
            <CompanySlide brief={view.brief} applied={view.applied} />
          )}
          {slide === "action" && (
            <ActionSlide view={view}>
              {(view.brief !== null || view.ask !== null) && (
                <Decide
                  outcomeId={outcomeId}
                  said={said}
                  saying={saying}
                  onSaying={setSaying}
                  onKept={setKept}
                />
              )}
            </ActionSlide>
          )}
        </PagedDeck>
      )}
    </div>
  )
}
