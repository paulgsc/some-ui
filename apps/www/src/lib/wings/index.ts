import type { FileRoutesByTo } from "@/routeTree.gen"

import { hasAudience } from "@/lib/build-profile"
import { CAST_WORDS } from "@/lib/cast/words"
import type { PracticeId } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { VIEWER_BUILD } from "@/lib/data-mode"
import type { Purpose } from "@/lib/purpose"
import { offeredHere } from "@/lib/purpose"

/**
 * Wings: what someone came in for. Build audiences separate the app by
 * device (where it runs); wings separate it by visit, so a wing shows its own
 * rooms and nothing of another's. Once you are in Practice, aph is not on the
 * screen; once you are in Self, studying is not.
 *
 * Every route belongs to exactly one room, to the foyer (where a wing is
 * chosen), or to the front desk (what belongs to no visit: the account, this
 * device, the theme). `routes/__tests__/wings.test.ts` checks that over the
 * real route tree, so a route added later fails until it is placed.
 *
 * "Wing", not "door": a door is already the web surface's door (invariant A4,
 * packages/some-vite-config/AUDIENCES.md). Sensitivity is not a wing either;
 * it is a property of the data, whichever wing shows it.
 */

type Path = keyof FileRoutesByTo

export type WingId =
  | "practice"
  | "self"
  | "studio"
  | "jobs"
  | "cast"
  | "clock"
  | "operate"
  | "public"

export type Wing = {
  id: WingId
  /** What the foyer and the launcher icon call it. */
  name: string
  /** One line: what you come in here for. No status, no counts (see the foyer). */
  job: string
  /** The wing's own Home on the phone, or null where the phone has none. */
  home: Path | null
  /** The wing's own settings, or null when it has none. */
  settings: Path | null
  /**
   * The wing on the desktop web: its Home and what you come in for there,
   * which differ from the phone's (Studio records the weekly call's stage on
   * the desktop, voice takes on the phone). Null where the web has none.
   */
  web: { home: Path; job: string; purpose: Purpose; lanOnly?: true } | null
  /**
   * What the wing keeps, as the strip under the web
   * header says it to the owner (CLAUDE.md, "two mandates"). Absent where the
   * web shows no strip. No wing publishes anything since the public site
   * became a CV (C1055), so the strip names only what each keeps (C1060).
   */
  exposure?: { private: string }
}

export type Room = {
  id: string
  wing: WingId
  /** The routes it owns: each one and everything under it ("/" alone is exact). */
  roots: ReadonlyArray<Path>
  /** Its label in its wing's bar on the phone, when it has a tab there. */
  tab?: string
  /** Its label in its wing's sidebar on the desktop web, when it has one there. */
  nav?: string
  /** A sample only the viewer's build serves (`lib/demo`): in its sidebar there alone. */
  viewerOnly?: true
}

export const WINGS: ReadonlyArray<Wing> = [
  {
    id: "practice",
    name: "Practice",
    job: "Study, reflect, and pick up where you left off",
    home: "/practice",
    settings: "/practice/settings",
    web: {
      home: "/app",
      job: "Study, reflect, and pick up where you left off",
      purpose: "study",
    },
    // Nothing published: the public site carries no study screen (C1055, C1060).
    exposure: {
      private: "your sessions and reflections, which stay yours",
    },
  },
  {
    id: "self",
    name: "Self",
    job: "aph, and what is yours alone",
    home: "/aph",
    settings: "/aph/settings",
    web: null,
  },
  {
    id: "studio",
    name: "Studio",
    job: "A video made in sittings, scene by scene, and bites on game day",
    home: "/journal",
    settings: null,
    web: {
      home: "/call",
      job: "Record what gets published: the weekly call's stage",
      purpose: "making",
    },
  },
  {
    id: "jobs",
    name: "Jobs",
    job: "Today's picks, your own finds, and how each went",
    home: "/jobs",
    settings: null,
    web: {
      home: "/job-run",
      job: "Read one morning's run: what it picked, and why",
      // A run read on a sample digest: how the routine works, shown.
      purpose: "presentation",
    },
    // Nothing published: the sample run left the public site (C1055, C1060).
    exposure: {
      private: "the real digests and how each application went",
    },
  },
  {
    // HOST8 (#3532): the two characters, every look previewed. The phone's
    // alone, and its name is the owner's to change (C1531).
    id: "cast",
    name: CAST_WORDS.wing.name,
    job: CAST_WORDS.wing.job,
    home: "/cast",
    settings: null,
    web: null,
  },
  {
    // CLK3 (#3706): the day planned as a guess, and what happened. The phone's alone.
    id: "clock",
    name: CLOCK_WORDS.wing.name,
    job: CLOCK_WORDS.wing.job,
    home: "/clock",
    // The owner's tree of modes (#3965): the wing's gear.
    settings: "/clock-modes",
    web: null,
  },
  {
    id: "operate",
    name: "Operate",
    job: "Lessons for every learner",
    home: null,
    settings: null,
    web: {
      home: "/lessons",
      job: "Make what gets published: lessons, the résumé",
      purpose: "making",
      lanOnly: true,
    },
  },
  {
    id: "public",
    name: "Public",
    job: "The published front: what anyone can see",
    home: null,
    settings: null,
    web: null,
  },
]

