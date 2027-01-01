/**
 * The way into a next step's deck (JOBMAIL-STEP), and Today's list of the
 * steps I scheduled and haven't done.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { useOpenedDay } from "@/lib/clock"
import { phoneJobs } from "@/lib/jobs"
import { ASK_WORDS } from "@/lib/jobs/ask-words"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import type { Booked } from "@/lib/jobs/briefs"
import {
  answersOn,
  booked,
  goingThrough,
  isMeeting,
  stepKindOf,
} from "@/lib/jobs/briefs"
import { sectionHeading } from "@/components/job-reading"

import { MailSays } from "./ask-slides"
import { useJobs } from "./parts"

const NONE: ReadonlySet<string> = new Set()

const LINK =
  "text-primary self-start text-sm font-semibold underline underline-offset-2"

/**
 * The way into the deck of the reply `outcomeId`, naming its kind of step
 * and the day `asked` when given. Until it has come, `bare` leads to where I answer it, and
 * without `bare` there is nothing.
 */
export const BriefLink = ({
  outcomeId,
  asked,
  bare,
  describedBy,
}: {
  outcomeId: string
  asked?: string
  bare?: string
  describedBy?: string
}): JSX.Element | null => {
  const { state } = useJobs()
  const kind = stepKindOf(state, outcomeId)
  // The deck is the phone's alone (the `apk` audience).
  if (!hasAudience("apk") || (kind === null && bare === undefined)) return null
  return (
    <Link
      to="/jobs/brief/$outcomeId"
      params={{ outcomeId }}
      aria-describedby={describedBy}
      className={LINK}
    >
      {kind === null
        ? bare
        : asked === undefined
          ? W.read
          : W.readOf(kind, asked)}
    </Link>
  )
}

/** On a booked step, that its job asked something since, and the way to it. */
const Newer = ({
  ask,
  describedBy,
}: {
  ask: string | null
  describedBy: string
}): JSX.Element | null =>
  ask === null ? null : (
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      {W.newer}
      <Link
        to="/jobs/brief/$outcomeId"
        params={{ outcomeId: ask }}
        aria-describedby={describedBy}
        className={LINK}
      >
        {W.seeNewer}
      </Link>
    </p>
  )

/** One step I'm going through with, or that they called off. */
const BookedRow = ({
  row,
  onNotKept,
}: {
  row: Booked
  onNotKept: (isNotKept: boolean) => void
}): JSX.Element => {
  const id = useId()
  const { outcomeId, appointment, beside, standing } = row
  return (
    <li className="bg-card flex flex-col gap-2 rounded-xl border p-3">
      <span id={id} className="text-sm font-semibold">
        {row.company === null
          ? ASK_WORDS.unlisted
          : W.title(row.company, row.role)}
      </span>
      <span className="text-muted-foreground text-xs">
        {standing === "called-off" ? W.calledOff : W.booked(row.kind, row.on)}
      </span>
      <MailSays beside={beside} appointment={appointment} describedBy={id} />
      <Newer ask={row.newer} describedBy={id} />
      <div className="flex flex-wrap items-center gap-3">
        <span>
          <BriefLink
            outcomeId={outcomeId}
            bare={W.changeMind}
            describedBy={id}
          />
        </span>
        {standing !== "called-off" && !row.isTooSoon && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-describedby={id}
            onClick={() =>
              onNotKept(
                !phoneJobs().answerOutcome(outcomeId, { answer: "done" })
              )
            }
          >
            {W.doneBooked}
          </Button>
        )}
      </div>
    </li>
  )
}

type ComingUpProps = {
  /** Those Today lists as awaiting a day, so not here too. */
  elsewhere?: ReadonlySet<string>
  only?: "all" | "appointments"
  /** Those of one company alone, on its own page. */
  of?: ReadonlySet<string>
}

/**
 * Each step I scheduled and haven't said is done, soonest first, with the way
 * back into its deck for their page: the calls and interviews alone over
 * Interview's practice, every one on Today. A step I
 * scheduled no longer waits on me to decide, so this is where it is, until
 * its day has gone by (#4769). The
 * rows shown as it opened hold still while it is open (HS1, C1961); one
 * leaves when I say it's done or not for me.
 */
export const ComingUp = ({
  elsewhere = NONE,
  only = "all",
  of,
}: ComingUpProps): JSX.Element | null => {
  const { state } = useJobs()
  const day = useOpenedDay()
  // Read once, as it opens: the rows this visit shows, each as it stood. No
  // news and no midnight moves one; my own answer takes it off. Come back to
  // on another day, it is read again.
  const [{ day: readOn, rows: shown }, setShown] = useState(() => ({
    day,
    rows: booked(state, day),
  }))
  if (readOn !== day) setShown({ day, rows: booked(state, day) })
  // One that awaited a day while I looked comes here, after those, once it has
  // one, and is held for nothing else.
  const [awaited, setAwaited] = useState<ReadonlySet<string>>(NONE)
  if ([...elsewhere].some((id) => !awaited.has(id)))
    setAwaited(new Set([...awaited, ...elsewhere]))
  const listed = [
    ...shown.filter((b) => !awaited.has(b.outcomeId)),
    ...(awaited.size === 0 ? [] : booked(state, day)).filter((b) =>
      awaited.has(b.outcomeId)
    ),
  ]
  const [notKept, setNotKept] = useState(false)
  const answers = answersOn(state, day)
  const rows = listed.filter((b) => {
    const mine = answers.get(b.outcomeId)
    return (
      !elsewhere.has(b.outcomeId) &&
      (of === undefined || of.has(b.outcomeId)) &&
      (mine === undefined || goingThrough(mine)) &&
      (only === "all" || isMeeting(state, b))
    )
  })
  if (!hasAudience("apk") || rows.length === 0) return null
  return (
    <>
      {notKept && (
        <Notice tone="warning" onDismiss={() => setNotKept(false)}>
          {W.notKept}
        </Notice>
      )}
      <section className="flex flex-col gap-2">
        <h2 className={sectionHeading}>
          {only === "all" ? W.comingUp : W.appointments}
        </h2>
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <BookedRow key={row.outcomeId} row={row} onNotKept={setNotKept} />
          ))}
        </ul>
      </section>
    </>
  )
}
