/**
 * What each of Studio's takes was said for (TAKES2, #3068; epic #3029),
 * joined from what the phone keeps: a note on an episode names its spoken
 * take (`lib/episode-feedback`, `take`), a video names its scenes, an idea
 * its questions, a spoken card its title (#3339). An answer to an ask
 * (recorded before asks left the phone, C1097) says its ask's number.
 * Pure; `./index` reads the stores.
 *
 * A note's take goes home as a plain take (`take:<id>`), so home keeps no
 * link back to its note: the join is the phone's alone, and a phone that
 * no longer holds the note says only that the take was recorded (C420).
 *
 * `saidFor` is the take's up edge (EDGES, #3981; C2701): the page of what
 * it was said for, found by its id alone, since each record here lists its
 * takes by id and home's list for My data carries no ref.
 */
import type { TakeAbout } from "@some-ui/soundbites"
import { parseAskId, spokenPartOfLine } from "@some-ui/video-render"

import { FEED_WORDS } from "@/lib/call-videos/words"
import type { Note } from "@/lib/episode-feedback/model"
import { CATEGORY_WORDS } from "@/lib/episode-feedback/words"
import type { Feed } from "@/lib/feeds"
import { isFeed } from "@/lib/feeds"
import { FEED_FACTS } from "@/lib/studio-index/words"

/** A video on this phone: its title, its scenes' ids in order, and every take of it. */
export type KnownVideo = {
  readonly title: string
  readonly scenes: ReadonlyArray<string>
  readonly takes: ReadonlyArray<string>
}

/** A spoken card on this phone: its title, and each part's takes, in order. */
type KnownCard = {
  readonly title: string
  readonly parts: ReadonlyArray<ReadonlyArray<string>>
}

/** An idea on this phone: its title, and the questions asked back of it. */
export type KnownIdea = {
  readonly title: string | null
  readonly asked: ReadonlyMap<string, string>
}

/** What the phone knows, by what a take's ref names. */
export type AboutSources = {
  readonly notes: ReadonlyArray<Note>
  /** By the video's id. */
  readonly videos: ReadonlyMap<string, KnownVideo>
  /** By the idea's id. */
  readonly ideas: ReadonlyMap<string, KnownIdea>
  /** By the spoken card's id. */
  readonly spoken: ReadonlyMap<string, KnownCard>
}

export const NO_SOURCES: AboutSources = {
  notes: [],
  videos: new Map(),
  ideas: new Map(),
  spoken: new Map(),
}

/** The note take `id` is the spoken part of, among `notes`. */
export const noteOf = (
  id: string,
  { notes }: Pick<AboutSources, "notes">
): Note | undefined => notes.find((each) => each.take === id)

/** The episode `note` is on, by its feed's name and its own. */
const episodeOf = (note: Note): { feed: string; episode: string } => ({
  feed: FEED_FACTS[note.feed].name,
  episode: FEED_WORDS[note.feed].label(note.episode),
})

/**
 * What take `id` (sent home under `ref`, or not yet: null) was said for, as
 * far as `sources` know; null when they know nothing its ref doesn't.
 */
export function aboutOf(
  id: string,
  ref: string | null,
  sources: AboutSources
): TakeAbout | null {
  const note = noteOf(id, sources)
  if (note !== undefined) {
    return {
      kind: "note",
      ...episodeOf(note),
      atMs: note.atMs,
      picks: note.categories.map((category) => CATEGORY_WORDS[category]),
    }
  }
  if (ref === null) return null
  const spoken = spokenPartOfLine(ref)
  if (spoken !== null) {
    return {
      kind: "spoken",
      card: spoken.card,
      title: sources.spoken.get(spoken.card)?.title ?? null,
      part: spoken.part,
    }
  }
  if (ref.startsWith("idea:")) {
    const [, idea = "", question = ""] = ref.split(":")
    const known = sources.ideas.get(idea)
    return {
      kind: "idea",
      idea: known?.title ?? null,
      // An idea's own questions are Studio's words (`aboutOfRef`); one
      // asked back is the idea's.
      question: known?.asked.get(question) ?? null,
    }
  }
  if (ref.startsWith("ask:")) {
    return {
      kind: "ask",
      ask: null,
      number: parseAskId(ref.slice("ask:".length))?.number ?? null,
    }
  }
  const parts = ref.split(":")
  if (parts.length === 3) {
    const [video = "", scene = ""] = parts
    const known = sources.videos.get(video)
    const at = known?.scenes.indexOf(scene) ?? -1
    return {
      kind: "scene",
      video: known?.title ?? null,
      scene: at === -1 ? null : at + 1,
    }
  }
  return null
}

/**
 * The page of what a take was said for: a Studio video, a note's episode at
 * its moment, or a spoken card's part (from 0). `targetOfPage` reads it
 * back; the id that may hold `:` is last.
 */
export type SaidForPage =
  | `video:${string}`
  | `episode:${Feed}:${number}:${string}`
  | `part:${number}:${string}`

/** What a take was said for, as the owner names it, and its page. */
export type SaidFor = { readonly label: string; readonly page: SaidForPage }

/**
 * What take `id` was said for, where that has a page on this phone; null
 * when no record here lists the take, or what lists it has no page of its
 * own (an idea).
 */
export function saidFor(id: string, sources: AboutSources): SaidFor | null {
  const note = noteOf(id, sources)
  if (note !== undefined) {
    const { feed, episode } = episodeOf(note)
    return {
      label: `${feed} · ${episode}`,
      page: `episode:${note.feed}:${note.atMs}:${note.episode}`,
    }
  }
  for (const [video, { title, takes }] of sources.videos) {
    if (takes.includes(id)) return { label: title, page: `video:${video}` }
  }
  for (const [card, { title, parts }] of sources.spoken) {
    const part = parts.findIndex((takes) => takes.includes(id))
    if (part !== -1) return { label: title, page: `part:${part}:${card}` }
  }
  return null
}

/** Where a page key goes, for the host's link. */
export type SaidForTarget =
  | { readonly kind: "video"; readonly video: string }
  | {
      readonly kind: "episode"
      readonly feed: Feed
      readonly key: string
      readonly atMs: number
    }
  | { readonly kind: "part"; readonly card: string; readonly part: number }

/** The target `page` names; null for a key `saidFor` never makes. */
export function targetOfPage(page: SaidForPage): SaidForTarget | null {
  const [kind, ...rest] = page.split(":")
  if (kind === "video") return { kind, video: rest.join(":") }
  if (kind === "part") {
    const [part, ...card] = rest
    return { kind, card: card.join(":"), part: Number(part) }
  }
  const [feed = "", atMs, ...key] = rest
  return kind === "episode" && isFeed(feed)
    ? { kind, feed, key: key.join(":"), atMs: Number(atMs) }
    : null
}
