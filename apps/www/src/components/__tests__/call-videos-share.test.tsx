/**
 * @vitest-environment jsdom
 *
 * Share to YouTube on a feed episode's page: offered while the build has a
 * share sheet, and withdrawn once the share sheet answered that it has none
 * (F1, #3972), the page's notice saying why.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { FeedVideos } from "@/lib/call-videos"
import { VIDEOS_WORDS } from "@/lib/call-videos"
import type { VideosState } from "@/lib/call-videos/model"
import { INITIAL } from "@/lib/call-videos/model"
import { ShareToYouTube } from "@/components/call-videos-share"

afterEach(() => {
  cleanup()
})

/** A feed's videos whose snapshot is `state`; only the snapshot is read. */
const videosOf = (state: VideosState): FeedVideos => ({
  subscribe: () => () => undefined,
  getSnapshot: () => state,
  open: () => Promise.resolve(),
  watch: () => Promise.resolve(),
  share: () => Promise.resolve(),
  letGoShare: () => undefined,
  stopWatch: () => undefined,
  saveLink: () => Promise.resolve(),
  forget: () => Promise.resolve(true),
  seen: () => undefined,
})

describe("ShareToYouTube", () => {
  it("offers Share while the build has a share sheet, and withdraws it once it has none (F1)", () => {
    const { rerender } = render(
      <ShareToYouTube
        episodeKey="2026-10-30"
        cut={null}
        videos={videosOf(INITIAL)}
      />
    )
    expect(
      screen.getByRole("button", { name: VIDEOS_WORDS.share })
    ).toBeTruthy()
    rerender(
      <ShareToYouTube
        episodeKey="2026-10-30"
        cut={null}
        videos={videosOf({ ...INITIAL, shareWithdrawn: true })}
      />
    )
    expect(
      screen.queryByRole("button", { name: VIDEOS_WORDS.share })
    ).toBeNull()
  })
})
