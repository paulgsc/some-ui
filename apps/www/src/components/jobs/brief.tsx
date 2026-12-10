/**
 * A next step's deck, on the phone (JOBMAIL-STEP, #3789): one card a page,
 * turned by the one pager (`PagedDeck`, GES5). First what they're asking,
 * from the template for its kind, with the day, how long, and the way out to
 * their page; then the job, the company, why I fit, why I might not, and the
 * deck's suggestion. On the last card I say what I did: scheduled (on a day
 * when there is one), done, or not this one and why (the owner, 2026-12-09:
 * "all the APK does is record that I did that"). Each is one tap, and may
 * carry a line of my own.
 *
 * The page on screen is the route's (`card`), so the deck holds no copy of
 * it. What the deck shows comes from the record (`briefView`); what I answer
 * is an `answered` event, kept like every other.
 */
import type { JSX, ReactNode } from "react"
import { useState } from "react"
import { assertNever } from "@some-ui/core-utils"
import type { JobBrief, StepCard } from "@some-ui/job-desk"
import { MAX_ANSWER_NOTE, NEXT_STEP_REASONS } from "@some-ui/job-desk"
import {
  Button,
  Input,
  Label,
  Notice,
  PagedDeck,
  Textarea,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft, ExternalLink } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import type { BriefView } from "@/lib/jobs/briefs"
import { briefView } from "@/lib/jobs/briefs"
import type { Answer } from "@/lib/jobs/model"

import { useJobs } from "./parts"

type Point = JobBrief["cards"][1]["points"][number]

/** One point, and where it came from, in small type under it. */
const PointLine = ({
  point,
  sources,
}: {
  point: Point
  sources: JobBrief["sources"]
}): JSX.Element => {
  const from = point.cites.map((cite) =>
    "source" in cite
      ? (sources.find((s) => s.id === cite.source)?.title ?? cite.source)
      : W.yourWork
  )
  return (
    <li className="flex flex-col gap-0.5">
      <span className="text-base leading-snug">{point.text}</span>
      <span className="text-muted-foreground text-xs">
        {W.from} {[...new Set(from)].join(", ")}
      </span>
    </li>
  )
}

const Card = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}): JSX.Element => (
  <article className="bg-card flex min-h-64 grow flex-col gap-3 rounded-2xl border p-4">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    {children}
  </article>
)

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

/** What I said, in words, or null before I answered. */
function saidOf(answered: BriefView["answer"]): string | null {
  if (answered === null) return null
  switch (answered.answer) {
    case "scheduled": {
      return W.said.scheduled(answered.on)
    }
    case "go": {
      return W.said.go
    }
    case "done": {
      return W.said.done
    }
    case "no-go": {
      return W.said["no-go"](answered.reason)
    }
    default: {
      return assertNever(answered)
    }
  }
}

/** Card 1: the step, from its kind's template, and the way out to their page. */
const StepFacts = ({
  step,
  said,
}: {
  step: StepCard
  said: string | null
}): JSX.Element => {
  const words = W.step[step.kind]
  const facts = [
    ...(step.by === null ? [] : [W.by(step.by)]),
    ...(step.minutes === null ? [] : [W.minutes(step.minutes)]),
  ]
  return (
    <>
      <p className="text-base font-semibold">{words.name}</p>
      <p className="text-base leading-snug">{words.asks}</p>
      {facts.length > 0 && (
        <p className="text-muted-foreground text-sm">{facts.join(" · ")}</p>
      )}
      {step.portal !== null && <p className="text-sm">{words.through}</p>}
      {step.portal === null ? (
        <p className="text-muted-foreground text-sm">{W.noPortal}</p>
      ) : (
        <a
          href={step.portal}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary flex items-center gap-1 self-start text-sm font-semibold underline underline-offset-2"
        >
          {W.portal}
          <ExternalLink aria-hidden className="size-4" />
        </a>
      )}
      {said !== null && <p className="text-sm font-medium">{said}</p>}
    </>
  )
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
    </div>
  )
}

const DeckCards = ({
  brief,
  outcomeId,
  said,
  saying,
  onSaying,
  onKept,
}: {
  brief: JobBrief
  outcomeId: string
  said: string | null
  saying: Saying
  onSaying: (saying: Saying) => void
  onKept: (kept: Kept) => void
}): ReadonlyArray<JSX.Element> => {
  const [step, ...rest] = brief.cards
  return [
    <Card key={step.card} title={W.card.step}>
      <StepFacts step={step} said={said} />
    </Card>,
    ...rest.map((card) => (
      <Card key={card.card} title={W.card[card.card]}>
        {card.card === "suggestion" && (
          <p className="text-sm font-semibold">{W.suggests[card.call]}</p>
        )}
        <ul className="flex flex-col gap-3">
          {card.points.map((point) => (
            <PointLine key={point.text} point={point} sources={brief.sources} />
          ))}
        </ul>
        {card.card === "suggestion" && (
          <Decide
            outcomeId={outcomeId}
            said={said}
            saying={saying}
            onSaying={onSaying}
            onKept={onKept}
          />
        )}
      </Card>
    )),
  ]
}

/**
 * The deck for the reply recorded as `outcomeId`, at page `card` (the
 * route's).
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
  const { state } = useJobs()
  const view = briefView(state, outcomeId)
  const [kept, setKept] = useState<Kept>(null)
  // What I'm saying on the last card, kept while I turn pages.
  const [saying, setSaying] = useState<Saying>({
    open: null,
    day: "",
    note: "",
  })
  const pages =
    view.brief === null
      ? []
      : DeckCards({
          brief: view.brief,
          outcomeId,
          said: saidOf(view.answer),
          saying,
          onSaying: setSaying,
          onKept: setKept,
        })
  const page = Math.min(Math.max(card, 0), Math.max(pages.length - 1, 0))
  const heading =
    view.brief === null ? null : W.title(view.brief.company, view.brief.role)
  const title =
    heading === null ? null : (
      <h1 className="text-xl font-bold tracking-tight">{heading}</h1>
    )
  // The deck grows to the foot of the screen (the route fills, C2050), so a
  // swipe anywhere on it turns the card; what is taller scrolls as a page.
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 pb-6">
      <BackLink />
      {kept !== null && (
        <Notice
          tone={kept === "kept" ? "neutral" : "warning"}
          onDismiss={() => setKept(null)}
        >
          {kept === "kept" ? W.kept : W.notKept}
        </Notice>
      )}
      {pages.length === 0 ? (
        <>
          {title}
          <p className="text-muted-foreground text-sm">{W.noBrief}</p>
        </>
      ) : (
        <PagedDeck
          page={page}
          pageCount={pages.length}
          onPage={onCard}
          label={W.cards}
          lead={title}
          className="flex flex-1 flex-col"
        >
          {pages[page]}
        </PagedDeck>
      )}
    </div>
  )
}
