/**
 * The other sessions this phone holds open beside the one on screen (#3844):
 * the week, and each real step's session ahead of its day. The layout route
 * reads them once per mount (`otherSessions`) and hands them in; the first
 * page lists each as a link to its own first page.
 */
import type { JSX, ReactNode } from "react"
import { createContext, useContext } from "react"
import type { InterviewWeek } from "@some-ui/interview-week"
import { occasionOf } from "@some-ui/interview-week"

import { INTERVIEW_WORDS as WORDS } from "@/lib/interview-week/words"

import { To } from "./to"

const OthersContext = createContext<ReadonlyArray<InterviewWeek>>([])

/** Holds the other open sessions for the pages under it. */
export const WithOthers = ({
  others,
  children,
}: {
  others: ReadonlyArray<InterviewWeek>
  children: ReactNode
}): JSX.Element => (
  <OthersContext.Provider value={others}>{children}</OthersContext.Provider>
)

/** Each other open session, as a link; nothing while there is none. */
export const OtherPractice = (): JSX.Element | null => {
  const others = useContext(OthersContext)
  if (others.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{WORDS.wayIn.others}</h3>
      {others.map((week) => (
        <To
          card="card"
          key={week.id}
          to={{
            page: "session",
            session: occasionOf(week).for === "step" ? week.id : null,
          }}
        >
          <span className="font-bold">{WORDS.wayIn.other(week)}</span>
          <span className="text-muted-foreground text-sm">
            {WORDS.role(week.role.title, week.company.name)}
          </span>
        </To>
      ))}
    </section>
  )
}
