/**
 * Jobs › Record's applications: each card wearing its course (`courseOf`),
 * and the list found, filtered, sorted and pivoted (`lib/jobs/record-view`).
 * Each outcome a card lists can be taken back (`outcome-withdrawn`), and
 * one whose next step is mine can be said done (`answered`; one set for a day to come is then in the diary,
 * JT9). Today opens on
 * those cards while any waits on me.
 *
 * The filter's chips are the chart's legend, so each colour is named beside
 * a count. The colours are the dataviz reference's categorical slots, in an
 * order checked for colour-blind separation on Mochi's card and on a dark
 * surface; three sit under 3:1 on the light card, so every segment wide
 * enough carries its count and the chart has a table view.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { cn } from "@some-ui/core-utils"
import { Badge, Button, Input, useConfirmSheet } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { X } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import { goingBriefs, stepKindOf } from "@/lib/jobs/briefs"
import type { Owed } from "@/lib/jobs/course"
import { noticeBoard } from "@/lib/jobs/course"
import type {
  Outlook,
  Pivot,
  PivotGroup,
  Row,
  Sort,
  Stand,
} from "@/lib/jobs/record-view"
import {
  countStands,
  matching,
  outcomesIn,
  pivotRows,
  PIVOTS,
  rowsIn,
  sortRows,
  SORTS,
  standsIn,
} from "@/lib/jobs/record-view"
import {
  allStands,
  applicationLine,
  courseBadge,
  askSays,
  courseSays,
  findApplication,
  heardSince,
  noneMatch,
  nothingAhead,
  outcomeLabels,
  outcomeOn,
  outlookSwitch,
  pivotHeading,
  pivotKey,
  pivotLabels,
  pivotSays,
  recordedOutcomes,
  saidGoingOn,
  showAs,
  sortHeading,
  sortLabels,
  standFilter,
  standLabels,
  takeBack,
  takeBackAsk,
  takeBackWhy,
  whatHappenedSince,
} from "@/lib/jobs/words"
import { Chips } from "@/components/chips"
import { sectionHeading } from "@/components/job-reading"

import { BoardNotice, BoardOf } from "./board-notice"
import { BriefLink } from "./brief-links"
import { DidMyPart } from "./did-my-part"
import { useJobs } from "./parts"

/** Each stand's colour: light on the card, stepped for a dark one. */
const SWATCH: Readonly<Record<Stand, string>> = {
  waiting: "bg-[#2a78d6] dark:bg-[#3987e5]",
  heard: "bg-[#eb6834] dark:bg-[#d95926]",
  offer: "bg-[#1baf7a] dark:bg-[#199e70]",
  rejected: "bg-[#eda100] dark:bg-[#c98500]",
  silent: "bg-[#e87ba4] dark:bg-[#d55181]",
  applying: "bg-[#6250d6] dark:bg-[#9085e9]",
  unsent: "bg-muted-foreground/45 dark:bg-muted-foreground/75",
}

/** A segment narrower than this share of the widest bar carries no count. */
const LABEL_SHARE = 0.12

