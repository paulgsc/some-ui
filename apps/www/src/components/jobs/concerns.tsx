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
  Bookmark,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Clock,
  Code,
  Handshake,
  Hourglass,
  MessageSquareText,
  PencilLine,
} from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { CONCERN_WORDS as W } from "@/lib/jobs/concern-words"
import type {
  Ask,
  Concern,
  Group,
  Level,
  LevelSearch,
  Page,
  Work,
} from "@/lib/jobs/concerns"
import {
  asksAt,
  byConcern,
  byStep,
  byWork,
  concernOf,
  isNear,
  newOf,
  opensConcern,
  opensStep,
  opensWork,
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

const WORK_ICON: Readonly<Record<Work, LucideIcon>> = {
  started: PencilLine,
  later: Bookmark,
  awaiting: Hourglass,
}

const GroupIcon = ({ icon: Icon }: { icon: LucideIcon }): JSX.Element => (
  <span
    aria-hidden
    className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg"
  >
    <Icon className="size-4.5" />
  </span>
)

/** The way to a row's page: a level of Today's, or an ask's own screen. */
export const To: PageLink<Page> = ({ page, children, ...props }) => {
  const way = wayTo(page)
  if ("company" in way) {
    return (
      <Link
        to="/jobs/company/$askId"
        params={{ askId: way.company }}
        {...props}
      >
        {children}
      </Link>
    )
  }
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
export const Dates = ({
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
  icon,
  asks,
  page,
  today,
}: {
  name: string
  icon: LucideIcon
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
    icon={<GroupIcon icon={icon} />}
    mark={<Dates asks={asks} today={today} />}
  />
)

/** One job's ask, to choose among a step's: whose it is, and its day. */
const AskRow = ({
  ask,
  today,
  hasStep,
}: {
  ask: Ask
  today: string
  /** Whether it says its next step: what I began or put aside is of every kind, and one I booked has none left. */
  hasStep: boolean
}): JSX.Element => (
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
        {hasStep && <span className="text-xs">{W.step[ask.step]}</span>}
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

type Above = { readonly name: string; readonly search: LevelSearch }

/** The levels an ask is under, below Today: its work's, or its concern's and step's. */
export function levelsOf({
  at,
  step,
}: Pick<Ask, "at" | "step">): ReadonlyArray<Above> {
  if (at !== "new") return [{ name: W.work[at], search: { work: at } }]
  const concern = concernOf(step)
  return [
    { name: W.concern[concern], search: { concern } },
    { name: W.step[step], search: { step } },
  ]
}

/** The levels above where I am, Today first, each a way back to it. */
export const Trail = ({
  under,
  here,
}: {
  /** The levels between Today and here. */
  under: ReadonlyArray<Above>
  /** This level's own name; none on an ask, whose heading says it. */
  here?: string
}): JSX.Element => {
  const above = [{ name: W.today, search: {} }, ...under]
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
  icon,
  under = [],
  name,
  of,
  count,
  empty,
  says = W.open,
  children,
}: {
  icon: LucideIcon
  under?: ReadonlyArray<Above>
  name: string
  /** What its rows are, over them. */
  of: string
  count: number
  /** What it says with none to list; null when that isn't known. */
  empty: string | null
  /** How many it lists. */
  says?: (count: number) => string
  children: ReactNode
}): JSX.Element => (
  <section className="flex flex-col gap-3">
    <Trail under={under} here={name} />
    <div className="flex items-center gap-3">
      <GroupIcon icon={icon} />
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight break-words">{name}</h2>
        <p className="text-muted-foreground text-sm">
          {count === 0 ? empty : says(count)}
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
  lead,
}: {
  asks: ReadonlyArray<Ask>
  today: string
  lead: ReactNode
}): JSX.Element => (
  <section className="flex flex-col gap-3">
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">{W.heading}</h2>
        <span className="text-2xl font-bold tabular-nums">{asks.length}</span>
      </div>
      <p className="text-muted-foreground text-sm">{W.first}</p>
    </div>
    {lead}
    <ul className="flex flex-col gap-2">
      {byConcern(asks).map((group: Group<Concern>) => (
        <li key={group.key}>
          <GroupRow
            name={W.concern[group.key]}
            icon={ICON[group.key]}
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

/** What I began, put aside or booked with no day yet, each its own row, none in the count of what is new. */
export const YourWork = ({
  asks,
  today,
}: {
  asks: ReadonlyArray<Ask>
  today: string
}): JSX.Element | null => {
  const groups = byWork(asks)
  return groups.length === 0 || !hasAudience("apk") ? null : (
    <section className="flex flex-col gap-2">
      <h2 className={sectionHeading}>{W.yourWork}</h2>
      <ul className="flex flex-col gap-2">
        {groups.map((group) => (
          <li key={group.key}>
            <GroupRow
              name={W.work[group.key]}
              icon={WORK_ICON[group.key]}
              asks={group.asks}
              page={opensWork(group)}
              today={today}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** What waits on me, at `level`. Its levels are the phone's alone (the `apk` audience). */
export const Concerns = ({
  asks,
  level,
  today,
  empty,
  lead = null,
}: {
  asks: ReadonlyArray<Ask>
  level: Level
  today: string
  /** What a level with none to list says; null when that isn't known. */
  empty: string | null
  /** What goes over the concerns: the companies that ask several things. */
  lead?: ReactNode
}): JSX.Element | null => {
  if (!hasAudience("apk")) return null
  if (level.at === "concerns") {
    return <AllConcerns asks={newOf(asks)} today={today} lead={lead} />
  }
  if (level.at === "steps") {
    const { concern } = level
    const groups = byStep(asks, concern)
    return (
      <LevelPage
        icon={ICON[concern]}
        name={W.concern[concern]}
        of={W.byStep}
        count={asksAt(asks, level).length}
        empty={empty}
      >
        {groups.map((group) => (
          <li key={group.key}>
            <GroupRow
              name={W.step[group.key]}
              icon={ICON[concern]}
              asks={group.asks}
              page={opensStep(group)}
              today={today}
            />
          </li>
        ))}
      </LevelPage>
    )
  }
  const isWork = level.at === "work"
  const own = asksAt(asks, level)
  return (
    <LevelPage
      icon={isWork ? WORK_ICON[level.work] : ICON[concernOf(level.step)]}
      under={
        isWork ? [] : levelsOf({ at: "new", step: level.step }).slice(0, 1)
      }
      name={isWork ? W.work[level.work] : W.step[level.step]}
      says={isWork && level.work === "awaiting" ? W.answered : W.open}
      of={W.byJob}
      count={own.length}
      empty={empty}
    >
      {own.map((ask) => (
        <li key={ask.id}>
          <AskRow
            ask={ask}
            today={today}
            hasStep={isWork && level.work !== "awaiting"}
          />
        </li>
      ))}
    </LevelPage>
  )
}
