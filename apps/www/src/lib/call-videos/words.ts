/**
 * What Studio's feed videos say (ST38, FEED4): every word in one pure table, in
 * the person's terms, held by its test to no machinery (`MACHINERY`). What
 * every feed's screen says is `VIDEOS_WORDS`; what differs by feed (its name,
 * what an episode is called, how one is labelled) is `FEED_WORDS`.
 */
import { addDays, clockOf, isoWeeksIn } from "@some-ui/core-utils"
import { WEEK_ID, weekNumber } from "@some-ui/rust-rounds/entry"
import type { Cut } from "@some-ui/video-render"

import { essayName, isEssayKey } from "@/lib/cards-essay-key"
import { FEED_FACTS, PLAYOFF_DELTA_ENDED } from "@/lib/studio-index/words"

import type { Produced, ShownAsset } from "./assets"
import type { Episode, Feed, FetchFailure } from "./model"
import type { StoppedWhy } from "./step-conveyor"

/** A share of `done` of `total`, below a hundred until it is whole. */
export function share(done: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(99, Math.floor((done / total) * 100))
}

/** A week of the call by its days (its key is its first), or `null`. */
function callWeek(key: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${key} to ${addDays(key, 6)}` : null
}

/**
 * A week of Playoff Delta by its season and week (its key is
 * `<season>-<team>-<NN>`; week `00` is the legend, the season's opening), or
 * `null`. The team's code is left out: it isn't a word the person reads.
 */
function playoffDeltaWeek(key: string): string | null {
  const parts = /^(\d{4})-[A-Za-z]+-(\d{2})$/.exec(key)
  if (parts === null) return null
  const [, season = "", week = ""] = parts
  const n = Number(week)
  return n === 0 ? `${season}, the legend` : `${season}, week ${String(n)}`
}

/** Every feed's episodes are its own: none was made by a retired show. */
const notLegacy: FeedWords["legacy"] = () => null

/**
 * What a week of Playoff Delta's weekly story is, now that the story is
 * retired (#3598): nothing makes another. Said whether home still keeps its
 * video or the owner let it go. A week is told by the `origin` home gives it
 * (`weekly-legacy`; PDG2 d2b, #3599), never by its key (C1722 until then).
 */
const PLAYOFF_DELTA_LEGACY = `Legacy: a week of the weekly story, which ended on ${PLAYOFF_DELTA_ENDED}. Nothing can make it again.`

/**
 * An ISO week by its year and number, or `null`, in each feed's own
 * spelling: a week of Rust Rounds or of the interview essay is
 * `<year>-w<NN>`, of the engagement report `<year>-W<NN>`, as home keys it.
 */
function isoWeek(key: string, letter: "w" | "W"): string | null {
  if (key.charAt(5) !== letter) return null
  const week = key.toLowerCase()
  if (!WEEK_ID.test(week)) return null
  const year = week.slice(0, 4)
  const n = weekNumber(week)
  // A week 53 in a year of 52 names no week, as `keyDay` reads it.
  return n <= isoWeeksIn(Number(year)) ? `${year}, week ${String(n)}` : null
}

/**
 * A cards essay by its subject and the day it was checked (its key is
 * `<slug>-<YYYY-MM-DD>`; C356), or `null`.
 */
function cardsEssay(key: string): string | null {
  return isEssayKey(key) ? essayName(key) : null
}

type FeedWords = {
  readonly heading: string
  readonly intro: string
  /** Said wherever its episodes are listed when they hold the owner's own voice, else `null`. */
  readonly voice: string | null
  readonly unpaired: string
  readonly older: string
  readonly none: string
  /** On an episode's page, when home's list has no such episode. */
  readonly gone: string
  /**
   * An episode by its days or its season and week, or `null` for a key that
   * reads as neither, which is never shown.
   */
  readonly week: (key: string) => string | null
  /** An episode, by its key: its `week`, or a plain word. */
  readonly label: (key: string) => string
  readonly waiting: string
  readonly linkSaved: string
  readonly letGo: string
  readonly shareTitle: (key: string) => string
  /**
   * What an episode a retired show made is, by the `origin` home gives it,
   * said wherever it is listed, or `null` for one of the feed's own (and
   * from a home before `origin`): home keeps its video and data, and
   * nothing can make it again.
   */
  readonly legacy: (origin: Episode["origin"]) => string | null
  /** What a drag down couldn't read again. */
  readonly what: string
}

export const FEED_WORDS = {
  call: {
    heading: FEED_FACTS.call.name,
    intro:
      "Home makes each week's video. Watch it here, share it to YouTube, then save its link, and the week can be let go from My data.",
    voice: null,
    unpaired: "Pair this phone with home to see the call's videos.",
    older:
      "Home doesn't keep the call's videos yet. Update home, then try again.",
    none: "Home hasn't made a video of the call yet.",
    gone: "Home doesn't have this episode any more.",
    week: callWeek,
    label: (key: string): string => callWeek(key) ?? "This week",
    waiting: "Home is still making this week's video.",
    linkSaved: "Saved. Home keeps the link with the week.",
    letGo: "You let home's copy go. The week lives on YouTube.",
    shareTitle: (key: string): string =>
      callWeek(key) === null
        ? "The weekly call"
        : `The weekly call, the week of ${key}`,
    legacy: notLegacy,
    what: "the call's videos",
  },
  "playoff-delta": {
    heading: FEED_FACTS["playoff-delta"].name,
    intro:
      "Watch each episode here, share it to YouTube, then save its link, and the episode can be let go from My data. Playoff Delta began as a weekly story; those weeks are kept as legacy.",
    voice: null,
    unpaired: "Pair this phone with home to see Playoff Delta's videos.",
    older:
      "Home doesn't keep Playoff Delta's videos yet. Update home, then try again.",
    none: "Home hasn't made an episode of Playoff Delta yet.",
    gone: "Home doesn't have this episode any more.",
    week: playoffDeltaWeek,
    label: (key: string): string => playoffDeltaWeek(key) ?? "This episode",
    waiting: "Home is still making this episode.",
    linkSaved: "Saved. Home keeps the link with the episode.",
    letGo: "You let home's copy go. The episode lives on YouTube.",
    shareTitle: (key: string): string => {
      const week = playoffDeltaWeek(key)
      return week === null ? "Playoff Delta" : `Playoff Delta, ${week}`
    },
    legacy: (origin: Episode["origin"]): string | null =>
      origin === "weekly-legacy" ? PLAYOFF_DELTA_LEGACY : null,

    what: "Playoff Delta's videos",
  },
  "rust-essay": {
    heading: FEED_FACTS["rust-essay"].name,
    intro:
      "Home makes each week's essay once the week has closed. Watch it here, share it to YouTube, then save its link, and the essay can be let go from My data.",
    voice:
      "Its video holds your voice: every take you sent that week plays in it, whole.",
    unpaired: "Pair this phone with home to see the Rust Rounds essays.",
    older:
      "Home doesn't keep the Rust Rounds essays yet. Update home, then try again.",
    none: "Home hasn't made an essay yet. Each comes after its week has closed.",
    gone: "This essay isn't among home's essays. Home lists each once its week has closed and Claude has written it.",
    week: (key: string) => isoWeek(key, "w"),
    label: (key: string): string => isoWeek(key, "w") ?? "This essay",
    waiting: "Home is still making this week's essay.",
    linkSaved: "Saved. Home keeps the link with the week.",
    letGo: "You let home's copy go. The essay lives on YouTube.",
    shareTitle: (key: string): string => {
      const week = isoWeek(key, "w")
      return week === null ? "Rust Rounds" : `Rust Rounds, ${week}`
    },
    legacy: notLegacy,
    what: "the Rust Rounds essays",
  },
  "interview-essay": {
    heading: FEED_FACTS["interview-essay"].name,
    intro:
      "Home makes each week's essay once the interview week's deadline has passed. Watch it here, share it to YouTube, then save its link.",
    voice:
      "Its video holds your voice: every take you sent that week plays in it, whole.",
    unpaired: "Pair this phone with home to see the interview essays.",
    older:
      "Home doesn't keep the interview essays yet. Update home, then try again.",
    none: "Home hasn't made an interview essay yet. Each comes once its week's deadline has passed.",
    gone: "This essay isn't among home's interview essays.",
    week: (key: string) => isoWeek(key, "w"),
    label: (key: string): string => isoWeek(key, "w") ?? "This essay",
    waiting: "Home is still making this week's essay.",
    linkSaved: "Saved. Home keeps the link with the week.",
    letGo: "You let home's copy go. The essay lives on YouTube.",
    shareTitle: (key: string): string => {
      const week = isoWeek(key, "w")
      return week === null
        ? "The interview essay"
        : `The interview essay, ${week}`
    },
    legacy: notLegacy,
    what: "the interview essays",
  },
  report: {
    heading: FEED_FACTS.report.name,
    intro:
      "Home makes each week's report from what you used, once the week has ended. Watch it here, share it to YouTube, then save its link, and home's copy can be let go from My data.",
    voice: null,
    unpaired: "Pair this phone with home to see your engagement reports.",
    older:
      "Home doesn't keep the engagement reports yet. Update home, then try again.",
    none: "Home hasn't made a report yet. Each comes after its week has ended.",
    gone: "This report isn't among home's reports. Home makes each once its week has ended, and only for a week this phone sent home what you used.",
    week: (key: string) => isoWeek(key, "W"),
    label: (key: string): string => isoWeek(key, "W") ?? "This report",
    waiting: "Home is still making this report.",
    linkSaved: "Saved. Home keeps the link with the week.",
    letGo: "You let home's copy go. The report lives on YouTube.",
    shareTitle: (key: string): string => {
      const week = isoWeek(key, "W")
      return week === null
        ? "The engagement report"
        : `The engagement report, ${week}`
    },
    legacy: notLegacy,
    what: "your engagement reports",
  },
  "cards-essay": {
    heading: FEED_FACTS["cards-essay"].name,
    intro:
      "Home makes each cards essay's video once the essay reaches it. Watch it here, share it to YouTube, then save its link. Home keeps every one until a recording it plays is deleted or let go: then its video goes from home, and home won't list or make it again.",
    voice: null,
    unpaired: "Pair this phone with home to see the cards essays.",
    older:
      "Home doesn't list the cards essays here yet. Update home, then try again. Studio › Renders plays them meanwhile.",
    none: "Home hasn't made a cards essay yet.",
    gone: "This essay isn't among home's cards essays. Home stops listing an essay once a recording it plays is deleted or let go.",
    week: cardsEssay,
    label: (key: string): string => cardsEssay(key) ?? "This essay",
    waiting: "Home is still making this essay's video.",
    linkSaved: "Saved. Home keeps the link with the essay.",
    // Never said yet: no cards essay is let go (#2999).
    letGo: "You let home's copy go. The essay lives on YouTube.",
    shareTitle: (key: string): string => {
      const name = cardsEssay(key)
      return name === null ? "A cards essay" : `A cards essay: ${name}`
    },
    legacy: notLegacy,
    what: "the cards essays",
  },
} as const satisfies Record<Feed, FeedWords>

/**
 * Whether an episode holds the owner's own voice: every one of a feed whose
 * `voice` says so, and a conversation's, which plays the owner's takes
 * (paulgsc/server docs/identity.md, C1980; PDG2 d2b, #3599).
 */
export function holdsVoice(
  feed: Feed,
  episode: Pick<Episode, "origin">
): boolean {
  return FEED_WORDS[feed].voice !== null || episode.origin === "conversation"
}

/** A part of a series, after what it is a part of: "part 2 of 3". */
const partOf = (part: number, of: number): string =>
  `part ${String(part)} of ${String(of)}`

/**
 * An episode as its lists and page name it: the title home gives it, where
 * its feed has one (a cards essay's), else its feed's `label` of what it is
 * a part of, with which part once its week is a series (the call's, #2918).
 */
export function episodeName(
  feed: Feed,
  episode: Pick<Episode, "key" | "title" | "week" | "part" | "of">
): string {
  const title = episode.title?.trim() ?? ""
  if (title !== "") return title
  const label = FEED_WORDS[feed].label(episode.week ?? episode.key)
  const { part = 1, of = 1 } = episode
  return of > 1 ? `${label}, ${partOf(part, of)}` : label
}

/**
 * Each cut of an episode's video, as the owner holds the phone to watch it
 * (PDG2 d3, the owner's prototype): never the frame's name.
 */
export const CUT_WORDS: Readonly<Record<Cut, string>> = {
  portrait: "Upright",
  landscape: "Sideways",
}

/** A shared video's title, naming its cut where the episode has two. */
export const cutTitle = (title: string, cut: Cut | null): string =>
  cut === null ? title : `${title} (${CUT_WORDS[cut].toLowerCase()})`

export const VIDEOS_WORDS = {
  /** Which cut plays, and that turning the phone plays the other. */
  /** The other cut, not on the phone yet: what Watch would bring. */
  bringCut: (cut: Cut): string =>
    cut === "portrait"
      ? "To watch it upright, bring the upright cut to this phone."
      : "To watch it sideways, bring the sideways cut to this phone.",
  playing: (cut: Cut): string =>
    cut === "portrait"
      ? "Playing upright. Turn the phone to watch it sideways."
      : "Playing sideways. Turn the phone upright to watch it that way.",
  reading: "Reading what home has…",
  away: "Home didn't answer. Try again in a moment.",
  busy: "This phone was busy with home just then. Try again in a moment.",
  unreadable: "Home's answer couldn't be read. Try again.",
  tryAgain: "Try again",
  watch: "Watch",
  /**
   * How far a video has come, over the screen; `name` says which, where
   * more than one can come at once (a feed's list, an episode's other cut).
   */
  bringing: (done: number, total: number, name?: string): string =>
    `${name === undefined ? "Bringing it" : `${name}: bringing it`} to the phone, ${String(share(done, total))}%`,
  /** An episode's other cut, as `bringing` names it. */
  cutName: (episode: string, cut: Cut): string =>
    `${episode}, ${cut === "portrait" ? "upright" : "sideways"} cut`,
  failed: {
    away: "Home stopped answering. Watch again to start over.",
    busy: "This phone was busy with home, so the video stopped coming. Watch again in a moment.",
    gone: "Home no longer has this video.",
    phone:
      "The phone couldn't keep the video. Free some space and watch again.",
  } satisfies Record<FetchFailure, string>,
  share: "Share to YouTube",
  /** While the share sheet is opened for it (WT1). */
  sharing: "Opening the share sheet…",
  /** An earlier share's sheet is still open, a let-go one included (SHR1). */
  sharingBehind: "Waiting for the earlier share sheet to close…",
  /** Let go once the sheet had opened (C2459): one video, offered by no one again. */
  shareMayHaveGone:
    "Stopped waiting. If you'd already picked where it goes, the video may have gone.",
  shareFailed: "The share sheet didn't open. Try again.",
  /** No share sheet in this build (F1): Share is withdrawn, not retried. */
  shareUnavailable:
    "This copy of the app can't open the share sheet, so it can't share the video. To share it from here, install the app's latest build.",
  linkLabel: "Its YouTube link",
  linkHint: "Paste the link YouTube gives the video once it's up.",
  save: "Save the link",
  saving: "Saving…",
  notAVideo: "That isn't a link to a YouTube video.",
  linkAway: "Home didn't answer, so the link isn't saved. Try again.",
  linkOlder: "Home didn't keep the link. Update home, then try again.",
  onYouTube: "Watch on YouTube",
} as const

/**
 * What an episode's page says of each file its render left beside the video
 * (ASSETS-R, C1300; its chapters, SFEED4): the file and what to do with it,
 * that it isn't made and whether home can make it now, and, once asked for,
 * where it stands on the conveyor (`./step-conveyor`, in Studio's renders'
 * own station words) and since when.
 */
export const ASSET_WORDS = {
  thumbnail: {
    heading: "Its thumbnail",
    there: "Save it, then set it as the video's thumbnail in YouTube Studio.",
    alt: "The episode's thumbnail",
    missing:
      "Home made none with this episode. It can make one now from the episode, and the video stays as it is.",
    line: "Home makes it from the episode, one thing at a time, and keeps it with the episode.",
  },
  description: {
    heading: "Its chapters",
    there:
      "Paste them into the YouTube description when you upload it, and YouTube shows each as a chapter.",
    what: "the chapters",
    missing:
      "This episode has none: chapters are made with the video, and none came out of this one.",
    line: "Home makes them with the video, and keeps them with it.",
  },
  conveyor: "Where it is",
  why: {
    tooLong: "Its video is longer than home makes, so this waits on the video.",
    tooLarge:
      "Its video is larger than home keeps, so this waits on the video.",
    overflow:
      "Its video's scenes run past the frame, so this waits on the video.",
    noVideo: "It's made once the episode's video is.",
    missingInput:
      "Something the episode uses isn't on home yet; it moves on by itself once it is.",
    couldNot:
      "Home tried and couldn't make it from this episode, and trying again would come out the same.",
    held: "Home is holding it until something it needs changes; it moves on by itself.",
  } satisfies Record<StoppedWhy, string>,
  when: {
    asked: (at: number, timeZone?: string): string =>
      `Asked for ${clockOf(at, timeZone)}.`,
    started: (at: number, timeZone?: string): string =>
      `In the oven since ${clockOf(at, timeZone)}.`,
    ended: (at: number, timeZone?: string): string =>
      `Off the line ${clockOf(at, timeZone)}.`,
  },
  generate: "Generate",
  asking: "Asking home…",
  save: "Save",
  /** While the share sheet is opened for the thumbnail (WT1). */
  saving: "Opening the share sheet…",
  /** Let go once the sheet had opened (C2459). */
  saveMayHaveGone:
    "Stopped waiting. If you'd already picked where it goes, the thumbnail may have gone.",
  saveFailed: "The share sheet didn't open. Try again.",
  produced: {
    older:
      "Home can't make this file for this episode: it no longer holds the episode, or it's from before it could.",
    unreadable: "Home didn't answer, so nothing was asked. Try again.",
  } satisfies Record<Exclude<Produced["kind"], "step">, string>,
} as const satisfies {
  readonly [A in ShownAsset]: {
    readonly heading: string
    readonly there: string
    readonly missing: string
    readonly line: string
  } & Readonly<Record<string, string>>
} & Readonly<Record<string, unknown>>
