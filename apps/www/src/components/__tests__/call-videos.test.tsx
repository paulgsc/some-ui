/**
 * @vitest-environment jsdom
 *
 * Studio's Episodes plays a done cards essay from home, named by the title
 * home gives it, with its YouTube link to save as every feed's episode takes
 * one (#2999).
 */

import type { ReactNode } from "react"
import {
  resetViewport,
  setViewport,
  turnViewport,
} from "@/test-support/viewport"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as CallVideosModule from "@/lib/call-videos"
import type { FeedVideos } from "@/lib/call-videos"
import type { AssetRead, ShownAsset } from "@/lib/call-videos/assets"
import type { Episode, Feed, VideosState } from "@/lib/call-videos/model"
import { INITIAL } from "@/lib/call-videos/model"
import type { HeldPlayer } from "@/lib/episode-feedback"
import type { Refresher } from "@/lib/pull-refresh/refreshers"

const lists = vi.hoisted(
  (): {
    state: Map<string, VideosState>
    watched: Array<string>
  } => ({ state: new Map(), watched: [] })
)

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    params,
  }: {
    children: ReactNode
    params: { feed: string; key: string }
  }): ReactNode => <a href={`/${params.feed}/${params.key}`}>{children}</a>,
}))

vi.mock("@/lib/build-profile", () => ({ hasAudience: (): boolean => true }))

vi.mock("@/components/studio/episode-feedback", () => ({
  EpisodeNote: ({ player }: { player: HeldPlayer }): ReactNode => (
    <>
      <button onClick={player.noteHere}>Leave a note here</button>
      <button onClick={() => player.note({ type: "cancelled" })}>
        Not now
      </button>
    </>
  ),
}))

vi.mock("@/lib/call-videos", async (importOriginal) => {
  const actual = await importOriginal<typeof CallVideosModule>()
  const videos = (feed: Feed): FeedVideos => ({
    subscribe: () => () => undefined,
    getSnapshot: () => lists.state.get(feed) ?? INITIAL,
    open: () => Promise.resolve(),
    watch: (key, cut): Promise<void> => {
      lists.watched.push(
        cut === undefined || cut === null
          ? `${feed}/${key}`
          : `${feed}/${key}/${cut}`
      )
      return Promise.resolve()
    },
    share: () => Promise.resolve(),
    saveLink: () => Promise.resolve(),
    forget: () => Promise.resolve(true),
    letGoShare: (): void => undefined,
    stopWatch: (): void => undefined,
    seen: () => undefined,
  })
  return {
    ...actual,
    feedVideos: videos,
    videosRefresher: (): Refresher => ({
      what: "videos",
      checkAgain: (): Promise<void> => Promise.resolve(),
    }),
    episodeAsset: (): Promise<AssetRead<ShownAsset>> =>
      Promise.resolve({ kind: "none" }),
  }
})

const { EpisodeScreen } = await import("@/components/call-videos")
const { VIDEOS_WORDS } = await import("@/lib/call-videos")

const episode = (over: Partial<Episode>): Episode => ({
  key: "zfs-2026-11-02",
  videoBytes: 2_000_000,
  restBytes: 10_000,
  link: null,
  receipts: [],
  ...over,
})

const read = (
  feed: Feed,
  episodes: ReadonlyArray<Episode>,
  over: Partial<VideosState> = {}
): void => {
  lists.state.set(feed, {
    ...INITIAL,
    list: { kind: "read", episodes },
    ...over,
  })
}

