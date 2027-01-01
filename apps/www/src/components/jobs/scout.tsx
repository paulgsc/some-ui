/**
 * Jobs › Scout: postings I found myself, for the morning run's second
 * opinion, each card wearing where it is on its way to that run. The run
 * opens only the hosts it reads (`linkReach`), so a link from anywhere else
 * waits for the posting's own text. Where it is and when it went up, as its
 * page shows them, go in their own fields, which the run reads before that
 * text; a page that shows no posted date is said so (ROUTINE.md §3).
 */
import type { JSX } from "react"
import { fingerprintOf } from "@some-ui/core-utils"
import type { AdjacentFamily, Digest, Track } from "@some-ui/job-desk"
import {
  ADJACENT_FAMILIES,
  linkReach,
  MAX_NOTE,
  MAX_POSTING_TEXT,
  MAX_SCOUT_LOCATION,
  MAX_SCOUT_TITLE,
  MAX_URL,
  NOT_STATED,
  pacificDay,
  TRACKS,
} from "@some-ui/job-desk"
import { Badge, Button, Input, Label, Notice, Textarea } from "@some-ui/shared"
import { ExternalLink } from "lucide-react"

import { useMinuteClock } from "@/lib/clock"
import { phoneJobs } from "@/lib/jobs"
import type { ScoutFormDraft } from "@/lib/jobs/drafts"
import { draftOf } from "@/lib/jobs/drafts"
import { eventJourney } from "@/lib/jobs/journey"
import { everySuggested, scoutTitleOf } from "@/lib/jobs/suggested"
import type { SuggestedEvent } from "@/lib/jobs/suggested-answers"
import { SUGGESTED_WORDS } from "@/lib/jobs/suggested-words"
import {
  draftedOf,
  draftVoice,
  SCOUT_OWNER,
  scoutOwner,
} from "@/lib/jobs/voice-forms"
import {
  cantOpenLink,
  FILE_NAMES,
  postedWords,
  postingTextHint,
  postingTextLabel,
  sayWhyAloud,
  SCOUT_FIELD_WORDS,
} from "@/lib/jobs/words"
import { Chips } from "@/components/chips"
import { Gaps, Scores, sectionHeading } from "@/components/job-reading"

import {
  builderHref,
  FileProblem,
  JourneyCard,
  Problem,
  useJobs,
  useJourneyContext,
  useVoiceBusy,
  VoiceNotes,
} from "./parts"
import { LookFor, SuggestedRows } from "./suggested"

const TRACK_LABELS: Readonly<Record<Track, string>> = {
  software: "Software",
  adjacent: "Adjacent",
}

const FAMILY_LABELS: Readonly<Record<AdjacentFamily, string>> = {
  data: "Data",
  qa: "QA",
  solutions: "Solutions",
}

/**
 * The link as the URL parser writes it (`https://` in lower case, as home
 * wants), or null when it isn't one home would keep. Parsing can percent-encode
 * and so lengthen it, so the limit is checked here as well as by `maxLength`.
 */
function httpsLink(url: string): string | null {
  try {
    const { protocol, href } = new URL(url)
    return protocol === "https:" && href.length <= MAX_URL ? href : null
  } catch {
    return null
  }
}

type ScoutReview = NonNullable<Digest["scouts"][number]["review"]>

/** How the run scored a scout it didn't pick, and the résumé to send anyway. */
const Review = ({
  review,
  scoutId,
}: {
  review: ScoutReview
  scoutId: string
}): JSX.Element => (
  <div className="flex flex-col gap-2">
    <Scores scores={review.scores} />
    <Gaps gaps={review.gaps} />
    <Button asChild variant="outline" size="sm" className="self-start">
      <a
        href={builderHref(review.sends, scoutId)}
        target="_blank"
        rel="noreferrer"
      >
        Build {review.sends.variant} · {review.sends.template}{" "}
        <ExternalLink aria-hidden />
      </a>
    </Button>
  </div>
)

