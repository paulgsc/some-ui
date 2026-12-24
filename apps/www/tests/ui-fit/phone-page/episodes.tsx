/**
 * Studio's Episodes, by week (EPISODES2, #3067), as the phone draws it, for
 * `../episodes-fit.spec.ts`: every genre mixed with the widest words a row
 * says (a long cards essay title, a week of the call in three parts, a
 * length), one genre, a feed that couldn't be read, and a phone not paired;
 * and the lists that lead to an episode (EDGES, #3981): the notes left on
 * them, and My data's episodes that can be let go.
 * Each is mounted under a router of its own, since its rows are links.
 */
import type { JSX } from "react"

import type { Episode } from "@/lib/call-videos/model"
import type { Note } from "@/lib/episode-feedback"
import { CATEGORIES } from "@/lib/episode-feedback/model"
import type { Chip, FeedLists } from "@/lib/episodes-feed"
import { feedView } from "@/lib/episodes-feed"
import { phoneCallDeleting } from "@/lib/my-data"
import { EpisodeRow } from "@/components/settings/device-my-data-calls"
import { FeedbackList } from "@/components/studio/episode-feedback"
import { EpisodesView } from "@/components/studio/episodes-by-week"

import { routed as routedAt } from "./my-data"

const routed = (Screen: () => JSX.Element): (() => JSX.Element) =>
  routedAt(Screen, "/journal/episodes")

const episode = (key: string, over: Partial<Episode> = {}): Episode => ({
  key,
  videoBytes: 1_000,
  restBytes: 10,
  link: null,
  receipts: [],
  ...over,
})

const LINK = { url: "https://youtu.be/sample", recordedAt: "2026-11-14" }

const LISTS: FeedLists = {
  call: {
    kind: "read",
    episodes: [
      ...[1, 2, 3].map((part) =>
        episode(part === 1 ? "2026-11-06" : `2026-11-06-p${String(part)}`, {
          week: "2026-11-06",
          part,
          of: 3,
          link: part === 1 ? LINK : null,
          date: "2026-11-06",
          durationMs: 596_000,
          weekDurationMs: 1_788_000,
        })
      ),
      episode("2026-10-30", { link: LINK }),
    ],
  },
  "cards-essay": {
    kind: "read",
    episodes: [
      episode("rust-scratchpad-2026-11-14", {
        title:
          "How the phone pairs with home, and what each side keeps once it has, checked claim by claim against both repositories",
      }),
      episode("phone-pairing-2026-11-12", { videoBytes: null }),
    ],
  },
  "interview-essay": {
    kind: "read",
    episodes: [episode("2026-w46", { date: "2026-11-09" })],
  },
  "playoff-delta": {
    kind: "read",
    episodes: [episode("2026-SF-10", { link: LINK }), episode("2026-SF-00")],
  },
  report: {
    kind: "read",
    episodes: [
      episode("2026-W45", { date: "2026-11-02", durationMs: 312_000 }),
    ],
  },
  "rust-essay": {
    kind: "read",
    episodes: [episode("2026-w45", { durationMs: 845_000 })],
  },
}

const NOTES: ReadonlyArray<Note> = Array.from({ length: 6 }, (_, i) => ({
  id: `note-${String(i)}`,
  feed: i % 2 === 0 ? "cards-essay" : "call",
  episode: i % 2 === 0 ? "rust-scratchpad-2026-11-14" : "2026-11-06",
  atMs: 192_000 + i * 60_000,
  categories: [...CATEGORIES],
  writtenAt: "2026-11-14T09:00:00.000Z",
  take: "take-1",
}))

const noop = (): void => undefined

const shown = (lists: FeedLists, chip: Chip): (() => JSX.Element) => {
  const Shown = (): JSX.Element => (
    <EpisodesView
      view={feedView(lists, chip)}
      chip={chip}
      chips
      pair={<a href="/settings">Pair with home</a>}
      thisMonday="2026-11-09"
      onTryAgain={noop}
    />
  )
  return Shown
}

export const EPISODES_FIXTURES = {
  "episodes-all": routed(shown(LISTS, "all")),
  "episodes-call": routed(shown(LISTS, "call")),
  "episodes-trouble": routed(
    shown({ ...LISTS, "playoff-delta": { kind: "away" } }, "all")
  ),
  // A conversation's episode in both cuts above the weekly story's legacy
  // weeks (PDG2 d3, the owner's prototype).
  "episodes-playoff-delta": routed(
    shown(
      {
        ...LISTS,
        "playoff-delta": {
          kind: "read",
          episodes: [
            episode("week-12-2026-12-06", {
              title:
                "Does the 49ers offense have an author, or only a schedule that flatters it?",
              origin: "conversation",
              cuts: [
                { cut: "portrait", videoBytes: 1_000, durationMs: 300_000 },
                { cut: "landscape", videoBytes: 1_200, durationMs: 300_000 },
              ],
              durationMs: 300_000,
            }),
            ...(LISTS["playoff-delta"].kind === "read"
              ? LISTS["playoff-delta"].episodes
              : []),
          ],
        },
      },
      "playoff-delta"
    )
  ),
  "episodes-unpaired": routed(
    shown({ ...LISTS, call: { kind: "unpaired" } }, "all")
  ),
  "episodes-notes": routed(() => (
    <FeedbackList
      notes={NOTES}
      known={({ id }) => ({
        word: { says: "has", since: "2026-11-07T10:00:00.000Z" },
        // The first left on this phone, the rest on another.
        isOwn: id === NOTES[0]?.id,
      })}
    />
  )),
  "episodes-let-go": routed(() => (
    <ul className="flex flex-col gap-2">
      {[LINK, null].map((link) => (
        <EpisodeRow
          key={String(link)}
          feed="cards-essay"
          episode={episode("rust-scratchpad-2026-11-14", {
            link,
            videoBytes: 1_234_567_890,
          })}
          deleting={phoneCallDeleting()}
        />
      ))}
    </ul>
  )),
} satisfies Record<string, () => JSX.Element>

export type EpisodesId = keyof typeof EPISODES_FIXTURES
