import type { JSX } from "react"
import { useEffect, useState } from "react"
import { RustRounds, RustWeek, WEEK_WORDS } from "@some-ui/rust-rounds"
import { Button } from "@some-ui/shared"
import { createFileRoute, Link } from "@tanstack/react-router"

import { usePlace } from "@/lib/engagement-places"
import { askHeard } from "@/lib/home-link/heard"
import { roundLogFromHome, watchRoundLog } from "@/lib/home-link/round-log-copy"
import {
  roundsPlayedAtHome,
  watchRoundsPlayed,
} from "@/lib/home-link/round-played-copy"
import { homeHoldsWeekSend, onHomeHeard } from "@/lib/home-link/rust-kept"
import { watchRustScreen } from "@/lib/home-link/rust-reads"
import {
  homeWeekSpans,
  onSpansHeard,
  spanEventAtHome,
  spansOpenAtHome,
} from "@/lib/home-link/rust-spans"
import { askAudio } from "@/lib/home-link/voice-audio"
import { saidLate } from "@/lib/home-link/week-late"
import {
  askRustWeekRecord,
  askRustWeekReplies,
} from "@/lib/home-link/week-record"
import { ideaHome } from "@/lib/idea-hearing"
import {
  phoneRustRoundsPorts,
  phoneRustWeekPorts,
  phoneWork,
} from "@/lib/rust-rounds"
import { askReadings } from "@/lib/rust-rounds/readings"

/**
 * Rust Rounds on screen, its root (`@some-ui/engagement`'s `rust-rounds`
 * pipeline, RR32): every day it is opened counts, the week or the cards.
 */
const ON_SCREEN = {
  pipeline: "rust-rounds",
  affordance: "screen",
  surface: "apk",
} as const

/**
 * Rust Rounds (#2231). Opened from Practice Home's card, it lands on the
 * week open now (RR13, #2688): its brief, a card per ticket, a take per
 * ticket, looked over and sent home together. While this phone holds no
 * week from home, and from the brief's "The rounds from before" until RR20
 * retires them, it is the cards (#2235): small programs and what rustc
 * really did with them, with no length and no end.
 *
 * The week's ports reach home in two ways only: whether home is in reach,
 * read from the voice lane's last run (`ideaHome`), and the words home heard
 * in a take sent (`askHeard`, one `GET /voice-notes/:id/heard` per take
 * without words, each time the week opens already sent). They also read
 * whether home holds a send of the week, from what the link last heard
 * (`homeHoldsWeekSend`, RR22), never asking home, and what home last said
 * of the work tracker's spans (`lib/home-link/rust-spans`, RR26), home's
 * own record of the week (`askRustWeekRecord`, RR30, #3269), the routine's
 * replies to what was said on its readings (`askRustWeekReplies`, RR40) and a take of the
 * opening's audio from home (`askAudio`, RR6's read). They are handed in here, not by `lib/rust-rounds`:
 * `lib/home-link`'s voice lane imports that module, so it can't import the
 * link back. A week's published readings are asked for the same way
 * (`askReadings`, RR40), of the web and never of home.
 */
const PhoneRustRounds = ({
  initialCards,
}: {
  /** Whether it opens on the cards, though a week is held. */
  initialCards: boolean
}): JSX.Element => {
  usePlace(ON_SCREEN, "screen")
  // Made once per mount: the session and the week read them once.
  const [ports] = useState(() => ({
    rounds: {
      ...phoneRustRoundsPorts(),
      fromHome: roundLogFromHome,
      playedAtHome: roundsPlayedAtHome,
    },
    week: phoneRustWeekPorts({
      home: ideaHome,
      heard: askHeard,
      homeHolds: homeHoldsWeekSend,
      onHomeHolds: onHomeHeard,
      work: phoneWork({
        homeOpen: spansOpenAtHome,
        onHome: onSpansHeard,
        homeWeek: homeWeekSpans,
        atHome: spanEventAtHome,
      }),
      homeRecord: askRustWeekRecord,
      onLate: (sent) => saidLate("rustWeeks", sent),
      homeAudio: askAudio,
      askReadings,
      askReplies: askRustWeekReplies,
    }),
  }))
  // What was played, by this phone and others, asked for before the cards are opened.
  useEffect(watchRoundsPlayed, [])
  useEffect(watchRoundLog, [])
  // The weeks, their time and the rounds home holds, and at every pull.
  useEffect(watchRustScreen, [])
  const [rounds, setRounds] = useState(initialCards)
  if (ports.week === null || rounds) return <RustRounds ports={ports.rounds} />
  return (
    <RustWeek
      ports={ports.week}
      onRounds={() => setRounds(true)}
      back={
        <Button asChild variant="outline">
          <Link to="/practice">{WEEK_WORDS.backToPractice}</Link>
        </Button>
      }
    />
  )
}

/** `?view=cards`: opened on the cards, as My data's Rust Rounds does (C2776). */
type RustRoundsSearch = { view?: "cards" }

const validateRustRoundsSearch = (
  search: Record<string, unknown>
): RustRoundsSearch => (search.view === "cards" ? { view: "cards" } : {})

/**
 * The phone's alone: the flag is read inline, so other builds drop the
 * session's storage and microphone (vite-env.d.ts, VITE_DEVICE_BACKEND).
 */
const RustRoundsRoute = (): JSX.Element | null => {
  const { view } = Route.useSearch()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    // A session of its own for each link, so it opens where the link says.
    <PhoneRustRounds key={view ?? "week"} initialCards={view === "cards"} />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/rust-rounds")({
  validateSearch: validateRustRoundsSearch,
  component: RustRoundsRoute,
})