/** The form with nothing in it, or what a suggested job's email named: never a link, since its board's search is no posting. */
const startOf = (from: SuggestedEvent | null): ScoutFormDraft => ({
  form: "scout",
  url: "",
  title: from === null ? "" : scoutTitleOf(from),
  why: "",
  postingText: "",
  location: from === null || from.location === NOT_STATED ? "" : from.location,
  posted: "",
  notShown: false,
  track: "software",
  family: "data",
})

export const JobsScout = ({
  paste,
}: {
  /** A suggested job whose posting I am pasting, by its id, until it is kept. */
  paste?: string
}): JSX.Element => {
  const { state, drafts } = useJobs()
  const isKept = state.log.some(
    (e) => e.type === "scout" && e.scout.suggestionId === paste
  )
  // One that may have turned me down is named only where its row offers this
  // (C1896). One past its month is, and its row stays while I have typed
  // something here.
  const today = pacificDay(useMinuteClock())
  const named = everySuggested(state, today, draftedOf(drafts)).find(
    ({ job, at, canPaste }) =>
      job.id === paste && at !== "unknown" && (at !== "had" || canPaste)
  )
  const from = isKept || named === undefined ? null : named.job
  const owner = scoutOwner(from?.id)
  const start = startOf(from)
  const draft = draftOf(drafts, owner, "scout") ?? start
  const jobs = phoneJobs()
  // Back as it began, there is nothing of mine to keep.
  const change = (said: Partial<ScoutFormDraft>): void => {
    const next = { ...draft, ...said }
    jobs.draft(
      owner,
      fingerprintOf(next) === fingerprintOf(start) ? null : next
    )
  }
  const {
    url,
    title,
    why,
    postingText,
    location,
    posted,
    notShown,
    track,
    family,
  } = draft
  // What I said aloud is my own form's: a pasted posting takes none of it.
  const voice = from === null ? draftVoice(state, SCOUT_OWNER) : []
  const context = useJourneyContext()
  const scouts = state.log.flatMap((e, index) =>
    e.type === "scout"
      ? [{ scout: e.scout, journey: eventJourney(context, index) }]
      : []
  )
  const newestFirst = [...scouts].reverse()
  const verdicts = new Map(
    state.digests.flatMap((d) => d.scouts.map((s) => [s.scoutId, s] as const))
  )
  const link = httpsLink(url.trim())
  const needsText = linkReach(url) === "cannot-open"
  const ready =
    link !== null &&
    title.trim() !== "" &&
    (!needsText || postingText.trim() !== "")
  const needsLink = from !== null && link === null
  const busy = useVoiceBusy(SCOUT_OWNER)

  const add = (): void => {
    if (link === null || !ready || busy) return
    jobs.addScout(
      {
        url: link,
        ...(track === "adjacent" ? { track, family } : { track, family: null }),
        title: title.trim(),
        why: why.trim(),
        postingText: postingText.trim() === "" ? null : postingText.trim(),
        // Each left out when I give none, so the scout is the event it was.
        ...(location.trim() === "" ? {} : { location: location.trim() }),
        ...(notShown
          ? { postedOn: null }
          : posted === ""
            ? {}
            : { postedOn: posted }),
        ...(from === null ? {} : { suggestionId: from.id }),
      },
      voice.map((v) => v.id)
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2 rounded-xl border p-3">
        <h2 className="font-semibold">
          {from === null ? "Found one yourself?" : SUGGESTED_WORDS.paste}
        </h2>
        {from !== null && <LookFor job={from} />}
        {/* First: its microphone is then above the phone's menu at any height. */}
        <Label htmlFor="scout-why" className={sectionHeading}>
          Why this one
        </Label>
        <Input
          id="scout-why"
          maxLength={MAX_NOTE}
          value={why}
          onChange={(e) => change({ why: e.target.value })}
        />
        {from === null && <VoiceNotes owner={SCOUT_OWNER} hint={sayWhyAloud} />}
        <Label htmlFor="scout-url" className={sectionHeading}>
          Link
        </Label>
        <Input
          id="scout-url"
          inputMode="url"
          maxLength={MAX_URL}
          placeholder="https://jobs.lever.co/…"
          value={url}
          aria-describedby={
            needsText
              ? "scout-url-hint"
              : needsLink
                ? "scout-url-needed"
                : undefined
          }
          onChange={(e) => change({ url: e.target.value })}
        />
        {needsText && (
          <Notice>
            <span id="scout-url-hint">{cantOpenLink}</span>
          </Notice>
        )}
        {from !== null && (
          <p id="scout-url-needed" className="text-muted-foreground text-sm">
            {SUGGESTED_WORDS.needsLink}
          </p>
        )}
        <Label htmlFor="scout-title" className={sectionHeading}>
          Title and company
        </Label>
        <Input
          id="scout-title"
          maxLength={MAX_SCOUT_TITLE}
          placeholder="SDET · Second Dinner"
          value={title}
          onChange={(e) => change({ title: e.target.value })}
        />
        <Label htmlFor="scout-location" className={sectionHeading}>
          {SCOUT_FIELD_WORDS.location}
        </Label>
        <Input
          id="scout-location"
          maxLength={MAX_SCOUT_LOCATION}
          placeholder={SCOUT_FIELD_WORDS.locationHint}
          value={location}
          onChange={(e) => change({ location: e.target.value })}
        />
        <Label htmlFor="scout-posted" className={sectionHeading}>
          {SCOUT_FIELD_WORDS.posted}
        </Label>
        <Input
          id="scout-posted"
          type="date"
          value={posted}
          disabled={notShown}
          onChange={(e) => change({ posted: e.target.value })}
        />
        <Button
          type="button"
          size="sm"
          className="self-start rounded-full"
          variant={notShown ? "default" : "outline"}
          aria-pressed={notShown}
          onClick={() => change({ notShown: !notShown, posted: "" })}
        >
          {SCOUT_FIELD_WORDS.notShown}
        </Button>
        <Chips
          label="Track"
          options={TRACKS.map((t) => [t, TRACK_LABELS[t]] as const)}
          pressed={(t) => t === track}
          onToggle={(t) => change({ track: t })}
        />
        {track === "adjacent" && (
          <Chips
            label="Family"
            options={ADJACENT_FAMILIES.map(
              (f) => [f, FAMILY_LABELS[f]] as const
            )}
            pressed={(f) => f === family}
            onToggle={(f) => change({ family: f })}
          />
        )}
        <Label htmlFor="scout-text" className={sectionHeading}>
          {postingTextLabel(needsText)}
        </Label>
        <Textarea
          id="scout-text"
          rows={3}
          placeholder={postingTextHint}
          maxLength={MAX_POSTING_TEXT}
          value={postingText}
          onChange={(e) => change({ postingText: e.target.value })}
        />
        <Button type="button" disabled={!ready || busy} onClick={add}>
          Add to my scouts
        </Button>
        <Problem />
      </section>
      {scouts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={sectionHeading}>
            {FILE_NAMES.scouts} · {scouts.length}
          </h2>
          <ul className="flex flex-col gap-2">
            {newestFirst.map(({ scout, journey }) => {
              const verdict = verdicts.get(scout.id)
              return (
                <li key={scout.id}>
                  <JourneyCard
                    title={scout.title}
                    journey={journey}
                    noun="it"
                    heading="h3"
                  >
                    <div className="flex flex-col gap-1 px-3.5 py-3">
                      <span className="text-muted-foreground text-xs">
                        {scout.track}
                        {scout.family ? ` · ${scout.family}` : ""}
                        {scout.location ? ` · ${scout.location}` : ""}
                        {scout.postedOn === undefined
                          ? ""
                          : ` · ${postedWords(scout.postedOn)}`}
                        {scout.why ? ` · ${scout.why}` : ""}
                      </span>
                      {verdict && (
                        <Badge
                          className="self-start"
                          variant={
                            verdict.verdict === "disagree"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {verdict.verdict === "agree"
                            ? "Run agrees"
                            : verdict.verdict === "disagree"
                              ? "Run disagrees"
                              : "Run couldn’t find it"}
                        </Badge>
                      )}
                      {verdict && <p className="text-sm">{verdict.note}</p>}
                      {verdict?.review && (
                        <Review review={verdict.review} scoutId={scout.id} />
                      )}
                    </div>
                  </JourneyCard>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <SuggestedRows />
      <FileProblem kind="scouts" />
    </div>
  )
}