function draw(node: ReactNode): void {
  const client = new QueryClient()
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

beforeEach(() => {
  setViewport(false)
})

afterEach(() => {
  resetViewport()
  cleanup()
  lists.state.clear()
  lists.watched.length = 0
})

describe("a cards essay in Studio's Episodes", () => {
  it("brings a done essay from home to watch, with its link to save", () => {
    read("cards-essay", [episode({ title: "How ZFS snapshots" })])
    draw(
      <EpisodeScreen
        feed="cards-essay"
        episodeKey="zfs-2026-11-02"
        pair={<span />}
      />
    )
    expect(
      screen.getByRole("heading", { name: "How ZFS snapshots" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /watch/i }))
    expect(lists.watched).toEqual(["cards-essay/zfs-2026-11-02"])
    expect(screen.getByLabelText("Its YouTube link")).toBeTruthy()
  })

  it("says why Share is gone in a build with no share sheet, on the episode it was tried on (F1, #3972)", () => {
    read("cards-essay", [episode({ title: "How ZFS snapshots" })], {
      shareWithdrawn: true,
      said: { kind: "shareUnavailable", key: "zfs-2026-11-02" },
    })
    draw(
      <EpisodeScreen
        feed="cards-essay"
        episodeKey="zfs-2026-11-02"
        pair={<span />}
      />
    )
    expect(screen.getByText(VIDEOS_WORDS.shareUnavailable)).toBeTruthy()
    expect(screen.queryByText(VIDEOS_WORDS.shareFailed)).toBeNull()
  })

  it("says an essay home is still making is waiting", () => {
    read("cards-essay", [episode({ videoBytes: null })])
    draw(
      <EpisodeScreen
        feed="cards-essay"
        episodeKey="zfs-2026-11-02"
        pair={<span />}
      />
    )
    expect(
      screen.getByText("Home is still making this essay's video.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: /watch/i })).toBeNull()
  })
})

describe("a week of Playoff Delta's weekly story", () => {
  it("says it is legacy, and nothing can make it again", () => {
    read("playoff-delta", [
      episode({ key: "2026-SF-10", origin: "weekly-legacy" }),
    ])
    draw(
      <EpisodeScreen
        feed="playoff-delta"
        episodeKey="2026-SF-10"
        pair={<span />}
      />
    )
    expect(screen.getByText(/^Legacy: a week of the weekly story/)).toBeTruthy()
    expect(screen.getByRole("button", { name: /watch/i })).toBeTruthy()
  })
})

describe("a conversation's episode, in two cuts (PDG2 d3)", () => {
  const talk = episode({
    key: "week-12-2026-12-06",
    videoBytes: 6_000_000,
    cuts: [
      { cut: "portrait", videoBytes: 6_000_000, durationMs: 300_000 },
      { cut: "landscape", videoBytes: 8_000_000, durationMs: 300_000 },
    ],
  })

  it("brings the cut for the way the phone is held, and the other once it is turned", () => {
    read("playoff-delta", [talk])
    draw(
      <EpisodeScreen
        feed="playoff-delta"
        episodeKey="week-12-2026-12-06"
        pair={<span />}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /watch/i }))
    turnViewport(true)
    fireEvent.click(screen.getByRole("button", { name: /watch/i }))
    expect(lists.watched).toEqual([
      "playoff-delta/week-12-2026-12-06/portrait",
      "playoff-delta/week-12-2026-12-06/landscape",
    ])
  })

  it("keeps playing the cut on the phone when it turns, and offers to bring the other (HS1)", () => {
    read("playoff-delta", [talk], {
      fetches: {
        "week-12-2026-12-06": {
          kind: "ready",
          uri: "file:///x.mp4",
          src: "/x.mp4",
        },
      },
    })
    draw(
      <EpisodeScreen
        feed="playoff-delta"
        episodeKey="week-12-2026-12-06"
        pair={<span />}
      />
    )
    const playing = document.querySelector("video")
    turnViewport(true)
    expect(document.querySelector("video")).toBe(playing)
    expect(
      screen.getByText(
        "To watch it sideways, bring the sideways cut to this phone."
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /watch/i }))
    expect(lists.watched).toEqual([
      "playoff-delta/week-12-2026-12-06/landscape",
    ])
  })

  it("says which cut plays once it is on the phone", () => {
    read("playoff-delta", [talk], {
      fetches: {
        "week-12-2026-12-06.landscape": {
          kind: "ready",
          uri: "file:///x.mp4",
          src: "/x.mp4",
        },
      },
    })
    setViewport(true)
    draw(
      <EpisodeScreen
        feed="playoff-delta"
        episodeKey="week-12-2026-12-06"
        pair={<span />}
      />
    )
    expect(
      screen.getByText(
        "Playing sideways. Turn the phone upright to watch it that way."
      )
    ).toBeTruthy()
  })
  it("takes the video's own bar away while a note on it is open, and puts it back where the note is (NM1)", () => {
    read("playoff-delta", [talk], {
      fetches: {
        "week-12-2026-12-06.landscape": {
          kind: "ready",
          uri: "file:///x.mp4",
          src: "/x.mp4",
        },
      },
    })
    setViewport(true)
    draw(
      <EpisodeScreen
        feed="playoff-delta"
        episodeKey="week-12-2026-12-06"
        pair={<span />}
      />
    )
    const video = document.querySelector("video")
    if (video === null) throw new Error("the video is ready")
    video.pause = (): void => undefined
    video.currentTime = 90
    expect(video.controls).toBe(true)
    fireEvent.click(screen.getByText("Leave a note here"))
    expect(video.controls).toBe(false)
    video.currentTime = 200
    fireEvent.seeked(video)
    expect(video.currentTime).toBe(90)
    fireEvent.click(screen.getByText("Not now"))
    expect(video.controls).toBe(true)
  })
})
