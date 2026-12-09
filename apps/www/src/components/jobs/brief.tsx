/**
 * A job's brief and its plan, on the phone (JOBMAIL-BRIEF, #3789): the
 * company and role in a short deck of cards, one a page, turned by the one
 * pager (`PagedDeck`, GES5), and on the last card a go or no-go, said with
 * one tap. A no-go says why and a go may say how ready I feel; either may
 * carry a line of my own (the owner, 2026-12-09: why I decline is data about
 * me). Once I go on, the plan for that kind of next step comes the same way.
 *
 * The page on screen is the route's (`card`), so the deck holds no copy of
 * it. What the deck shows comes from the record (`briefView`); what I answer
 * is an `answered` event, kept like every other.
 */
import type { JSX, ReactNode } from "react"
import { useState } from "react"
import type { Brief, Prep } from "@some-ui/job-desk"
import {
  MAX_ANSWER_NOTE,
  NEXT_STEP_REASONS,
  READINESS,
} from "@some-ui/job-desk"
import { Button, Notice, PagedDeck, Textarea } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import { briefView } from "@/lib/jobs/briefs"
import type { Answer } from "@/lib/jobs/model"

import { useJobs } from "./parts"

type Point = Brief["cards"][number]["points"][number]

/** One point, and where it came from, in small type under it. */
const PointLine = ({
  point,
  sources,
}: {
  point: Point
  sources: Brief["sources"]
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
  <article className="bg-card flex min-h-64 flex-col gap-3 rounded-2xl border p-4">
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

type Kept = "kept" | "not-kept" | null

/** What the last card's answer is being said with: kept above the deck, so a page turn loses nothing. */
type Saying = {
  readonly open: "go" | "no-go" | null
  readonly note: string
}

const NOT_SAYING: Saying = { open: null, note: "" }

/** The last card's answer: one tap records it, with my words if I wrote some. */
const Verdict = ({
  outcomeId,
  answered,
  saying,
  onSaying,
  onKept,
}: {
  outcomeId: string
  answered: ReturnType<typeof briefView>["answer"]
  saying: Saying
  onSaying: (saying: Saying) => void
  onKept: (kept: Kept) => void
}): JSX.Element => {
  const { open, note } = saying
  const setOpen = (to: Saying["open"]): void =>
    onSaying({ ...saying, open: to })
  const answer = (a: Answer): void => {
    const kept = phoneJobs().answerOutcome(outcomeId, a, note)
    onKept(kept ? "kept" : "not-kept")
    if (kept) onSaying(NOT_SAYING)
  }
  const said =
    answered === null
      ? null
      : answered.answer === "go"
        ? W.said.go(answered.readiness)
        : answered.answer === "no-go"
          ? W.said["no-go"](answered.reason)
          : W.said.done
  return (
    <div className="flex flex-col gap-3">
      {said !== null && <p className="text-sm font-medium">{said}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={open === "go" ? "default" : "outline"}
          aria-expanded={open === "go"}
          onClick={() => setOpen(open === "go" ? null : "go")}
        >
          {answered === null ? W.go : `${W.changeMind}: ${W.go}`}
        </Button>
        <Button
          type="button"
          variant={open === "no-go" ? "default" : "outline"}
          aria-expanded={open === "no-go"}
          onClick={() => setOpen(open === "no-go" ? null : "no-go")}
        >
          {answered === null ? W.noGo : `${W.changeMind}: ${W.noGo}`}
        </Button>
      </div>
      {open !== null && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">
            {open === "go" ? W.readyAsk : W.whyAsk}
          </p>
          <div role="group" className="flex flex-wrap gap-2">
            {open === "go" ? (
              <>
                {READINESS.map((r) => (
                  <Button
                    key={r}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => answer({ answer: "go", readiness: r })}
                  >
                    {W.ready[r]}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() => answer({ answer: "go" })}
                >
                  {W.skipReady}
                </Button>
              </>
            ) : (
              NEXT_STEP_REASONS.map((reason) => (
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
              ))
            )}
          </div>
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
      )}
    </div>
  )
}

const BriefCards = ({
  brief,
  outcomeId,
  answered,
  saying,
  onSaying,
  onKept,
}: {
  brief: Brief
  outcomeId: string
  answered: ReturnType<typeof briefView>["answer"]
  saying: Saying
  onSaying: (saying: Saying) => void
  onKept: (kept: Kept) => void
}): ReadonlyArray<JSX.Element> =>
  brief.cards.map((card) => (
    <Card key={card.card} title={W.card[card.card]}>
      {card.card === "verdict" && (
        <p className="text-sm font-semibold">{W.recommends[card.call]}</p>
      )}
      <ul className="flex flex-col gap-3">
        {card.points.map((point) => (
          <PointLine key={point.text} point={point} sources={brief.sources} />
        ))}
      </ul>
      {card.card === "verdict" && (
        <Verdict
          outcomeId={outcomeId}
          answered={answered}
          saying={saying}
          onSaying={onSaying}
          onKept={onKept}
        />
      )}
    </Card>
  ))

const PrepCards = ({ prep }: { prep: Prep }): ReadonlyArray<JSX.Element> =>
  prep.steps.map((step, n) => (
    <Card key={`${step.part}-${String(n)}`} title={step.title}>
      <p className="text-muted-foreground text-xs">
        {W.part[step.part]} · {W.minutes(step.minutes)}
      </p>
      <ul className="flex flex-col gap-3">
        {step.points.map((point) => (
          <PointLine key={point.text} point={point} sources={prep.sources} />
        ))}
      </ul>
    </Card>
  ))

/**
 * The brief for the outcome or reply recorded as `outcomeId`, or its plan
 * when `plan`, at page `card` (the route's).
 */
export const BriefScreen = ({
  outcomeId,
  plan,
  card,
  onCard,
}: {
  outcomeId: string
  plan: boolean
  card: number
  onCard: (card: number) => void
}): JSX.Element => {
  const { state } = useJobs()
  const view = briefView(state, outcomeId)
  const [kept, setKept] = useState<Kept>(null)
  // What I'm saying on the last card, kept while I turn pages.
  const [saying, setSaying] = useState<Saying>(NOT_SAYING)
  // The plan, or none yet: never the brief under the plan's name.
  const pages = plan
    ? view.prep === null
      ? []
      : PrepCards({ prep: view.prep })
    : view.brief !== null
      ? BriefCards({
          brief: view.brief,
          outcomeId,
          answered: view.answer,
          saying,
          onSaying: setSaying,
          onKept: setKept,
        })
      : []
  const page = Math.min(Math.max(card, 0), Math.max(pages.length - 1, 0))
  const heading =
    view.brief === null ? null : W.title(view.brief.company, view.brief.role)
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      <BackLink />
      {kept !== null && (
        <Notice
          tone={kept === "kept" ? "neutral" : "warning"}
          onDismiss={() => setKept(null)}
        >
          {kept === "kept" ? W.kept : W.notKept}
        </Notice>
      )}
      {heading !== null && (
        <h1 className="text-xl font-bold tracking-tight">{heading}</h1>
      )}
      {pages.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {plan ? W.planComing : W.noBrief}
        </p>
      ) : (
        <PagedDeck
          page={page}
          pageCount={pages.length}
          onPage={onCard}
          label={plan ? W.steps : W.cards}
        >
          {pages[page]}
        </PagedDeck>
      )}
      {hasAudience("apk") && !plan && view.answer?.answer === "go" && (
        <Link
          to="/jobs/brief/$outcomeId"
          params={{ outcomeId }}
          search={{ plan: true }}
          className="text-sm font-semibold underline underline-offset-2"
        >
          {view.prep === null ? W.planComing : W.plan}
        </Link>
      )}
    </div>
  )
}
