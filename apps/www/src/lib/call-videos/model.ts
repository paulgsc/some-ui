/**
 * Studio's feed videos (ST38, #2661; FEED4, #2647): the episodes home holds
 * of each feed (`FEEDS`), as the screen reads them, and what the screen is
 * doing with each. Pure, so every answer
 * and every turn of the screen is held by a test; the runtime (`./runtime`)
 * owns the requests and the phone's files, one per feed.
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { assertNever, readAs } from "@some-ui/core-utils"
import { CUTS, type Cut } from "@some-ui/video-render/cuts"
import { z } from "zod"

import type { Feed } from "@/lib/feeds"
import type { Asked } from "@/lib/home-link/while-busy"

import { AssetsSchema } from "./assets"

export { FEEDS, isFeed, type Feed } from "@/lib/feeds"

const LinkSchema = z.object({
  url: z.string().min(1),
  recordedAt: z.string().min(1),
})

const ReceiptSchema = z.object({
  key: z.string().min(1),
  step: z.enum(["video", "rest"]),
  url: z.string().min(1),
  size: z.number().int().nonnegative(),
  deletedAt: z.string().min(1),
})

const EpisodeSchema = z.object({
  key: z.string().min(1),
  videoBytes: z.number().int().nonnegative().nullable(),
  restBytes: z.number().int().nonnegative().nullable(),
  link: LinkSchema.nullable(),
  receipts: z.array(ReceiptSchema),
  /**
   * What the episode is called, where its feed names it: a cards essay's
   * title, at most 200 characters. `null` for the other feeds and for an
   * essay with none, and absent from a home that came before it.
   */
  title: z.string().nullish(),
  /**
   * What it is a part of (paulgsc/some-ui#2918): the call's week by its first
   * day, so a week's parts are shown together; every other feed's episode is
   * its own. Absent from a home that came before parts.
   */
  week: z.string().min(1).optional(),
  /** Which part, from 1, of how many (`of`): 1 of 1 for an episode of one. */
  part: z.number().int().positive().optional(),
  of: z.number().int().positive().optional(),
  /**
   * The day home knows for it (`YYYY-MM-DD`; paulgsc/server#906, C416): the
   * call's week's first day, on every part; the Monday of an essay's ISO
   * week; a cards essay's own day; the day home took a Playoff Delta fill.
   * `null` when home can't read one, and absent from a home before it. The
   * episodes page groups by it, and ignores one that isn't a day rather than
   * failing the whole list.
   */
  date: z.string().nullish(),
  /**
   * How long its video runs, in milliseconds, read from the video itself:
   * `null` once the video is let go, or where home can't read it (#906).
   */
  durationMs: z.number().int().nonnegative().nullish(),
  /**
   * How long its whole week runs, every part summed, while home holds every
   * part's video, else `null`; its own length for an episode of one (#906).
   */
  weekDurationMs: z.number().int().nonnegative().nullish(),
  /**
   * What each file a render leaves beside it is doing (ASSETS-R, C1300):
   * there, not made, asked for, or tried and not made (`./assets`). Absent
   * from a home before it, as is any file it doesn't say.
   */
  assets: AssetsSchema.optional(),
  /**
   * Where the episode came from (PDG2 d2, #3599), on the Playoff Delta and
   * cards essay feeds: a week of the retired weekly show, a cut list a
   * session wrote, or a conversation the owner green-lit. Absent from a home
   * before it, and on every other feed.
   */
  origin: z.enum(["weekly-legacy", "cut-list", "conversation"]).optional(),
  /**
   * Each file of its video, by the frame it is cut for (`CUTS`), in that
   * order: a conversation has both, every other episode one. A cut whose
   * file home doesn't keep (not made yet, or let go) has no bytes or length,
   * as `videoBytes` has none then (FV1). Absent from a home before it.
   */
  cuts: z
    .array(
      z.object({
        cut: z.enum(CUTS),
        videoBytes: z.number().int().nonnegative().nullable(),
        durationMs: z.number().int().nonnegative().nullable(),
      })
    )
    .optional(),
})

const EpisodesSchema = z.object({ episodes: z.array(EpisodeSchema) })

/** An episode of a feed, as home lists it (`GET /feeds/:feed/videos`). */
export type Episode = z.infer<typeof EpisodeSchema>

/** The cuts home keeps an episode's video in, in `CUTS`' order: none named by a home before cuts. */
export const cutsOf = (episode: Pick<Episode, "cuts">): ReadonlyArray<Cut> =>
  (episode.cuts ?? []).map((c) => c.cut)

