/**
 * Where each kind of a record this phone sends home leads (EDGES, #4171;
 * C2791): a row of Settings › Home and of the header's sharing mark as a
 * `Figure`, opening the page `./kept-ways` gives the same records, or saying
 * why none does yet. One table over `LaneKind`, so a new kind without a way
 * doesn't compile.
 *
 * Pure; `components/settings/device-kept-link.tsx` opens each page.
 */
import type { Figure } from "@some-ui/shared"

import type { LaneKind } from "@/lib/home-link/lanes"
import type { LaneRow } from "@/lib/home-link/words"

import type { KeptPage, KeptWay } from "./kept-ways"
import { KEPT_WAYS } from "./kept-ways"
import { KEPT_WAY_WORDS as WORDS } from "./words"

type LaneWay =
  | KeptWay
  /** Nothing said: Clock's own work draws its way (#3981). */
  | { readonly kind: "none"; readonly why: null }

const noWay = (why: string): KeptWay => ({ kind: "none", why })

export const LANE_WAYS: Readonly<Record<LaneKind, LaneWay>> = {
  sessions: KEPT_WAYS.sessions,
  shelf: noWay(WORDS.shelf),
  reflections: KEPT_WAYS.reflections,
  prompts: KEPT_WAYS["scene-asks"],
  sessionNotes: noWay(WORDS.noPage),
  aph: KEPT_WAYS.self,
  jobs: KEPT_WAYS.jobs,
  jobFiles: KEPT_WAYS.jobs,
  interviewWeeks: {
    kind: "open",
    page: "interviewWeek",
    line: WORDS.interviewWeek,
  },
  voice: { kind: "open", page: "recordings", line: WORDS.recordings },
  ideas: KEPT_WAYS.ideas,
  episodeNotes: {
    kind: "open",
    page: "episodeNotes",
    line: WORDS.episodeNotes,
  },
  videos: noWay(WORDS.noPage),
  hunches: noWay(WORDS.noPage),
  workSpans: noWay(WORDS.noPage),
  rounds: KEPT_WAYS["rust-rounds"],
  rustWeeks: KEPT_WAYS["rust-weeks"],
  rustPastes: noWay(WORDS.noPage),
  roundLog: KEPT_WAYS["rust-round-log"],
  endings: noWay(WORDS.noPage),
  quickfirePicks: noWay(WORDS.noPage),
  clock: { kind: "none", why: null },
}

/** The pages that list what home keeps, so nothing of what is only here. */
const HOMES: ReadonlySet<KeptPage> = new Set(["ideas", "recordings"])

/** `row` as a figure: what it counts, and its way to them. */
export function laneFigure({
  kind,
  label,
  value,
  on,
  more,
  refused,
}: LaneRow): Figure<KeptPage> {
  const way = LANE_WAYS[kind]
  // None yet, or none on home, or not known yet (PO1), where the page lists
  // home's: nothing to open.
  // Those home didn't take are still on this phone, so its own page has them.
  const nothing =
    way.kind === "open" &&
    (HOMES.has(way.page) ? on !== "home" : on === "none" && refused === 0)
  // Of ones home didn't take, the page of home's says nothing: that is why.
  const none = refused > 0 ? WORDS.notTaken : null
  const opened = way.kind === "open" && !nothing
  const line = [...more, ...(opened ? [way.line] : [])].join(" ")
  return {
    value,
    label,
    ...(line === "" ? {} : { line }),
    opens: opened
      ? { kind: "open", page: way.page }
      : { kind: "none", why: way.kind === "none" ? way.why : none },
  }
}
