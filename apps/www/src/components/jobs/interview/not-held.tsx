/**
 * The session or week a link named isn't on this phone (OPN1): said, with
 * the way to Interview and to each session it has open. None is opened in
 * its place, so nothing is said into another week.
 */
import type { JSX } from "react"
import type { InterviewWeek } from "@some-ui/interview-week"

import { INTERVIEW_WORDS as WORDS } from "@/lib/interview-week/words"

import { BackTo } from "./ladder"
import { OtherPractice, WithOthers } from "./others"

export const NotHeld = ({
  others,
}: {
  /** Each session this phone holds open. */
  others: ReadonlyArray<InterviewWeek>
}): JSX.Element => (
  <div className="flex flex-col gap-4">
    <BackTo to={{ page: "interview" }}>{WORDS.toInterview}</BackTo>
    <h2 className="text-xl font-bold">{WORDS.notFound}</h2>
    <WithOthers others={others}>
      <OtherPractice />
    </WithOthers>
  </div>
)