/** The cuts whose file home keeps, in `CUTS`' order. */
export const keptCutsOf = (
  episode: Pick<Episode, "cuts">
): ReadonlyArray<Cut> =>
  (episode.cuts ?? []).flatMap((c) => (c.videoBytes === null ? [] : [c.cut]))

/**
 * The cut an episode plays on a phone held `landscape` or not (PDG2 d3):
 * of the cuts whose file home keeps (every cut named, while it keeps none),
 * the one for the way it is held, else the first; `null` for an episode
 * whose home names no cut, its one video.
 */
export function cutFor(
  episode: Pick<Episode, "cuts">,
  landscape: boolean
): Cut | null {
  const kept = keptCutsOf(episode)
  const cuts = kept.length > 0 ? kept : cutsOf(episode)
  const held: Cut = landscape ? "landscape" : "portrait"
  return cuts.includes(held) ? held : (cuts[0] ?? null)
}

/**
 * What the phone calls one cut's file of an episode: the episode's own key
 * for its first cut, or none named, as every copy kept before cuts is; and
 * `<key>.<cut>` for another, a name no key takes (keys hold no `.`).
 */
export function fileKey(
  episode: Pick<Episode, "key" | "cuts">,
  cut: Cut | null
): string {
  return cut === null || cut === cutsOf(episode)[0]
    ? episode.key
    : `${episode.key}.${cut}`
}

/**
 * Every name a file the phone keeps of episode `key` can have, whatever
 * home's list says now (`fileKey`: the key itself, or `<key>.<cut>`), so
 * letting the episode go takes every cut's copy even while the list is
 * away or busy.
 */
export const fileKeysOf = (key: string): ReadonlyArray<string> => [
  key,
  ...CUTS.map((cut) => `${key}.${cut}`),
]

/**
 * How many bytes of an episode's video home keeps: every cut's it keeps
 * together, `null` while it keeps none, or its one video's for a home that
 * names no cut (`videoBytes` is the first cut's alone, for a phone before
 * cuts).
 */
export function videoBytesOf(episode: Episode): number | null {
  if (episode.cuts === undefined || episode.cuts.length === 0)
    return episode.videoBytes
  const kept = episode.cuts.flatMap((c) =>
    c.videoBytes === null ? [] : [c.videoBytes]
  )
  return kept.length === 0 ? null : kept.reduce((sum, b) => sum + b, 0)
}

/** How many bytes one cut's video is, while home has it; the episode's own for none named. */
export function cutBytes(episode: Episode, cut: Cut | null): number | null {
  if (cut === null) return episode.videoBytes
  return episode.cuts?.find((c) => c.cut === cut)?.videoBytes ?? null
}

/** What home's list says. */
export type EpisodesRead =
  | { readonly kind: "read"; readonly episodes: ReadonlyArray<Episode> }
  /** A home from before each feed's videos: it serves no such path. */
  | { readonly kind: "older" }
  | { readonly kind: "unreadable" }

export function readEpisodes(answer: HomeAnswer): EpisodesRead {
  if (answer.status === 404) return { kind: "older" }
  if (answer.status !== 200) return { kind: "unreadable" }
  const read = readAs(EpisodesSchema, answer.body)
  return read === null
    ? { kind: "unreadable" }
    : { kind: "read", episodes: read.episodes }
}

/** What a part of a video asked of home came to. */
export type PartRead =
  | { readonly kind: "bytes"; readonly base64: string }
  /** Home no longer has the video (let go since the list was read). */
  | { readonly kind: "gone" }
  | { readonly kind: "unreadable" }

/**
 * A part of a video, or why none came: home didn't answer (`away`), or this
 * phone stayed busy with home, so it wasn't asked (`busy`, #3155).
 */
export type PartAsked =
  | PartRead
  | { readonly kind: "away" }
  | { readonly kind: "busy" }

/** What a part ask of the link came to, as a video's runtime takes it. */
export function partOf(asked: Asked): PartAsked {
  switch (asked.kind) {
    case "answered": {
      return readPart(asked.answer)
    }
    case "busy": {
      return asked
    }
    case "unpaired":
    case "unreachable": {
      return { kind: "away" }
    }
    default: {
      return assertNever(asked)
    }
  }
}

export function readPart(answer: HomeAnswer): PartRead {
  if (answer.status === 404) return { kind: "gone" }
  if (answer.status !== 206 && answer.status !== 200) {
    return { kind: "unreadable" }
  }
  return answer.body === ""
    ? { kind: "unreadable" }
    : { kind: "bytes", base64: answer.body }
}

