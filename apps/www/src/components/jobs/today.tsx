/**
 * Jobs › Today: first what waits on me (a reply, a screen, an interview or
 * an offer), while anything does, with today's picks one step behind it.
 * Then what I have done today, one pick to go on with and
 * what is ready for its form. Every other pick, and how they were picked,
 * sit behind a tap. Today counts what is done, never what is left, and its
 * words are `lib/jobs/words`.
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useMemo, useState } from "react"
import { dayOf } from "@some-ui/core-utils"
import type { Offer } from "@some-ui/engagement"
import { pageVisit, watchVisit } from "@some-ui/engagement"
import type { Digest, Pick } from "@some-ui/job-desk"
import {
  digestFindings,
  MAX_NOTE,
  MAX_OPEN_PICKS,
  pacificDay,
  TRACKS,
} from "@some-ui/job-desk"
import { useShelf } from "@some-ui/react-hooks"
import { Badge, Button, CardLink, Notice, Textarea } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Check } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock } from "@/lib/clock"
import { usePlace } from "@/lib/engagement-places"
import { phoneJobs } from "@/lib/jobs"
import { isFromMail } from "@/lib/jobs/briefs"
import {
  applicationsOf,
  courseOf,
  owedOf,
  waitingReplies,
} from "@/lib/jobs/course"
import { currentDigest, disagreed, kitOf, placesFull } from "@/lib/jobs/digests"
import type { JobsState } from "@/lib/jobs/model"
import { morningOf, offersDrive } from "@/lib/jobs/morning"
import { pickOffer, TODAY_PLACES } from "@/lib/jobs/offers"
import type { PickAffordance } from "@/lib/jobs/offers"
import type { Row } from "@/lib/jobs/record-view"
import { rowOf, waitingOnYou } from "@/lib/jobs/record-view"
import {
  decisionOf,
  openOf,
  picksStanding,
  progressOf,
  standingOf,
} from "@/lib/jobs/standing"
import { doneOn, nextPick } from "@/lib/jobs/today"
import {
  answersDrafted,
  breaksRules,
  coverLetterDrafted,
  detailsToPaste,
  doneToday,
  fitWord,
  heldOver,
  holdsPlace,
  howPicked,
  keepWhy,
  lapsedBeforeHeard,
  lapsedEarlier,
  lapsedList,
  leftOut,
  newerHeld,
  notToday,
  onToNewPicks,
  openIt,
  openOfTrack,
  pickedForYou,
  pickedFrom,
  pickState,
  readIt,
  readyHeading,
  resumeInHand,
  resumeToBuild,
  saidWouldHavePicked,
  seeAll,
  sendIt,
  showWaiting,
  stillOpen,
  trackHeading,
  waitsOnYouFirst,
  waitsOnYouHeading,
  waitsOnYouNow,
  whyItFits,
  wouldHavePicked,
} from "@/lib/jobs/words"
import { ScreenVisitContext, useScreenVisit } from "@/lib/screen-visit"
import { postingLine, sectionHeading } from "@/components/job-reading"

import { ApplicationCard } from "./applications"
import { ComingUp } from "./brief-links"
import { InboxWait } from "./inbox-waits"
import { MorningCard } from "./morning-card"
import { OpenDigest, Problem, useJourneyContext } from "./parts"

/**
 * A pick's place in Jobs: a link on the phone, plain elsewhere. With `card`,
 * the link is a card that opens it (`CardLink`, #3234); `className` is then
 * the plain card's look, for a build where nothing opens.
 */
/**
 * `affordance`'s offer of a pick, shown on the screen's visit while the
 * calling part is mounted (ENGAGE, WALK5's friction, C861).
 */
function useOfferOf(
  affordance: PickAffordance,
  day: string,
  pickId: string
): Offer {
  const visit = useScreenVisit()
  const offer = useMemo(
    () => pickOffer(affordance, day, pickId),
    [affordance, day, pickId]
  )
  const shelf = useMemo(() => [offer], [offer])
  useShelf(visit, offer.key, shelf)
  return offer
}

