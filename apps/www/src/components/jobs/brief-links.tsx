/**
 * The way into a next step's deck (JOBMAIL-STEP), and Today's list of the
 * steps I scheduled and haven't done.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import { booked, stepKindOf } from "@/lib/jobs/briefs"

import { useJobs } from "./parts"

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

/**
 * Today's "Coming up": each step I scheduled and haven't said is done,
 * soonest first, with the way back into its deck for their page. A step I
 * scheduled no longer waits on me to decide, so this is where it is. The
 * rows shown as Today opened hold still while it is open (HS1, as Waits on
 * you's do, C1961); one leaves when I say it's done.
 */
export const ComingUp = ({
  elsewhere,
}: {
  /** Those Today lists as awaiting a day, so not here too. */
  elsewhere: ReadonlySet<string>
}): JSX.Element | null => {
  const { state } = useJobs()
  const ids = useId()
  // Read once, as Today opens: the rows this visit shows.
  const [shown] = useState<ReadonlyMap<string, string | null>>(
    () => new Map(booked(state).map((b) => [b.outcomeId, b.newer]))
  )
  // One that awaited a day while I looked comes here once it has one, and is
  // held for nothing else.
  const [awaited, setAwaited] = useState<ReadonlySet<string>>(new Set())
  if ([...elsewhere].some((id) => !awaited.has(id)))
    setAwaited(new Set([...awaited, ...elsewhere]))
  const [notKept, setNotKept] = useState(false)
  const held = new Set([...shown.keys()].filter((id) => !awaited.has(id)))
  const rows = booked(state, held).filter(
    ({ outcomeId: id }) =>
      (held.has(id) || awaited.has(id)) && !elsewhere.has(id)
  )
  if (!hasAudience("apk") || rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{W.comingUp}</h2>
      {notKept && (
        <Notice tone="warning" onDismiss={() => setNotKept(false)}>
          {W.notKept}
        </Notice>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((b) => (
          <li
            key={b.outcomeId}
            className="bg-card flex flex-col gap-2 rounded-xl border p-3"
          >
            <span
              id={`${ids}-${b.outcomeId}`}
              className="text-sm font-semibold"
            >
              {W.title(b.company, b.role)}
            </span>
            <span className="text-muted-foreground text-xs">
              {W.booked(b.kind, b.on)}
            </span>
            <Newer
              ask={shown.get(b.outcomeId) ?? null}
              describedBy={`${ids}-${b.outcomeId}`}
            />
            <div className="flex flex-wrap items-center gap-3">
              <BriefLink
                outcomeId={b.outcomeId}
                bare={W.changeMind}
                describedBy={`${ids}-${b.outcomeId}`}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-describedby={`${ids}-${b.outcomeId}`}
                onClick={() =>
                  setNotKept(
                    !phoneJobs().answerOutcome(b.outcomeId, { answer: "done" })
                  )
                }
              >
                {W.doneBooked}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