/** What saving a pasted link came to. */
export type LinkSaved =
  | { readonly kind: "saved"; readonly url: string }
  /** Home read no `YouTube` video in it. */
  | { readonly kind: "notAVideo" }
  /** Home took no cards essay's link: a home from before one took a link. */
  | { readonly kind: "older" }
  | { readonly kind: "unreadable" }

const KeptSchema = z.object({ url: z.string().min(1) })

export function readLinkSaved(feed: Feed, answer: HomeAnswer): LinkSaved {
  if (answer.status === 422) return { kind: "notAVideo" }
  if (answer.status === 404 && feed === "cards-essay") return { kind: "older" }
  if (answer.status !== 200) return { kind: "unreadable" }
  const kept = readAs(KeptSchema, answer.body)
  return kept === null
    ? { kind: "unreadable" }
    : { kind: "saved", url: kept.url }
}

/**
 * What home holds of a feed's episodes, in bytes: each video and the rest
 * it was made from (SFEED8); null when it holds nothing.
 */
export function homeBytes(episodes: ReadonlyArray<Episode>): number | null {
  const sum = episodes.reduce(
    (total, one) => total + (videoBytesOf(one) ?? 0) + (one.restBytes ?? 0),
    0
  )
  return sum === 0 ? null : sum
}

/** Where an episode stands on home. */
export type Standing =
  /** Home has the episode's words but no video yet. */
  | "waiting"
  /** Home has the video. */
  | "kept"
  /** The video was let go; its link is where it lives now. */
  | "letGo"

export function standing(episode: Episode): Standing {
  if (episode.receipts.some((receipt) => receipt.step === "video")) {
    return "letGo"
  }
  return videoBytesOf(episode) === null ? "waiting" : "kept"
}

/** The list, as the screen shows it. */
export type ListState =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly episodes: ReadonlyArray<Episode> }
  | { readonly kind: "unpaired" }
  | { readonly kind: "away" }
  /** This phone stayed busy with home, so the list wasn't asked (#3155). */
  | { readonly kind: "busy" }
  | { readonly kind: "older" }
  | { readonly kind: "unreadable" }

/**
 * The episode a page opened by its key shows, once home's list is read:
 * `null` for a key the list doesn't hold, which the page says plainly
 * (`FEED_WORDS[feed].gone`) rather than drawing nothing. Studio › Renders
 * links an episode by the key home's board names, and the board can name
 * one the list hides (an essay withdrawn, say; #2899).
 */
export function listedEpisode(list: ListState, key: string): Episode | null {
  if (list.kind !== "read") return null
  return list.episodes.find((one) => one.key === key) ?? null
}

/** An episode's video on the phone. */
export type Fetch =
  | { readonly kind: "fetching"; readonly done: number; readonly total: number }
  /** In the phone's cache, at `src` for the player and `uri` for sharing. */
  | { readonly kind: "ready"; readonly uri: string; readonly src: string }
  | { readonly kind: "failed"; readonly why: FetchFailure }

export type FetchFailure =
  /** Home didn't answer. */
  | "away"
  /** This phone stayed busy with home, so a part wasn't asked (#3155). */
  | "busy"
  /** Home no longer has the video. */
  | "gone"
  /** The phone couldn't keep it (full, or the files refused). */
  | "phone"

/** An episode's link being saved. */
export type LinkSave =
  | { readonly kind: "saving" }
  | { readonly kind: "notAVideo" }
  | { readonly kind: "older" }
  | { readonly kind: "away" }

/** What the screen says once, over itself (a `Notice`). */
type Said =
  | { readonly kind: "linkSaved"; readonly key: string }
  | { readonly kind: "shareFailed"; readonly key: string }
  /** This build has no share sheet: Share to YouTube is withdrawn (F1). */
  | { readonly kind: "shareUnavailable"; readonly key: string }
  /** Let go once the sheet had opened: it may have gone (C2459). */
  | { readonly kind: "shareMayHaveGone"; readonly key: string }

/**
 * A share to the share sheet under way (WT1, C2459): its episode, and
 * whether Android's sheet has opened.
 */
type Sharing = {
  readonly key: string
  readonly sheetOpened: boolean
  /** Waiting for an earlier share's sheet to close first (SHR1). */
  readonly behind: boolean
}