const ToPick = ({
  day,
  pick,
  card = false,
  className,
  children,
}: {
  day: string
  pick: Pick
  card?: boolean
  className: string
  children: ReactNode
}): JSX.Element => {
  const visit = useScreenVisit()
  const offer = useOfferOf("other-pick", day, pick.id)
  if (!hasAudience("apk")) return <div className={className}>{children}</div>
  const link = (
    <Link
      to="/jobs/pick/$day/$pickId"
      params={{ day, pickId: pick.id }}
      search={{ from: "other-pick" }}
      className={card ? undefined : className}
      onClick={() => visit?.take(offer)}
    >
      {children}
    </Link>
  )
  return card ? (
    <CardLink asChild className="flex-col items-stretch gap-1">
      {link}
    </CardLink>
  ) : (
    link
  )
}

/**
 * What is ready for the company's form, only what truly is: the résumé once
 * I said I have its PDF, and what the pick's kit holds. The résumé still to
 * build is said apart, unticked.
 */
function readiness(
  state: JobsState,
  day: string,
  pick: Pick
): { ready: Array<string>; resume: string | null } {
  const { kit } = kitOf(state, day, pick)
  const answers =
    kit.answers.length + kit.questions.filter((q) => q.draft !== null).length
  const variant =
    pick.resume.kind === "build" ? pick.resume.variant : pick.resume.fallback
  const progress = progressOf(state, day, pick.id)
  const inHand = progress.kind === "open" && progress.step >= 3
  return {
    ready: [
      ...(inHand ? [resumeInHand(variant)] : []),
      ...(kit.coverLetter === null ? [] : [coverLetterDrafted]),
      ...(answers === 0 ? [] : [answersDrafted(answers)]),
      ...(kit.fields.length === 0 ? [] : [detailsToPaste(kit.fields.length)]),
    ],
    resume: inHand ? null : resumeToBuild(variant),
  }
}

