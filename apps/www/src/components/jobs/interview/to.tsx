/**
 * The interview week's pages as its links name them (IW8,
 * paulgsc/some-ui#3175): the one place they are routes. The pages are the
 * Android app's alone, so a link is one only where the build carries them
 * (`hasAudience("apk")`, AUDIENCES.md A3); elsewhere it is its words.
 */
import type { JSX, ReactNode } from "react"
import { createContext, useContext } from "react"
import { assertNever } from "@some-ui/core-utils"
import type { InterviewWeek } from "@some-ui/interview-week"
import { occasionOf } from "@some-ui/interview-week"
import type { LinkOptions } from "@tanstack/react-router"
import { Link, linkOptions, useNavigate } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { SayRung } from "@/lib/interview-week/ladder"
import { CardRoute } from "@/components/card-route"

/** A page of the week. */
export type Page =
  | {
      readonly page: "interview" | "questions" | "how" | "reads" | "past"
    }
  /** Another session's first page: the week (null) or a real step's (#3844). */
  | { readonly page: "session"; readonly session: string | null }
  /** A week's essay in Studio's Episodes, by the key its feed names it (IW17). */
  | { readonly page: "essay"; readonly key: string }
  /** Studio › Renders, which says why a render couldn't finish. */
  | { readonly page: "renders" }
  /** The week's takes in Studio's one Takes (TAKES20): its interview kind, this week's. */
  | { readonly page: "takes"; readonly week: string; readonly name: string }
  | { readonly page: "read"; readonly card: string }
  | {
      readonly page: "question" | "study" | "aloud"
      readonly question: string
    }
  | {
      readonly page: "say"
      readonly question: string
      readonly rung: SayRung
    }

/**
 * The session the pages are of (#3844): a real step's id, or null for the
 * week. The layout's runtime provides it, so every link stays in its
 * session.
 */
const SessionContext = createContext<string | null>(null)

/** Holds `session` for every link under it. */
export const InSession = ({
  session,
  children,
}: {
  session: string | null
  children: ReactNode
}): JSX.Element => (
  <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
)

/** The session `week` is, as a link names it: a real step's id, or null for the week. */
export const sessionOf = (week: InterviewWeek): string | null =>
  occasionOf(week).for === "step" ? week.id : null

/** `session` as the interview pages' search carries it. */
const searchOf = (session: string | null): { session?: string } =>
  session === null ? {} : { session }

/** Where a page of the week is, in `session`: the one place its route is named. */
function routeOf(to: Page, session: string | null): LinkOptions {
  const search = searchOf(session)
  switch (to.page) {
    case "interview":
    case "session": {
      return linkOptions({ to: "/jobs/interview", search })
    }
    case "questions": {
      return linkOptions({ to: "/jobs/interview/questions", search })
    }
    case "takes": {
      return linkOptions({
        to: "/journal/takes/$kind",
        params: { kind: "interview" },
        // As home keys a week's interview takes (`about.key`), and its name for the chip.
        search: { about: `interview:${to.week}`, name: to.name },
      })
    }
    case "how": {
      return linkOptions({ to: "/jobs/interview/how", search })
    }
    case "past": {
      return linkOptions({ to: "/jobs/interview/past", search })
    }
    case "essay": {
      return linkOptions({
        to: "/journal/episodes/$feed/$key",
        // `lib/interview-week/past`'s ESSAY_FEED; named here, since that module is the phone's alone.
        params: { feed: "interview-essay", key: to.key },
      })
    }
    case "renders": {
      return linkOptions({ to: "/journal/renders" })
    }
    case "reads": {
      return linkOptions({ to: "/jobs/interview/reads", search })
    }
    case "read": {
      return linkOptions({
        to: "/jobs/interview/reads/$card",
        params: { card: to.card },
        search,
      })
    }
    case "question": {
      return linkOptions({
        to: "/jobs/interview/q/$question",
        params: { question: to.question },
        search,
      })
    }
    case "study": {
      return linkOptions({
        to: "/jobs/interview/q/$question/study",
        params: { question: to.question },
        search,
      })
    }
    case "aloud": {
      return linkOptions({
        to: "/jobs/interview/q/$question/aloud",
        params: { question: to.question },
        search,
      })
    }
    case "say": {
      return linkOptions({
        to: "/jobs/interview/q/$question/say",
        params: { question: to.question },
        search: { rung: to.rung, ...search },
      })
    }
    default: {
      return assertNever(to)
    }
  }
}

/**
 * A link to `to`, carrying `className`. With `card`, it is a card that opens
 * something (`CardRoute`, #3234), its words stacked;
 * `"brand"` for the card a page leads with. Where the build carries no pages
 * to open, the words stay plain: a card that opens nothing never takes the
 * card link's look (C630).
 */
export const To = ({
  to,
  card,
  className,
  children,
}: {
  to: Page
  card?: "card" | "brand"
  className?: string
  children: ReactNode
}): JSX.Element => {
  const session = useContext(SessionContext)
  if (!hasAudience("apk")) return <span className={className}>{children}</span>
  const where = routeOf(to, to.page === "session" ? to.session : session)
  return card === undefined ? (
    <Link {...where} className={className}>
      {children}
    </Link>
  ) : (
    <CardRoute {...where} tone={card} className={className}>
      {children}
    </CardRoute>
  )
}

/** Opens a question's page, or a read's. */
export function useOpenItem(): (
  to: Page & { page: "question" | "read" }
) => void {
  const navigate = useNavigate()
  const session = useContext(SessionContext)
  return (to) => {
    if (!hasAudience("apk")) return
    void navigate(routeOf(to, session))
  }
}