/** One feed's screen; `fetches` and `links` are by episode key. */
export type VideosState = {
  readonly list: ListState
  readonly fetches: Readonly<Partial<Record<string, Fetch>>>
  readonly links: Readonly<Partial<Record<string, LinkSave>>>
  readonly sharing: Sharing | null
  /** The share sheet is missing from this build: Share is withdrawn (F1, #3972). */
  readonly shareWithdrawn: boolean
  readonly said: Said | null
}

export const INITIAL: VideosState = {
  list: { kind: "reading" },
  fetches: {},
  links: {},
  sharing: null,
  shareWithdrawn: false,
  said: null,
}

export type VideosEvent =
  | { readonly type: "listAsked" }
  | { readonly type: "listEnded"; readonly list: ListState }
  | {
      readonly type: "fetchMoved"
      readonly key: string
      readonly fetch: Fetch
    }
  | { readonly type: "linkSaving"; readonly key: string }
  | {
      readonly type: "linkEnded"
      readonly key: string
      readonly saved: LinkSaved | { readonly kind: "away" }
    }
  /** The phone no longer holds an episode it had (its cache was cleared). */
  | { readonly type: "fetchForgotten"; readonly key: string }
  | { readonly type: "shareStarted"; readonly key: string }
  | { readonly type: "sheetOpened"; readonly key: string }
  | { readonly type: "shareBehind"; readonly key: string }
  | { readonly type: "shareEnded"; readonly key: string }
  | { readonly type: "shareFailed"; readonly key: string }
  | { readonly type: "shareUnavailable"; readonly key: string }
  /** The person let the share go (Not now). */
  | { readonly type: "shareLetGo"; readonly key: string }
  | { readonly type: "saidSeen" }

function without<T>(
  record: Readonly<Partial<Record<string, T>>>,
  key: string
): Partial<Record<string, T>> {
  const { [key]: _gone, ...rest } = record
  return rest
}

/** The screen's one way to change. */
export function step(state: VideosState, event: VideosEvent): VideosState {
  switch (event.type) {
    case "listAsked": {
      // A list already read stays on screen while it is read again.
      return state.list.kind === "read"
        ? state
        : { ...state, list: { kind: "reading" } }
    }
    case "listEnded": {
      return { ...state, list: event.list }
    }
    case "fetchMoved": {
      return {
        ...state,
        fetches: { ...state.fetches, [event.key]: event.fetch },
      }
    }
    case "fetchForgotten": {
      return { ...state, fetches: without(state.fetches, event.key) }
    }
    case "linkSaving": {
      return {
        ...state,
        links: { ...state.links, [event.key]: { kind: "saving" } },
      }
    }
    case "linkEnded": {
      const { saved, key } = event
      if (saved.kind === "saved") {
        // The runtime reads the list again, so the episode shows home's link.
        return {
          ...state,
          links: without(state.links, key),
          said: { kind: "linkSaved", key },
        }
      }
      return {
        ...state,
        links: {
          ...state.links,
          [key]:
            saved.kind === "notAVideo" || saved.kind === "older"
              ? { kind: saved.kind }
              : { kind: "away" },
        },
      }
    }
    case "shareStarted": {
      if (state.sharing !== null) return state
      return {
        ...state,
        sharing: { key: event.key, sheetOpened: false, behind: false },
      }
    }
    case "sheetOpened": {
      if (state.sharing?.key !== event.key) return state
      return {
        ...state,
        sharing: { ...state.sharing, sheetOpened: true, behind: false },
      }
    }
    case "shareBehind": {
      if (state.sharing?.key !== event.key) return state
      return { ...state, sharing: { ...state.sharing, behind: true } }
    }
    case "shareEnded": {
      if (state.sharing?.key !== event.key) return state
      return { ...state, sharing: null }
    }
    case "shareFailed": {
      if (state.sharing?.key !== event.key) return state
      return {
        ...state,
        sharing: null,
        said: { kind: "shareFailed", key: event.key },
      }
    }
    case "shareUnavailable": {
      if (state.sharing?.key !== event.key) return state
      return {
        ...state,
        sharing: null,
        shareWithdrawn: true,
        said: { kind: "shareUnavailable", key: event.key },
      }
    }
    case "shareLetGo": {
      const { sharing } = state
      if (sharing?.key !== event.key) return state
      return {
        ...state,
        sharing: null,
        said: sharing.sheetOpened
          ? { kind: "shareMayHaveGone", key: event.key }
          : state.said,
      }
    }
    case "saidSeen": {
      return { ...state, said: null }
    }
    default: {
      return assertNever(event)
    }
  }
}
