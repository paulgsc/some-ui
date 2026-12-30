/**
 * What waits on me on Jobs › Today (JC4, #4552), from the whole to the one:
 * the concerns, one concern's next steps, and one step's jobs, each a level
 * of its own the phone's Back leaves. A level with one choice is passed by,
 * and the trail above an ask still names it. An ask opens its own screen
 * (`./brief`), which nothing passes by.
 */
import type { JSX, ReactNode } from "react"
import { cn } from "@some-ui/core-utils"
import type { PageLink } from "@some-ui/shared"
import { CardLink, FigureCard } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"
import {
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Clock,
  Code,
  Handshake,
  MessageSquareText,
} from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { CONCERN_WORDS as W } from "@/lib/jobs/concern-words"
import type {
  Ask,
  Concern,
  Group,
  Level,
  NextStep,
  LevelSearch,
  Page,
} from "@/lib/jobs/concerns"
import {
  asksAt,
  byConcern,
  byStep,
  concernOf,
  isNear,
  opensConcern,
  opensStep,
  wayTo,
} from "@/lib/jobs/concerns"
import { sectionHeading } from "@/components/job-reading"

const ICON: Readonly<Record<Concern, LucideIcon>> = {
  interview: CalendarDays,
  assessment: Code,
  question: MessageSquareText,
  offer: Handshake,
  clarify: CircleHelp,
}

const ConcernIcon = ({ concern }: { concern: Concern }): JSX.Element => {
  const Icon = ICON[concern]
  return (
    <span
      aria-hidden
      className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg"
    >
      <Icon className="size-4.5" />
    </span>
  )
}

/** The way to a row's page: a level of Today's, or an ask's own screen. */
const To: PageLink<Page> = ({ page, children, ...props }) => {
  const way = wayTo(page)
  return "ask" in way ? (
    <Link
      to="/jobs/brief/$outcomeId"
      params={{ outcomeId: way.ask }}
      {...props}
    >
      {children}
    </Link>
  ) : (
    <Link to="/jobs" search={way.search} {...props}>
      {children}
    </Link>
  )
}

/** The mark that some of `asks` carry a date, and how many need me by tomorrow. */
const Dates = ({
  asks,
  today,
}: {
  asks: ReadonlyArray<Ask>
  today: string
}): JSX.Element | null => {
  if (asks.every((a) => a.day === null)) return null
  const near = asks.filter((a) => a.day !== null && isNear(a.day, today)).length
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-xs font-semibold tabular-nums",
        near > 0
          ? "bg-warning/20 text-foreground rounded-md px-1.5 py-0.5"
          : "text-muted-foreground"
      )}
    >
      <Clock aria-hidden className="size-3.5" />
      {near > 0 && <span aria-hidden>{near}</span>}
      <span className="sr-only">{W.clocked(near)}</span>
    </span>
  )
}

/** One concern or next step: its name, its dates and how many it holds. */
const GroupRow = ({
  name,
  concern,
  asks,
  page,
  today,
}: {
  name: string
  concern: Concern
  asks: ReadonlyArray<Ask>
  page: Page
  today: string
}): JSX.Element => (
  <FigureCard
    figure={{
      value: String(asks.length),
      label: name,
      opens: { kind: "open", page },
    }}
    Link={To}
    icon={<ConcernIcon concern={concern} />}
    mark={<Dates asks={asks} today={today} />}
  />
)

