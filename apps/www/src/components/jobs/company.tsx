/**
 * One company's page (JC19, #4720): everything it asks of me in the order to
 * take it, what is booked, and how what it asked before ended; and, on Today,
 * the way to it from each company that asks more than one thing.
 */
import type { JSX, ReactNode } from "react"
import { useId, useRef, useState } from "react"
import { cn, pacificDay } from "@some-ui/core-utils"
import { Button, CardLink, FigureCard, Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Clock } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock } from "@/lib/clock"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import { answersOn, goingThrough } from "@/lib/jobs/briefs"
import type { CompanyPage, Earlier, Several } from "@/lib/jobs/companies"
import { companyPage, earlierNow, inOrder, isLate } from "@/lib/jobs/companies"
import type { Company } from "@/lib/jobs/company-graph"
import { COMPANY_WORDS as W } from "@/lib/jobs/company-words"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"
import type { Ask } from "@/lib/jobs/concerns"
import { isNear } from "@/lib/jobs/concerns"
import { standingAnswers } from "@/lib/jobs/course"
import { sectionHeading } from "@/components/job-reading"

import { ComingUp } from "./brief-links"
import { Dates, To, Trail } from "./concerns"
import { Problem, useJobs } from "./parts"
import { Reasons } from "./reasons"

/** Each company that asks two or more things, and what to do first. */
export const SeveralFrom = ({
  several,
  today,
}: {
  several: ReadonlyArray<Several>
  today: string
}): JSX.Element | null =>
  several.length === 0 ? null : (
    <section className="flex flex-col gap-2">
      <h3 className={sectionHeading}>{W.several}</h3>
      <ul className="flex flex-col gap-2">
        {several.map(({ company, asks, next }) => (
          <li key={[...company.asks.keys()].at(0)}>
            <FigureCard
              figure={{
                value: String(asks.length),
                label: company.name,
                line: W.card({ company, next }, today),
                opens: { kind: "open", page: `company:${next.id}` },
              }}
              Link={To}
              icon={
                <span
                  aria-hidden
                  className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold uppercase"
                >
                  {[...company.name].at(0)}
                </span>
              }
              mark={<Dates asks={asks} today={today} />}
            />
          </li>
        ))}
      </ul>
    </section>
  )

/** One thing it asks: what to do, and by when. */
const AskCard = ({
  ask,
  which,
  today,
  canLetGo,
  onAnswer,
}: {
  ask: Ask
  /** The job it is about, where the company has several. */
  which: string | null
  today: string
  /** Whether its day has gone by, so it may be let go from here. */
  canLetGo: boolean
  /** That it was let go, or couldn't be. */
  onAnswer: (isKept: boolean) => void
}): JSX.Element => {
  const id = useId()
  const [isLetting, setIsLetting] = useState(false)
  return (
    <li className="flex flex-col gap-2">
      <CardLink asChild>
        <To page={`ask:${ask.id}`}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span id={id} className="text-sm font-semibold break-words">
              {CONCERN_WORDS.step[ask.step]}
            </span>
            {which !== null && <span className="text-xs">{which}</span>}
            {ask.at !== "new" && (
              <span className="text-xs">{CONCERN_WORDS.work[ask.at]}</span>
            )}
            <span
              className={cn(
                "flex items-center gap-1 text-xs",
                ask.day !== null && isNear(ask.day, today)
                  ? "font-semibold"
                  : "text-muted-foreground"
              )}
            >
              {ask.day !== null && <Clock aria-hidden className="size-3.5" />}
              {CONCERN_WORDS.when(ask, today)}
            </span>
          </span>
        </To>
      </CardLink>
      {canLetGo && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-muted-foreground self-start"
          aria-describedby={id}
          aria-expanded={isLetting}
          onClick={() => setIsLetting((is) => !is)}
        >
          {W.letGo}
        </Button>
      )}
      {isLetting && (
        <Reasons
          of={id}
          onPick={(reason) =>
            onAnswer(
              phoneJobs().answerOutcome(ask.id, { answer: "no-go", reason })
            )
          }
        />
      )}
    </li>
  )
}

const Part = ({
  heading,
  children,
}: {
  heading: string
  children: ReactNode
}): JSX.Element => (
  <section className="flex flex-col gap-2">
    <h2 className={sectionHeading}>{heading}</h2>
    <ul className="flex flex-col gap-2">{children}</ul>
  </section>
)