export const ROOMS: ReadonlyArray<Room> = [
  { id: "practice-home", wing: "practice", roots: ["/practice"], tab: "Home" },
  { id: "dashboard", wing: "practice", roots: ["/app"], nav: "Home" },
  {
    id: "sessions",
    wing: "practice",
    roots: ["/sessions"],
    tab: "Study",
    nav: "Sessions",
  },
  // Speak takes its place in the bar (#4724); the page goes in a change of its own.
  { id: "soundbites", wing: "practice", roots: ["/soundbites"] },
  // Opened from Practice Home's card (#2235, the owner's D2), not a tab.
  { id: "rust-rounds", wing: "practice", roots: ["/rust-rounds"] },
  // Opened from Practice Home's card too (#4471), not a tab.
  { id: "quickfire", wing: "practice", roots: ["/quickfire"] },
  {
    id: "rust-rounds-sample",
    wing: "practice",
    roots: ["/rust-rounds-sample"],
    nav: "Rust Rounds",
    viewerOnly: true,
  },
  // Home's web app alone, opened from Practice's menu on the phone (#4684).
  { id: "readings", wing: "practice", roots: ["/readings"] },
  { id: "profile", wing: "practice", roots: ["/profile"], nav: "Profile" },
  { id: "aph", wing: "self", roots: ["/aph"] },
  // The tab says the place's one name, as the foyer and the page do (ST34);
  // the path keeps its old name, since a path is never said.
  { id: "journal", wing: "studio", roots: ["/journal"], tab: "Studio" },
  { id: "game-week", wing: "studio", roots: ["/game-week"], tab: "Game day" },
  { id: "burn-ins", wing: "studio", roots: ["/burn-ins", "/captions"] },
  { id: "call", wing: "studio", roots: ["/call"] },
  { id: "essay", wing: "studio", roots: ["/essay"] },
  // The phone's Rust Rounds card, photographed for the essay (RR31).
  { id: "rust-screen", wing: "studio", roots: ["/rust-screen"] },
  { id: "report", wing: "studio", roots: ["/report"] },
  { id: "jobs", wing: "jobs", roots: ["/jobs"] },
  { id: "job-run", wing: "jobs", roots: ["/job-run"], nav: "Morning run" },
  { id: "cast", wing: "cast", roots: ["/cast"] },
  {
    id: "clock",
    wing: "clock",
    roots: ["/clock"],
    tab: CLOCK_WORDS.tabs.today,
  },
  // CLK5 (#3708): beside Today, not under it, so each tab is current only on its own page.
  {
    id: "clock-week",
    wing: "clock",
    roots: ["/clock-week"],
    tab: CLOCK_WORDS.tabs.week,
  },
  {
    id: "clock-facts",
    wing: "clock",
    roots: ["/clock-facts"],
    tab: CLOCK_WORDS.tabs.facts,
  },
  {
    id: "clock-over-time",
    wing: "clock",
    roots: ["/clock-over-time"],
    tab: CLOCK_WORDS.tabs.overTime,
  },
  // The wing's settings (#3965): opened by its gear, no tab of its own.
  { id: "clock-modes", wing: "clock", roots: ["/clock-modes"] },
  { id: "lessons", wing: "operate", roots: ["/lessons"], nav: "Lessons" },
  // Administration (#2357): offered from the home network's launcher and
  // front page (`lib/site-map`), not a sidebar, since Operate's web side is
  // making and the `lan` build offers administration.
  { id: "home-switches", wing: "operate", roots: ["/home-switches"] },
  { id: "asks", wing: "operate", roots: ["/asks"] },
  { id: "cooking", wing: "operate", roots: ["/cooking"] },
  { id: "dashboards", wing: "operate", roots: ["/dashboards"] },
  {
    id: "resume-build",
    wing: "operate",
    roots: ["/resume-build"],
    nav: "Résumé build",
  },
  {
    id: "landing",
    wing: "public",
    roots: ["/", "/mission", "/assurance", "/extensions", "/authorship"],
  },
  { id: "resume", wing: "public", roots: ["/resume"], nav: "Résumé" },
]