/** One job's ask, to choose among a step's: whose it is, and its day. */
const AskRow = ({ ask, today }: { ask: Ask; today: string }): JSX.Element => (
  <CardLink asChild>
    <To page={`ask:${ask.id}`}>
      <span
        aria-hidden
        className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold uppercase"
      >
        {[...ask.company].at(0)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold break-words">{ask.company}</span>
        <span className="text-muted-foreground text-xs break-words">
          {ask.role ?? W.noJob}
        </span>
        <span
          className={cn(
            "flex items-center gap-1 text-xs",
            ask.day !== null && isNear(ask.day, today)
              ? "font-semibold"
              : "text-muted-foreground"
          )}
        >
          {ask.day !== null && <Clock aria-hidden className="size-3.5" />}
          {W.when(ask, today)}
        </span>
      </span>
    </To>
  </CardLink>
)

/** The levels above where I am, each a way back to it. */
export const Trail = ({
  step,
  concern,
  here,
}: {
  concern: Concern
  /** The next step above this one, on an ask. */
  step?: NextStep
  /** This level's own name; none on an ask, whose heading says it. */
  here?: string
}): JSX.Element => {
  const above: ReadonlyArray<{ name: string; search: LevelSearch }> = [
    { name: W.today, search: {} },
    ...(here === W.concern[concern]
      ? []
      : [{ name: W.concern[concern], search: { concern } }]),
    ...(step === undefined ? [] : [{ name: W.step[step], search: { step } }]),
  ]
  return (
    <nav aria-label="Where you are">
      <ol className="flex flex-wrap items-center gap-x-1.5 text-sm">
        {above.map(({ name, search }, i) => (
          <li key={name} className="flex items-center gap-1.5">
            <Link
              to="/jobs"
              search={search}
              className="text-primary py-2 underline-offset-2 hover:underline"
            >
              {name}
            </Link>
            {(here !== undefined || i < above.length - 1) && (
              <ChevronRight
                aria-hidden
                className="text-muted-foreground size-3.5"
              />
            )}
          </li>
        ))}
        {here !== undefined && (
          <li aria-current="page" className="text-muted-foreground py-2">
            {here}
          </li>
        )}
      </ol>
    </nav>
  )
}

/** A level under Today: where it is, its name, and its rows. */
const LevelPage = ({
  concern,
  name,
  of,
  count,
  empty,
  children,
}: {
  concern: Concern
  name: string
  /** What its rows are, over them. */
  of: string
  count: number
  /** What it says with none to list; null when that isn't known. */
  empty: string | null
  children: ReactNode
}): JSX.Element => (
  <section className="flex flex-col gap-3">
    <Trail concern={concern} here={name} />
    <div className="flex items-center gap-3">
      <ConcernIcon concern={concern} />
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight break-words">{name}</h2>
        <p className="text-muted-foreground text-sm">
          {count === 0 ? empty : W.open(count)}
        </p>
      </div>
    </div>
    {count > 0 && <h3 className={sectionHeading}>{of}</h3>}
    <ul className="flex flex-col gap-2">{children}</ul>
  </section>
)

/** Every concern that holds an ask, and how many wait in all. */
const AllConcerns = ({
  asks,
  today,
}: {
  asks: ReadonlyArray<Ask>
  today: string
}): JSX.Element => (
  <section className="flex flex-col gap-3">
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">{W.heading}</h2>
        <span className="text-2xl font-bold tabular-nums">{asks.length}</span>
      </div>
      <p className="text-muted-foreground text-sm">{W.first}</p>
    </div>
    <ul className="flex flex-col gap-2">
      {byConcern(asks).map((group: Group<Concern>) => (
        <li key={group.key}>
          <GroupRow
            name={W.concern[group.key]}
            concern={group.key}
            asks={group.asks}
            page={opensConcern(group)}
            today={today}
          />
        </li>
      ))}
    </ul>
    {asks.some((a) => a.day !== null) && (
      <p className="text-muted-foreground text-xs">{W.clock}</p>
    )}
  </section>
)

/** What waits on me, at `level`. Its levels are the phone's alone (the `apk` audience). */
export const Concerns = ({
  asks,
  level,
  today,
  empty,
}: {
  asks: ReadonlyArray<Ask>
  level: Level
  today: string
  /** What a level with none to list says; null when that isn't known. */
  empty: string | null
}): JSX.Element | null => {
  if (!hasAudience("apk")) return null
  if (level.at === "concerns") return <AllConcerns asks={asks} today={today} />
  if (level.at === "steps") {
    const { concern } = level
    const groups = byStep(asks, concern)
    return (
      <LevelPage
        concern={concern}
        name={W.concern[concern]}
        of={W.byStep}
        count={asksAt(asks, level).length}
        empty={empty}
      >
        {groups.map((group) => (
          <li key={group.key}>
            <GroupRow
              name={W.step[group.key]}
              concern={concern}
              asks={group.asks}
              page={opensStep(group)}
              today={today}
            />
          </li>
        ))}
      </LevelPage>
    )
  }
  const own = asksAt(asks, level)
  return (
    <LevelPage
      concern={concernOf(level.step)}
      name={W.step[level.step]}
      of={W.byJob}
      count={own.length}
      empty={empty}
    >
      {own.map((ask) => (
        <li key={ask.id}>
          <AskRow ask={ask} today={today} />
        </li>
      ))}
    </LevelPage>
  )
}