const EarlierRow = ({
  ask,
  company,
}: {
  ask: Earlier
  company: Company
}): JSX.Element => {
  const id = useId()
  return (
    <li className="flex flex-col text-sm">
      <p id={id}>{W.ended(ask, company)}</p>
      <Link
        to="/jobs/brief/$outcomeId"
        params={{ outcomeId: ask.id }}
        aria-describedby={id}
        className="text-primary min-h-11 content-center self-start font-semibold underline underline-offset-2"
      >
        {W.openEarlier}
      </Link>
    </li>
  )
}

/** The page of the company that asked `askId`, as it stood when I opened it: only my own answer moves a row. */
export const CompanyScreen = ({
  askId,
}: {
  askId: string
}): JSX.Element | null => {
  const { state, drafts } = useJobs()
  const today = pacificDay(useMinuteClock())
  const find = (): CompanyPage | null =>
    companyPage(state, drafts, today, askId)
  const [opened, setOpened] = useState(find)
  // A phone still reading home's record may have it a moment later.
  const page = opened ?? find()
  if (opened === null && page !== null) setOpened(page)
  const [isNotKept, setIsNotKept] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const onAnswer = (isKept: boolean): void => {
    setIsNotKept(!isKept)
    // The row I was on is gone.
    if (isKept) title.current?.focus()
  }
  const hasAll = state.home.recordRead && state.home.recordLacks === 0
  // Once said, it stays while I look, whatever is read since.
  const [hasLacked, setHasLacked] = useState(!hasAll)
  if (!hasAll && !hasLacked) setHasLacked(true)
  const lacking = hasLacked && (
    <p className="text-muted-foreground text-xs">
      {hasAll ? CONCERN_WORDS.nowAll : CONCERN_WORDS.notAll}
    </p>
  )
  if (!hasAudience("apk")) return null
  if (page === null) {
    return (
      <div className="flex flex-col gap-4">
        <Trail under={[]} />
        <p className="text-muted-foreground text-sm">{W.none}</p>
        {lacking}
      </div>
    )
  }
  const { company, day, mine, ahead } = page
  const answers = answersOn(state, today)
  const waits = (id: string): boolean => {
    const answer = answers.get(id)
    return answer === undefined || goingThrough(answer)
  }
  const given = standingAnswers(state.log)
  const order = inOrder(
    mine.filter((a) => !given.has(a.id)),
    day
  )
  const earlier = earlierNow(state, page, today)
  const why = W.why(company)
  const card = (ask: Ask): JSX.Element => (
    <AskCard
      key={ask.id}
      ask={ask}
      which={W.which(company, ask.id)}
      today={today}
      canLetGo={isLate(ask, day)}
      onAnswer={onAnswer}
    />
  )
  return (
    <div className="flex flex-col gap-4">
      <Trail under={[]} here={company.name} />
      <Problem />
      {isNotKept && (
        <Notice tone="warning" onDismiss={() => setIsNotKept(false)}>
          {BRIEF_WORDS.notKept}
        </Notice>
      )}
      <div>
        <h1
          ref={title}
          tabIndex={-1}
          className="text-xl font-bold tracking-tight break-words outline-none"
        >
          {company.name}
        </h1>
        {W.jobs(company).map((job) => (
          <p key={job} className="text-muted-foreground text-sm">
            {job}
          </p>
        ))}
      </div>
      {order === null ? (
        ![...ahead].some(waits) && (
          <p className="text-muted-foreground text-sm">{W.nothing}</p>
        )
      ) : (
        <>
          <Part heading={W.next}>{card(order.next)}</Part>
          {order.late.length > 0 && (
            <Part heading={W.late}>{order.late.map(card)}</Part>
          )}
          {order.then.length > 0 && (
            <Part heading={W.then}>{order.then.map(card)}</Part>
          )}
        </>
      )}
      <ComingUp of={ahead} />
      {earlier.length > 0 && (
        <Part heading={W.earlier}>
          {earlier.map((ask) => (
            <EarlierRow key={ask.id} ask={ask} company={company} />
          ))}
        </Part>
      )}
      {why !== "" && <p className="text-muted-foreground text-xs">{why}</p>}
      {lacking}
    </div>
  )
}