/** The one pick Today opens on, and what is ready for its form. */
const NextPick = ({
  state,
  day,
  pick,
}: {
  state: JobsState
  day: string
  pick: Pick
}): JSX.Element => {
  const { ready, resume } = readiness(state, day, pick)
  const untouched = decisionOf(state, day, pick.id) === null
  const pickRef = { day, pickId: pick.id, fingerprint: pick.fingerprint }
  const visit = useScreenVisit()
  const offer = useOfferOf("todays-pick", day, pick.id)
  const link = {
    to: "/jobs/pick/$day/$pickId",
    params: { day, pickId: pick.id },
    search: { from: "todays-pick" },
    onClick: (): void => visit?.take(offer),
  } as const
  return (
    <section className="bg-card flex flex-col gap-3 rounded-xl border p-4">
      <span className="text-muted-foreground text-xs">
        {pickedForYou} · {fitWord(pick.scores.fit)}
      </span>
      <h2 className="text-xl leading-tight font-bold">{pick.posting.title}</h2>
      <span className="text-muted-foreground text-sm">
        {postingLine(pick.posting)}
      </span>
      <p className="bg-muted rounded-xl p-3 text-sm">{pick.scores.fitWhy}</p>
      {ready.length > 0 && (
        <section className="flex flex-col gap-1.5 rounded-xl border p-3">
          <h3 className={sectionHeading}>{readyHeading}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {ready.map((line) => (
              <li key={line} className="flex items-center gap-2">
                <Check aria-hidden className="size-4 shrink-0" />
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}
      {resume !== null && (
        <p className="text-muted-foreground text-sm">{resume}</p>
      )}
      {hasAudience("apk") &&
        (untouched ? (
          <div className="grid grid-cols-2 gap-2">
            <Button asChild size="lg" variant="outline">
              <Link {...link}>{readIt}</Link>
            </Button>
            <Button asChild size="lg">
              <Link
                {...link}
                onClick={() => {
                  visit?.take(offer)
                  phoneJobs().record({ type: "taken", ...pickRef })
                }}
              >
                {sendIt}
              </Link>
            </Button>
          </div>
        ) : (
          <Button asChild size="lg">
            <Link {...link}>{openIt}</Link>
          </Button>
        ))}
    </section>
  )
}

const PickCard = ({
  state,
  day,
  pick,
}: {
  state: JobsState
  day: string
  pick: Pick
}): JSX.Element => {
  const today = pacificDay(useMinuteClock())
  const progress = standingOf(state, day, pick.id, today)
  return (
    <ToPick
      day={day}
      pick={pick}
      card
      className="bg-card flex flex-col gap-1 rounded-xl border p-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="leading-tight font-semibold">
          {pick.posting.title}
        </span>
        <Badge
          variant={
            progress.kind === "open" && progress.step === 0
              ? "outline"
              : "secondary"
          }
        >
          {pickState(progress)}
        </Badge>
      </div>
      <span className="text-muted-foreground text-xs">
        {postingLine(pick.posting)} · {fitWord(pick.scores.fit)}
      </span>
    </ToPick>
  )
}

/** Every pick of the digest on show, by track, behind one tap. */
const AllPicks = ({
  state,
  digest,
}: {
  state: JobsState
  digest: Digest
}): JSX.Element => {
  const [shown, setShown] = useState(false)
  return (
    <section className="flex flex-col gap-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        aria-expanded={shown}
        onClick={() => setShown((s) => !s)}
      >
        {seeAll(shown)}
      </Button>
      {shown &&
        TRACKS.map((track) => {
          const picks = digest.picks.filter((p) => p.track === track)
          if (picks.length === 0) return null
          return (
            <section key={track} className="flex flex-col gap-2">
              <h2 className={sectionHeading}>{trackHeading[track]}</h2>
              {picks.map((pick) => (
                <PickCard
                  key={pick.id}
                  state={state}
                  day={digest.day}
                  pick={pick}
                />
              ))}
            </section>
          )
        })}
    </section>
  )
}

/**
 * The places open picks hold: how many are open by track, earlier days'
 * picks still open, what the morning's picking found had lapsed, and
 * earlier days' lapsed picks, still there to open and decide.
 */
const Places = ({
  state,
  digest,
}: {
  state: JobsState
  digest: Digest
}): JSX.Element => {
  const today = pacificDay(useMinuteClock())
  const [showLapsed, setShowLapsed] = useState(false)
  const open = openOf(state, today)
  const recorded = digest.queue?.lapsed ?? []
  // A pick passed or debriefed here frees its place either way; one taken
  // and not ended takes its place back once the share arrives.
  const takenHere = recorded.filter((l) => {
    const progress = progressOf(state, l.day, l.pickId)
    return progress.kind === "open" && progress.step > 0
  }).length
  const untouched = recorded.filter(
    (l) => decisionOf(state, l.day, l.pickId) === null
  ).length
  const lapsed = picksStanding(state, today, "lapsed").filter(
    (l) => l.day !== digest.day
  )
  const earlier = [
    ...new Set(open.filter((o) => o.day !== digest.day).map((o) => o.day)),
  ]
  const queued = digest.queue?.open ?? []
  const held = queued.filter((p) => !p.closed)
  const full = placesFull(digest)
  return (
    <section className="flex flex-col gap-2">
      <p className="text-sm">
        {stillOpen(
          TRACKS.map((t) =>
            openOfTrack(
              t,
              open.filter((o) => o.pick.track === t).length,
              MAX_OPEN_PICKS[t]
            )
          )
        )}
      </p>
      <p className="text-muted-foreground text-xs">
        {holdsPlace}
        {held.length > 0 && ` ${heldOver(held.length, full)}`}
        {untouched > 0 && ` ${lapsedEarlier(untouched)}`}
        {takenHere > 0 && ` ${lapsedBeforeHeard(takenHere)}`}
      </p>
      {earlier.map((day) => (
        <div key={day} className="flex flex-col gap-1.5 border-t pt-2">
          <span className="text-xs font-semibold">{day}</span>
          <ul className="flex flex-col gap-1">
            {open
              .filter((o) => o.day === day)
              .map(({ pick }) => (
                <li key={pick.id}>
                  <ToPick
                    day={day}
                    pick={pick}
                    className="text-sm underline-offset-2 hover:underline"
                  >
                    {pick.posting.title} · {pick.posting.company} ·{" "}
                    {pickState(progressOf(state, day, pick.id))}
                  </ToPick>
                </li>
              ))}
          </ul>
        </div>
      ))}
      {lapsed.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            aria-expanded={showLapsed}
            onClick={() => setShowLapsed((shown) => !shown)}
          >
            {lapsedList(showLapsed, lapsed.length)}
          </Button>
          {showLapsed && (
            <ul className="flex flex-col gap-1">
              {lapsed.map(({ day, pick }) => (
                <li key={`${day}/${pick.id}`}>
                  <ToPick
                    day={day}
                    pick={pick}
                    className="text-sm underline-offset-2 hover:underline"
                  >
                    {day} · {pick.posting.title} · {pick.posting.company}
                  </ToPick>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

const LeftOut = ({
  state,
  day,
  aside,
}: {
  state: JobsState
  day: string
  aside: Digest["setAside"][number]
}): JSX.Element => {
  const [note, setNote] = useState<string | null>(null)
  const said = disagreed(state).has(aside.fingerprint)
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border p-3">
      <span className="text-sm font-semibold">{aside.title}</span>
      <span className="text-muted-foreground text-xs">
        {aside.company} · {aside.why}
      </span>
      {said ? (
        <span className="text-xs">{saidWouldHavePicked}</span>
      ) : note === null ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => setNote("")}
        >
          {wouldHavePicked}
        </Button>
      ) : (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label={`Why ${aside.title}`}
            rows={2}
            maxLength={MAX_NOTE}
            value={note}
            placeholder={whyItFits}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            className="self-start"
            disabled={note.trim() === ""}
            onClick={() =>
              phoneJobs().record({
                type: "disagree",
                day,
                fingerprint: aside.fingerprint,
                note: note.trim(),
              })
            }
          >
            {keepWhy}
          </Button>
        </div>
      )}
    </li>
  )
}

/** How the picks on show came to be, behind one disclosure. */
const HowPicked = ({
  state,
  digest,
  today,
}: {
  state: JobsState
  digest: Digest
  /** The Pacific day, so today's run is said as this morning's. */
  today: string
}): JSX.Element => {
  const [showLeftOut, setShowLeftOut] = useState(false)
  const findings = digestFindings(digest)
  return (
    <details className="rounded-xl border p-3">
      <summary className="text-muted-foreground cursor-pointer text-sm font-semibold">
        {howPicked}
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-sm">
          {pickedFrom(
            digest.day,
            today,
            digest.seen,
            digest.picks.length,
            digest.setAside.length
          )}
        </p>
        {findings.length > 0 && (
          <p className="text-muted-foreground text-xs">
            {breaksRules(findings.length, findings[0]?.message ?? "")}
          </p>
        )}
        <Places state={state} digest={digest} />
        {digest.setAside.length > 0 && (
          <section className="flex flex-col gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              aria-expanded={showLeftOut}
              onClick={() => setShowLeftOut((s) => !s)}
            >
              {leftOut(showLeftOut, digest.setAside.length)}
            </Button>
            {showLeftOut && (
              <ul className="flex flex-col gap-2">
                {digest.setAside.map((aside) => (
                  <LeftOut
                    key={aside.fingerprint}
                    state={state}
                    day={digest.day}
                    aside={aside}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </details>
  )
}

export const JobsToday = (): JSX.Element => {
  // Today's visit (ENGAGE): the picks it lists are offered on it, and the one
  // opened is taken (WALK5, C861).
  const [visit] = useState(() => pageVisit(document))
  useEffect(() => watchVisit(visit, document), [visit])
  // Today itself on screen: the day Jobs was opened, picks or none (#3338).
  usePlace(TODAY_PLACES, "today")
  return (
    <ScreenVisitContext.Provider value={visit}>
      <Today />
    </ScreenVisitContext.Provider>
  )
}

/**
 * Today, opened on what waits on me while anything does: answering a reply,
 * a screen, an interview or an offer comes before picking new jobs (the
 * owner, #3789: "we want to be on that page first"; C1960). The replies in
 * my inbox that matched no job wait there too. Today's picks sit one step
 * behind, never hidden.
 *
 * Which it opens on is chosen once, as it opens, and let go for good once
 * nothing waits, so what is heard while I work through the picks never takes
 * the screen from under me (HS1). It says so over the screen instead, with a
 * way to what now waits (C1961).
 */
const Today = (): JSX.Element => {
  const { state } = useJourneyContext()
  const day = dayOf(useMinuteClock())
  const rowsOf = (of: JobsState): ReadonlyArray<Row> =>
    waitingOnYou(
      applicationsOf(of).map((a) => rowOf(a, courseOf(of, a, day, dayOf)))
    )
  const rows = rowsOf(state)
  const replies = waitingReplies(state.log)
  const owed = [
    ...rows.flatMap((r) => owedOf(r.course).map((o) => o.id)),
    ...replies.map((w) => w.id),
  ]
  // What waited when the list was last shown or I was told of it. Only
  // those are listed; one that waits since is said over the screen, never
  // put into the list under me, nor into a job's card there (HS1, C1961).
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set(owed))
  // One I record myself, on a card already here, is shown at once.
  const mine = rows
    .map((r) => owedOf(r.course).map((o) => o.id))
    .filter((ids) => ids.some((id) => known.has(id)))
    .flat()
    .filter((id) => !known.has(id) && !isFromMail(state, id))
  if (mine.length > 0) setKnown(new Set([...known, ...mine]))
  const unknown = new Set(owed.filter((id) => !known.has(id)))
  const shownRows = rowsOf({
    ...state,
    log: state.log.filter((e) => !unknown.has(e.id)),
  })
  const shownReplies = replies.filter((w) => known.has(w.id))
  const shown = shownRows.length + shownReplies.length
  const freshReplies = replies.filter((w) => !known.has(w.id)).length
  const freshJobs = rows.filter((r) =>
    owedOf(r.course).some((o) => !known.has(o.id))
  )
  const fresh = freshJobs.length + freshReplies
  // Read once, as Today opens, and let go for good once nothing listed waits.
  const [opensOnWaiting, setOpensOnWaiting] = useState(shown > 0)
  if (opensOnWaiting && shown === 0) setOpensOnWaiting(false)
  const [onward, setOnward] = useState(false)
  const first = opensOnWaiting && shown > 0
  const told = (): void => setKnown(new Set([...known, ...owed]))
  return (
    <div className="flex flex-col gap-4">
      <Problem />
      {fresh > 0 && (
        <Notice
          onDismiss={told}
          action={{
            label: showWaiting(fresh),
            onClick: () => {
              told()
              setOpensOnWaiting(true)
              setOnward(false)
            },
          }}
        >
          {waitsOnYouNow(freshJobs.length, freshReplies)}
        </Notice>
      )}
      {first && (
        <section className="flex flex-col gap-3">
          <h2 className={sectionHeading}>{waitsOnYouHeading}</h2>
          <p className="text-muted-foreground text-sm">
            {waitsOnYouFirst(shownRows.length, shownReplies.length)}
          </p>
          <ul className="flex flex-col gap-2">
            {shownRows.map((r) => (
              <ApplicationCard
                key={r.application.key}
                row={r}
                outlook="ahead"
              />
            ))}
            {shownReplies.map((w) => (
              <InboxWait key={w.id} reply={w} />
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            aria-expanded={onward}
            onClick={() => setOnward((open) => !open)}
          >
            {onToNewPicks(onward)}
          </Button>
        </section>
      )}
      <ComingUp />
      {(!first || onward) && <TodayPicks />}
    </div>
  )
}

/** Today's picks: the morning's card, the one to go on with, and the rest. */
const TodayPicks = (): JSX.Element => {
  const { state, pairing } = useJourneyContext()
  const now = useMinuteClock()
  const today = pacificDay(now)
  const morning = morningOf(state, pairing, now)
  const digest = currentDigest(state)
  const card = (
    <MorningCard morning={morning} runs={state.home.runs ?? []} now={now}>
      {offersDrive(morning) && <OpenDigest />}
    </MorningCard>
  )

  if (digest === null) return card

  const earlier = digest.day < today
  // Opening an older file shows it even when a newer digest is held.
  const newer = state.digests.some((d) => d.day > digest.day)
  const next = nextPick(state, today)
  const done = doneOn(state, dayOf(now), dayOf)
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-sm font-semibold empty:hidden">
        {done > 0 ? doneToday(done) : null}
      </p>
      {card}
      {earlier && (
        <section className="flex flex-col gap-2">
          <p className="text-sm">
            {newer ? newerHeld(digest.day) : notToday(digest.day)}
          </p>
          {!offersDrive(morning) && <OpenDigest />}
        </section>
      )}
      {next !== null && (
        <NextPick state={state} day={next.day} pick={next.pick} />
      )}
      <AllPicks state={state} digest={digest} />
      <HowPicked state={state} digest={digest} today={today} />
    </div>
  )
}
