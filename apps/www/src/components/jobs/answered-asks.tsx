/**
 * The way back to each request I answered (#4642), one list in Record that
 * goes by my answers alone, whatever the cards over it show or leave out.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { Button } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { ASK_WORDS } from "@/lib/jobs/ask-words"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import type { AnsweredAsk } from "@/lib/jobs/briefs"
import { answeredAsks } from "@/lib/jobs/briefs"
import { sectionHeading } from "@/components/job-reading"

import { useJobs } from "./parts"

/** Policy: how many of the newest it lists until I ask for the rest. */
const NEWEST = 5

const Row = ({ ask }: { ask: AnsweredAsk }): JSX.Element => {
  const id = useId()
  return (
    <li className="flex flex-col text-sm">
      <p id={id}>
        <span className="block font-semibold">
          {ask.company === null
            ? ASK_WORDS.unlisted
            : W.title(ask.company, ask.role)}
        </span>
        {W.answeredSays(ask)}
      </p>
      <Link
        to="/jobs/brief/$outcomeId"
        params={{ outcomeId: ask.outcomeId }}
        aria-describedby={id}
        className="text-primary min-h-11 content-center self-start font-semibold underline underline-offset-2"
      >
        {W.openAnswered}
      </Link>
    </li>
  )
}

export const AnsweredAsks = (): JSX.Element | null => {
  const id = useId()
  const { state: now } = useJobs()
  // As it stood when Record opened: an answer I give on a card below would
  // move that card (HS1).
  const [state] = useState(now)
  const [isAll, setIsAll] = useState(false)
  const { asks, hasMore } = answeredAsks(state, isAll ? Infinity : NEWEST)
  // A request's page is the phone's alone.
  if (!hasAudience("apk") || asks.length === 0) return null
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className={sectionHeading}>
        {W.answered}
      </h2>
      <ul className="flex flex-col gap-1 rounded-xl border p-3">
        {asks.map((ask) => (
          <Row key={ask.outcomeId} ask={ask} />
        ))}
      </ul>
      {hasMore && (
        <Button
          type="button"
          size="sm"
          variant="link"
          className="text-muted-foreground self-start px-0"
          onClick={() => setIsAll(true)}
        >
          {W.moreAnswered}
        </Button>
      )}
    </section>
  )
}