export const Applications = ({
  rows,
  today,
}: {
  rows: ReadonlyArray<Row>
  today: string
}): JSX.Element => {
  const [find, setFind] = useState("")
  const [stand, setStand] = useState<Stand | null>(null)
  const [sort, setSort] = useState<Sort>("newest")
  const [outlook, setOutlook] = useState<Outlook>("ahead")
  const stands = standsIn(outlook)
  const found = matching(rowsIn(rows, outlook), find)
  const counts = countStands(found)
  const shown = sortRows(
    stand === null ? found : found.filter((r) => r.stand === stand),
    sort
  )
  return (
    <section className="flex flex-col gap-3">
      <h2 className={sectionHeading}>Applications</h2>
      <Input
        type="search"
        value={find}
        placeholder={findApplication}
        aria-label={findApplication}
        onChange={(e) => setFind(e.target.value)}
      />
      <Chips
        label={standFilter}
        options={[
          ["all", `${allStands} ${found.length}`],
          ...stands.map(
            (s) =>
              [
                s,
                <>
                  <span
                    aria-hidden
                    className={cn("size-2.5 rounded-full", SWATCH[s])}
                  />
                  {standLabels[s]} {counts[s]}
                </>,
              ] as const
          ),
        ]}
        pressed={(s) => s === (stand ?? "all")}
        disabled={(s) => s !== "all" && s !== stand && counts[s] === 0}
        onToggle={(s) => setStand(s === "all" || s === stand ? null : s)}
      />
      <Button
        type="button"
        size="sm"
        variant="link"
        className="text-muted-foreground self-start px-0"
        onClick={() => {
          setOutlook(outlook === "every" ? "ahead" : "every")
          setStand(null)
        }}
      >
        {outlookSwitch(outlook === "every")}
      </Button>
      <PivotChart rows={found} selected={stand} stands={stands} />
      <Chips
        label={sortHeading}
        options={SORTS.map((s) => [s, sortLabels[s]] as const)}
        pressed={(s) => s === sort}
        onToggle={setSort}
      />
      {shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {find.trim() === "" && stand === null && outlook === "ahead"
            ? nothingAhead
            : noneMatch}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((r) => (
            <ApplicationCard
              key={r.application.key}
              row={r}
              outlook={outlook}
              today={today}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** The rows pivoted by week, month or company, as stacked bars or a table. */
const PivotChart = ({
  rows,
  selected,
  stands,
}: {
  rows: ReadonlyArray<Row>
  selected: Stand | null
  stands: ReadonlyArray<Stand>
}): JSX.Element => {
  const [pivot, setPivot] = useState<Pivot>("week")
  const [table, setTable] = useState(false)
  const [tapped, setTapped] = useState<string | null>(null)
  const groups = pivotRows(rows, pivot)
  const widest = Math.max(1, ...groups.map((g) => g.total))
  const named = groups.map((g) => ({ ...g, name: pivotKey(pivot, g.key) }))
  const shownGroup = named.find((g) => g.name === tapped)
  return (
    <div className="bg-card flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{pivotHeading}</h3>
        <Button
          type="button"
          size="sm"
          variant="link"
          className="text-muted-foreground px-0"
          onClick={() => setTable((t) => !t)}
        >
          {showAs(table)}
        </Button>
      </div>
      <Chips
        label={pivotHeading}
        options={PIVOTS.map((p) => [p, pivotLabels[p]] as const)}
        pressed={(p) => p === pivot}
        onToggle={(p) => {
          setPivot(p)
          setTapped(null)
        }}
      />
      {table ? (
        <PivotTable pivot={pivot} groups={groups} stands={stands} />
      ) : (
        <ul className="flex flex-col gap-1">
          {named.map((g) => {
            const says = pivotSays(g.name, g.counts)
            return (
              <li key={g.name}>
                <button
                  type="button"
                  aria-label={says}
                  aria-pressed={tapped === g.name}
                  onClick={() => setTapped(tapped === g.name ? null : g.name)}
                  className="hover:bg-muted/60 aria-pressed:bg-muted/60 flex w-full flex-col gap-1 rounded-md p-1 text-left"
                >
                  <span className="flex w-full items-baseline justify-between gap-2 text-xs">
                    <span className="truncate">{g.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {g.total}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="flex h-6 gap-0.5"
                    style={{ width: `${(g.total / widest) * 100}%` }}
                  >
                    {stands
                      .filter((s) => g.counts[s] > 0)
                      .map((s) => (
                        <span
                          key={s}
                          className={cn(
                            "flex min-w-1 items-center justify-center rounded-[4px] text-[11px] font-semibold text-black tabular-nums",
                            SWATCH[s],
                            selected !== null && selected !== s && "opacity-30"
                          )}
                          style={{ flexGrow: g.counts[s], flexBasis: 0 }}
                        >
                          {g.counts[s] / widest >= LABEL_SHARE
                            ? g.counts[s]
                            : null}
                        </span>
                      ))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {/* What the bar tapped holds, asked for: it opens below the bars, so
          the bar under the thumb stays put (HS1). */}
      {shownGroup && !table ? (
        <p className="text-muted-foreground line-clamp-2 text-xs">
          {pivotSays(shownGroup.name, shownGroup.counts)}
        </p>
      ) : null}
    </div>
  )
}

const PivotTable = ({
  pivot,
  groups,
  stands,
}: {
  pivot: Pivot
  groups: ReadonlyArray<PivotGroup>
  stands: ReadonlyArray<Stand>
}): JSX.Element => (
  <div className="overflow-x-auto">
    <table className="w-full text-xs tabular-nums">
      <thead>
        <tr className="text-muted-foreground">
          <th scope="col" className="py-1 pr-2 text-left font-normal">
            {pivotLabels[pivot]}
          </th>
          {stands.map((s) => (
            <th
              key={s}
              scope="col"
              className="px-1 py-1 text-right font-normal"
            >
              {standLabels[s]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => {
          const name = pivotKey(pivot, g.key)
          return (
            <tr key={name} className="border-t">
              <th scope="row" className="py-1 pr-2 text-left font-normal">
                {name}
              </th>
              {stands.map((s) => (
                <td key={s} className="px-1 py-1 text-right">
                  {g.counts[s] || "–"}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  </div>
)

/**
 * One ask of an application that waits on me: what it is and the day it
 * came, the way into its deck, and a way to say I did it.
 */
const OpenAsk = ({
  ask: { id, event, on },
  company,
}: {
  ask: Owed
  company: string
}): JSX.Element => {
  const { state } = useJobs()
  const saysId = useId()
  const says = askSays(event, on, stepKindOf(state, id))
  return (
    <li className="flex flex-col gap-2 border-t pt-2">
      <p id={saysId} className="text-sm">
        {says}
      </p>
      <BoardNotice board={noticeBoard(state.log, id)} />
      <BriefLink
        outcomeId={id}
        bare={BRIEF_WORDS.answer}
        describedBy={saysId}
      />
      <DidMyPart
        outcomeId={id}
        company={company}
        says={says}
        describedBy={saysId}
      />
    </li>
  )
}

/**
 * One application's card: where it stands, what was recorded (each can be
 * taken back), what can still be recorded, and every ask of it that waits
 * on me (`OpenAsk`).
 */
const ApplicationCard = ({
  row: { application: a, course },
  outlook,
  today,
}: {
  row: Row
  outlook: Outlook
  today: string
}): JSX.Element => {
  const jobs = phoneJobs()
  const { state } = useJobs()
  const [reopened, setReopened] = useState(false)
  const { ask, sheet } = useConfirmSheet()
  // An offer ends the application, but its answer is still the owner's.
  const { owed } = course
  const settled =
    (course.kind === "ended" || course.kind === "unsent") && owed.length === 0
  const offered = outcomesIn(
    course.kind === "waiting" || (course.kind === "ended" && reopened)
      ? course.next
      : [],
    outlook
  )
  const recorded = outcomesIn(a.outcomes, outlook)
  // By what the card names: the line going would tell of one it doesn't (JT8).
  const says = courseSays(course, recorded.length > 0 || a.goingOn !== null)
  const going = goingBriefs(
    state,
    a.outcomes.map((o) => o.id),
    today
  )
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-xl border p-3",
        course.kind === "waiting" && "border-primary/50 bg-card",
        settled && "bg-muted/60 border-dashed"
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        {hasAudience("apk") && a.via === "pick" ? (
          <Link
            to="/jobs/pick/$day/$pickId"
            params={{ day: a.day, pickId: a.pick.id }}
            className={cn(
              "text-sm font-semibold underline-offset-2 hover:underline",
              settled && "text-muted-foreground"
            )}
          >
            {a.title}
          </Link>
        ) : (
          <span
            className={cn(
              "text-sm font-semibold",
              settled && "text-muted-foreground"
            )}
          >
            {a.title}
          </span>
        )}
        <Badge
          variant={
            course.kind === "waiting" || owed.length > 0
              ? "default"
              : settled
                ? "outline"
                : "secondary"
          }
        >
          {courseBadge(course)}
        </Badge>
      </div>
      <span className="text-muted-foreground text-xs">
        {applicationLine(a)}
      </span>
      {/* Over all that changes, so it never moves for what isn't shown. */}
      {a.goingOn !== null && (
        <p className="text-sm">{saidGoingOn(a.goingOn)}</p>
      )}
      {recorded.length > 0 && (
        <div
          role="group"
          aria-label={recordedOutcomes}
          className="flex flex-wrap gap-1"
        >
          {recorded.map((o) => (
            <Button
              key={o.id}
              type="button"
              size="sm"
              variant="ghost"
              className={cn(
                "h-7 gap-1 rounded-full border px-2.5 text-xs font-normal",
                settled && "text-muted-foreground"
              )}
              onClick={() =>
                ask({
                  title: takeBackAsk(outcomeOn(o.event, o.on)),
                  description: takeBackWhy,
                  confirm: takeBack,
                  onConfirm: () => jobs.withdrawOutcome(o.id),
                })
              }
            >
              {outcomeOn(o.event, o.on)}
              <BoardOf board={noticeBoard(state.log, o.id)} />
              <X aria-hidden className="size-3 opacity-60" />
            </Button>
          ))}
        </div>
      )}
      {says && <p className="text-muted-foreground text-xs">{says}</p>}
      {going.map((id) => (
        <BriefLink
          key={id}
          outcomeId={id}
          asked={a.outcomes.find((o) => o.id === id)?.on}
        />
      ))}
      {owed.length > 0 && (
        <ul className="flex flex-col gap-2">
          {owed.map((ask) => (
            <OpenAsk key={ask.id} ask={ask} company={a.company} />
          ))}
        </ul>
      )}
      {offered.length > 0 && (
        <div
          role="group"
          aria-label={whatHappenedSince}
          className="flex flex-wrap gap-1.5"
        >
          {offered.map((event) => (
            <Button
              key={event}
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => {
                if (jobs.addOutcome(a.fingerprint, event)) setReopened(false)
              }}
            >
              {outcomeLabels[event]}
            </Button>
          ))}
        </div>
      )}
      {course.kind === "ended" &&
        outcomesIn(course.next, outlook).length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="link"
            className="text-muted-foreground self-start px-0"
            aria-expanded={reopened}
            onClick={() => setReopened((open) => !open)}
          >
            {heardSince(reopened)}
          </Button>
        )}
      {sheet}
    </li>
  )
}