/** Where a wing is chosen: the phone's plain icon opens here. */
export const FOYER = "/foyer" satisfies Path

/** Where the phone opens `id`'s wing, or null where the phone has none. */
export const wingHome = (id: WingId): Path | null =>
  WINGS.find((wing) => wing.id === id)?.home ?? null

/**
 * Where each practice Clock plans is done on the phone: what the reminder
 * opens (CLK10) and what the foyer's nudge opens (#3942).
 */
export const PRACTICE_HOME = {
  topik: "/practice",
  "rust-rounds": "/rust-rounds",
  interview: "/jobs/interview",
} as const satisfies Readonly<Record<PracticeId, Path>>

/** What belongs to no wing: the account, this device, the theme. */
export const FRONT_DESK: ReadonlyArray<Path> = ["/settings", "/auth"]

/** Whether `root` owns `pathname`: itself or under it; "/" only itself. */
export function owns(root: string, pathname: string): boolean {
  if (root === "/") return pathname === "/"
  return pathname === root || pathname.startsWith(`${root}/`)
}

/** The room `pathname` is in, or undefined (the foyer, the front desk). */
function roomOf(pathname: string): Room | undefined {
  return ROOMS.find((room) => room.roots.some((root) => owns(root, pathname)))
}

/** The wing `pathname` is in, or undefined outside every wing. */
export function wingOf(pathname: string): Wing | undefined {
  const room = roomOf(pathname)
  return room && WINGS.find((wing) => wing.id === room.wing)
}

/**
 * A wing's rooms that have a tab, in registry order. Tabs are the phone's bar,
 * whose rooms are "apk" pages, so a build without them has none (A3,
 * packages/some-vite-config/AUDIENCES.md).
 */
export function tabsOf(wing: WingId): ReadonlyArray<Room & { tab: string }> {
  if (!hasAudience("apk")) return []
  return ROOMS.filter(
    (room): room is Room & { tab: string } =>
      room.wing === wing && room.tab !== undefined
  )
}

/**
 * The wings the desktop web's foyer offers in this build: each with a web
 * Home, the home network's own only where this build carries it (A3,
 * packages/some-vite-config/AUDIENCES.md), and only those whose purpose this
 * build's navigation offers (`lib/purpose`).
 */
export function webWingsHere(): ReadonlyArray<
  Wing & { web: NonNullable<Wing["web"]> }
> {
  return WINGS.filter(
    (wing): wing is Wing & { web: NonNullable<Wing["web"]> } => onWebHere(wing)
  )
}

/**
 * Whether `wing` has a side on the desktop web's navigation in this build
 * (A3, `lib/purpose`).
 */
function onWebHere(wing: Wing): boolean {
  return (
    wing.web !== null &&
    (wing.web.lanOnly !== true || hasAudience("lan")) &&
    offeredHere(wing.web.purpose)
  )
}

/**
 * A wing's rooms in its sidebar on the desktop web, in registry order, and
 * none for a wing this build's web does not carry (A3,
 * packages/some-vite-config/AUDIENCES.md) or its navigation does not offer
 * (`lib/purpose`). A viewer's sample is listed only in the viewer's build,
 * the one that serves it.
 */
export function navOf(
  wing: Wing,
  viewer: boolean = VIEWER_BUILD
): ReadonlyArray<Room & { nav: string }> {
  if (!onWebHere(wing)) return []
  return ROOMS.filter(
    (room): room is Room & { nav: string } =>
      room.wing === wing.id &&
      room.nav !== undefined &&
      (room.viewerOnly !== true || viewer)
  )
}

/** A wing's settings on the desktop web, where it has a web side here. */
export function webSettingsOf(wing: Wing): Path | null {
  return onWebHere(wing) ? wing.settings : null
}
