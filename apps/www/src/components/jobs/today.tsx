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
import { Check, Mail } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock, useOpenedDay } from "@/lib/clock"
import { usePlace } from "@/lib/engagement-places"
import { phoneJobs } from "@/lib/jobs"
import { ASIDE_DAYS, isAskLeft } from "@/lib/jobs/ask-left"
import { frontOf, severalIn } from "@/lib/jobs/companies"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"
import type { Level } from "@/lib/jobs/concerns"
import { asksAt, asksOf, newOf } from "@/lib/jobs/concerns"
import { standingAnswers, withoutSlippedPlans } from "@/lib/jobs/course"
import { currentDigest, disagreed, kitOf, placesFull } from "@/lib/jobs/digests"
import type { JobsState } from "@/lib/jobs/model"
import { morningOf, offersDrive } from "@/lib/jobs/morning"
import { pickOffer, TODAY_PLACES } from "@/lib/jobs/offers"
import type { PickAffordance } from "@/lib/jobs/offers"
import {
  decisionOf,
  openOf,
  picksStanding,
  progressOf,
  standingOf,
} from "@/lib/jobs/standing"
import { suggestedPick } from "@/lib/jobs/suggested"
import { SUGGESTED_WORDS } from "@/lib/jobs/suggested-words"
import { doneOn, nextPick } from "@/lib/jobs/today"
import { followed, letGo, opened, tidings } from "@/lib/jobs/today-list"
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
  stillOpen,
  trackHeading,
  whyItFits,
  wouldHavePicked,
} from "@/lib/jobs/words"
import { ScreenVisitContext, useScreenVisit } from "@/lib/screen-visit"
import { postingLine, sectionHeading } from "@/components/job-reading"

import { ComingUp } from "./brief-links"
import { SeveralFrom } from "./company"
import { Concerns, YourWork } from "./concerns"
import { MorningCard } from "./morning-card"
import { OpenDigest, Problem, useJobs, useJourneyContext } from "./parts"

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
  const suggested = suggestedPick(state, day, pick.id)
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
      {suggested !== null && (
        <span className="text-muted-foreground text-xs">
          {SUGGESTED_WORDS.pick(suggested)}
        </span>
      )}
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

export const JobsToday = ({
  level,
  onToday,
}: {
  /** Where among what waits on me it stands: the route's. */
  level: Level
  /** Asks for the concerns themselves, from a level under them. */
  onToday: () => void
}): JSX.Element => {
  // Today's visit (ENGAGE): the picks it lists are offered on it, and the one
  // opened is taken (WALK5, C861).
  const [visit] = useState(() => pageVisit(document))
  useEffect(() => watchVisit(visit, document), [visit])
  // Today itself on screen: the day Jobs was opened, picks or none (#3338).
  usePlace(TODAY_PLACES, "today")
  return (
    <ScreenVisitContext.Provider value={visit}>
      <Today level={level} onToday={onToday} />
    </ScreenVisitContext.Provider>
  )
}

/**
 * Today, opened on what waits on me while anything does: answering a reply,
 * a screen, an interview or an offer comes before picking new jobs (the
 * owner, #3789: "we want to be on that page first"; C1960). Each ask sits in
 * one concern (`./concerns`, JC4), and today's picks one step behind them,
 * never hidden and in no count.
 *
 * Which it opens on is chosen as it opens, and once nothing listed waits the
 * picks are up, so what is heard while I work through them never takes the
 * screen from under me (HS1). It says so over the screen instead, with a way
 * to what now waits, and once I let that go, at the foot of the picks
 * (C1961, `lib/jobs/today-list`).
 */
