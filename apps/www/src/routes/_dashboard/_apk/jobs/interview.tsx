import type { JSX } from "react"
import { useState } from "react"
import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router"

import { usePlace } from "@/lib/engagement-places"
import { homeHoldsInterviewSend } from "@/lib/home-link/interview"
import { onHomeHeard } from "@/lib/home-link/rust-kept"
import { saidLate } from "@/lib/home-link/week-late"
import { askWeekRecord } from "@/lib/home-link/week-record"
import { ideaHome } from "@/lib/idea-hearing"
import { phoneInterviewPorts, phoneOtherSessions } from "@/lib/interview-week"
import { interviewPlaceOf } from "@/lib/interview-week/places"
import { INTERVIEW_PLACES } from "@/lib/jobs/offers"
import { NotHeld } from "@/components/jobs/interview/not-held"
import { WithOthers } from "@/components/jobs/interview/others"
import {
  InterviewWeekRuntime,
  NoInterviewWeek,
} from "@/components/jobs/interview/run"
import { InSession, sessionOf } from "@/components/jobs/interview/to"

/**
 * The interview week (IW5, #2936; IW8, #3175), the Jobs wing's fourth view
 * (C396): the week open now among those this phone holds from home. Each of
 * its pages is a route under this one, so Android's back steps through
 * them; this layout holds the week's one runtime while any of them is up.
 *
 * Its ports reach home in one way only: whether home is in reach, read from
 * the voice lane's last run (`ideaHome`). Whether home holds a send is read
 * from what the link last heard (`homeHoldsInterviewSend`), and a closed
 * week asks home's own record what was sent (`askWeekRecord`, RR30), once
 * each opening. The weeks are read beside the lanes (HERD9), and the Jobs lane takes the sends
 * (`lib/home-link/interview`).
 */
/** Which of the week's pages is up, for ENGAGE (WALK5, C861), while a week is. */
const WeekPlace = (): null => {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  usePlace(INTERVIEW_PLACES, interviewPlaceOf(pathname))
  return null
}

const PhoneInterview = ({
  initialSession,
}: {
  initialSession: string | null
}): JSX.Element => {
  // Made once per mount, and the layout mounts one per session: the session is read once.
  const [ports] = useState(() =>
    phoneInterviewPorts(
      {
        home: ideaHome,
        homeHolds: homeHoldsInterviewSend,
        onHomeHolds: onHomeHeard,
        homeSent: (week) => askWeekRecord("interview-weeks", week),
        onLate: (sent) => saidLate("interviewWeeks", sent),
      },
      initialSession
    )
  )
  const [others] = useState(() =>
    phoneOtherSessions(ports?.week.week.id ?? null)
  )
  if (ports === null && initialSession !== null)
    return <NotHeld others={others} />
  return ports === null ? (
    <NoInterviewWeek />
  ) : (
    <InterviewWeekRuntime ports={ports}>
      <WithOthers others={others}>
        <WeekPlace />
        {/* A link that named a week keeps to it, page by page (C2833). */}
        <InSession session={initialSession ?? sessionOf(ports.week.week)}>
          <Outlet />
        </InSession>
      </WithOthers>
    </InterviewWeekRuntime>
  )
}

/**
 * The phone's alone: the flag is read inline, so other builds drop the
 * week's storage and microphone (vite-env.d.ts, VITE_DEVICE_BACKEND). A
 * real step's session (#3844), or the week a take was said in, is chosen by
 * the search's `session`; each session mounts its own runtime, and one this
 * phone doesn't hold plays none (OPN1).
 */
const InterviewLayout = (): JSX.Element | null => {
  const { session } = Route.useSearch()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <PhoneInterview key={session ?? ""} initialSession={session ?? null} />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/interview")({
  component: InterviewLayout,
  // Parsed here, not by lib/interview-week, which only the phone's build carries.
  validateSearch: (search): { session?: string } =>
    typeof search.session === "string" && search.session !== ""
      ? { session: search.session }
      : {},
})
