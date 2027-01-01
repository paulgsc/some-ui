/**
 * Jobs › Scout: the jobs boards suggested to me by email (#4721), a closed row
 * for each way one can stand and the jobs in it behind a tap. None asks
 * anything of me, and each drops off by itself after a month.
 */
import type { JSX } from "react"
import { pacificDay } from "@some-ui/job-desk"
import type { PageLink } from "@some-ui/shared"
import { Button, FigureCard } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ExternalLink } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { useMinuteClock } from "@/lib/clock"
import type { ListedAt, SuggestedJob } from "@/lib/jobs/suggested"
import {
  boardSearch,
  isListedAt,
  SUGGESTED_AT,
  suggestedJobs,
  webSearch,
} from "@/lib/jobs/suggested"
import type { SuggestedEvent } from "@/lib/jobs/suggested-answers"
import { lastDayOf } from "@/lib/jobs/suggested-answers"
import { SUGGESTED_WORDS as W } from "@/lib/jobs/suggested-words"
import { draftedOf } from "@/lib/jobs/voice-forms"
import { sectionHeading } from "@/components/job-reading"

import { useJobs } from "./parts"

const To: PageLink<ListedAt> = ({ page, children, ...props }) => (
  <Link to="/jobs/scout" search={{ suggested: page }} {...props}>
    {children}
  </Link>
)

function useSuggested(): ReadonlyArray<SuggestedJob> {
  const { state, drafts } = useJobs()
  return suggestedJobs(state, pacificDay(useMinuteClock()), draftedOf(drafts))
}

/** Each way they stand that holds one, and how many; nothing while there are none. */
export const SuggestedRows = (): JSX.Element | null => {
  const jobs = useSuggested()
  // Each opens a page only the phone has.
  if (!hasAudience("apk") || jobs.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionHeading}>{W.heading}</h2>
      <p className="text-muted-foreground text-sm">{W.intro}</p>
      <ul className="flex flex-col gap-2">
        {SUGGESTED_AT.flatMap((at) => {
          const its = jobs.filter((job) => job.at === at)
          return its.length === 0
            ? []
            : [
                <li key={at}>
                  <FigureCard
                    figure={{
                      value: String(its.length),
                      label: W.at(at),
                      opens: isListedAt(at)
                        ? { kind: "open", page: at }
                        : { kind: "none", why: W.says(at) },
                    }}
                    Link={To}
                  />
                </li>,
              ]
        })}
      </ul>
    </section>
  )
}

/** A search for one on its board, or of the web for a board with none known. */
export const LookFor = ({
  job,
  search = boardSearch(job),
}: {
  job: SuggestedEvent
  search?: string | null
}): JSX.Element => (
  <Button asChild variant="outline" size="sm" className="self-start">
    <a href={search ?? webSearch(job)} target="_blank" rel="noreferrer">
      {search === null ? W.searchWeb : W.lookOn(job.board)}{" "}
      <ExternalLink aria-hidden className="size-4" />
    </a>
  </Button>
)

/** What I can do with one: nothing is owed on any. */
const Ways = ({ job }: { job: SuggestedJob }): JSX.Element | null => {
  const { at, answer, search, canPaste } = job
  if (at === "picked" && answer?.pickId != null)
    return (
      <Button asChild variant="outline" size="sm">
        <Link
          to="/jobs/pick/$day/$pickId"
          params={{ day: answer.day, pickId: answer.pickId }}
        >
          {W.openPick}
        </Link>
      </Button>
    )
  const read = answer?.suggested?.read
  return (
    <>
      {read == null ? (
        <LookFor job={job.job} search={search} />
      ) : (
        <Button asChild variant="outline" size="sm">
          <a href={read.link} target="_blank" rel="noreferrer">
            {W.readAt} <ExternalLink aria-hidden className="size-4" />
          </a>
        </Button>
      )}
      {canPaste && (
        <Button asChild variant="outline" size="sm">
          <Link to="/jobs/scout" search={{ paste: job.job.id }}>
            {W.paste}
          </Link>
        </Button>
      )}
    </>
  )
}

/**
 * Where what the run said isn't repeated: it read nothing, the scout has it, or
 * it may tell of an answer I got (C1896).
 */
const UNSAID: ReadonlyArray<ListedAt> = ["unread", "pasted", "had"]

/** The jobs that stand one way, each with what the run said of it. */
export const SuggestedList = ({ at }: { at: ListedAt }): JSX.Element => {
  const jobs = useSuggested().filter((job) => job.at === at)
  return (
    <section className="flex flex-col gap-3">
      <Link
        to="/jobs/scout"
        className="text-primary min-h-11 content-center self-start text-sm font-semibold underline-offset-2 hover:underline"
      >
        ‹ {W.back}
      </Link>
      <h2 className="text-xl font-bold tracking-tight">{W.at(at)}</h2>
      <p className="text-muted-foreground text-sm">
        {jobs.length === 0 ? W.none : W.says(at)}
      </p>
      <ul className="flex flex-col gap-2">
        {jobs.map((job) => (
          <li
            key={job.job.id}
            className="flex flex-col gap-2 rounded-xl border p-3"
          >
            <div>
              <h3 className="font-semibold break-words">
                {job.job.title} · {job.job.company}
              </h3>
              <p className="text-muted-foreground text-sm break-words">
                {W.line(job.job)}
              </p>
            </div>
            {job.answer !== null && !UNSAID.includes(at) && (
              <p className="text-sm break-words">{job.answer.note}</p>
            )}
            {at === "waits" && (
              <p className="text-sm">{W.until(lastDayOf(job.job))}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Ways job={job} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