const Today = ({
  level,
  onToday,
}: {
  level: Level
  /** Asks for the concerns themselves, from a level under them. */
  onToday: () => void
}): JSX.Element => {
  const { state: record } = useJourneyContext()
  const clock = useMinuteClock()
  // Pacific, as each ask's day is.
  const today = pacificDay(clock)
  const day = useOpenedDay()
  const state = withoutSlippedPlans(record, day)
  // By the day it was opened: none leaves for its day gone by while I look.
  const asks = asksOf(state, useJobs().drafts, day)
  // What I began is mine to go back to, shown as it is now; only what is new
  // to me holds its place.
  const news = newOf(asks)
  const work = asks.filter((a) => a.at !== "new")
  // Only what waited when the list was last shown is listed, each where it
  // stood then: one that waits since is said over the screen, and a deck that
  // comes for one moves it at my next visit, never under me (HS1, C1961). One
  // I answered or began leaves; one my mail settled, or a rejection ended,
  // stays till then, its own screen saying which.
  const [listing, setListing] = useState(() => opened(news))
  const mine = new Set([
    ...standingAnswers(state.log).keys(),
    ...work.map((a) => a.id),
  ])
  const now = followed(listing, news, level, mine)
  if (now !== listing) setListing(now)
  const { fresh, putOff } = tidings(now, news)
  // Whether this phone has read all home holds. Until it has, a list may lack
  // a request, and an empty one can't be said to be empty.
  const { recordRead, recordLacks } = state.home
  const hasAll = recordRead && recordLacks === 0
  const [hasLacked, setHasLacked] = useState(!hasAll)
  if (!hasAll && !hasLacked) setHasLacked(true)
  // Held while I look, as the list is: what home says since waits for the next visit.
  // So that one is never missed, it is said over the screen meanwhile.
  const isLeftNow = isAskLeft(state, clock)
  const [isLeft, setIsLeft] = useState(isLeftNow)
  const [isLeftLetGo, setIsLeftLetGo] = useState(false)
  const [isPutAside, setIsPutAside] = useState(false)
  const [onward, setOnward] = useState(false)
  const [front, setFront] = useState(() => frontOf(state, asks))
  // Come back to on another day, it is a new visit: listed again, with what I
  // typed below it left as it was.
  const [listedOn, setListedOn] = useState(day)
  if (listedOn !== day) {
    setListedOn(day)
    // Picks that were up with nothing over them stay up under what waits now.
    if (now.listed.length === 0) setOnward(true)
    setListing(opened(news))
    setFront(frontOf(state, asks))
    setIsLeft(isLeftNow)
    setIsLeftLetGo(false)
  }
  const show = (): void => {
    setListing(opened(news))
    setFront(frontOf(state, asks))
    setIsLeft(isLeftNow)
    setOnward(false)
    onToday()
  }
  // The card alone: the list, and what I'm writing in the picks, stay.
  const showLeft = (): void => {
    setIsLeft(true)
    onToday()
  }
  const notices = (
    <>
      <Problem />
      {/* One notice at a time: what is asked for by the other brings this too. */}
      {isLeftNow && !isLeft && !isLeftLetGo && fresh === 0 && (
        <Notice
          onDismiss={() => setIsLeftLetGo(true)}
          action={{ label: CONCERN_WORDS.show(1), onClick: showLeft }}
        >
          {CONCERN_WORDS.leftSince}
        </Notice>
      )}
      {isPutAside && (
        <Notice passing onDismiss={() => setIsPutAside(false)}>
          {CONCERN_WORDS.leftGone(ASIDE_DAYS)}
        </Notice>
      )}
      {fresh > 0 && (
        <Notice
          onDismiss={() => setListing(letGo(now, news))}
          action={{ label: CONCERN_WORDS.show(fresh), onClick: show }}
        >
          {CONCERN_WORDS.fresh(fresh)}
        </Notice>
      )}
    </>
  )
  // Once said, it stays while I look, whatever is read since.
  const lacking = hasLacked && (
    <p className="text-muted-foreground text-xs">
      {hasAll ? CONCERN_WORDS.nowAll : CONCERN_WORDS.notAll}
    </p>
  )
  // A concern or a step is a screen of its own, which Back leaves for Today.
  if (level.at !== "concerns") {
    return (
      <div className="flex flex-col gap-4">
        {notices}
        <Concerns
          asks={level.at === "work" ? work : now.listed}
          level={level}
          today={today}
          empty={
            hasAll
              ? fresh +
                  putOff +
                  asksAt(
                    asks.filter((a) => a.at !== "awaiting"),
                    level
                  ).length >
                0
                ? CONCERN_WORDS.noneLeft
                : CONCERN_WORDS.empty
              : null
          }
        />
        {lacking}
      </div>
    )
  }
  const first = now.listed.length > 0
  const several = (
    <SeveralFrom
      several={severalIn(state, front, now.listed, work)}
      today={today}
    />
  )
  return (
    <div className="flex flex-col gap-4">
      {notices}
      {first && (
        <Concerns
          asks={now.listed}
          level={level}
          today={today}
          empty={null}
          lead={several}
        />
      )}
      {isLeft && (
        <AskLeft
          onAside={() => {
            // Once home says it no more, there is nothing left to put aside.
            if (state.home.asksLeftAt !== null) {
              // One that wasn't kept says so itself (`Problem`), and stays.
              if (!phoneJobs().putAskLeftAside()) return
              setIsPutAside(true)
            }
            setIsLeft(false)
          }}
        />
      )}
      {lacking}
      {!first && several}
      <YourWork asks={work} today={today} />
      <ComingUp
        elsewhere={
          new Set(work.filter((a) => a.at === "awaiting").map((a) => a.id))
        }
      />
      {first && (
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground"
          aria-expanded={onward}
          onClick={() => setOnward((open) => !open)}
        >
          {onToNewPicks(onward)}
        </Button>
      )}
      {(!first || onward) && <TodayPicks />}
      {putOff > 0 && (
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground"
          onClick={show}
        >
          {CONCERN_WORDS.putOff(putOff)}
        </Button>
      )}
    </div>
  )
}

/** That an email asking something of me is in my inbox alone (C3221), put aside in one tap. */
const AskLeft = ({ onAside }: { onAside: () => void }): JSX.Element => (
  <section className="bg-card flex items-start gap-3 rounded-2xl border p-4">
    <Mail aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
    <div className="flex flex-col gap-1">
      <h2 className="text-sm font-semibold">{CONCERN_WORDS.left}</h2>
      <p className="text-muted-foreground text-sm">{CONCERN_WORDS.leftWhy}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-2 self-start"
        onClick={onAside}
      >
        {CONCERN_WORDS.leftAside}
      </Button>
    </div>
  </section>
)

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
