import { describe, expect, it } from "vitest"

import { videoPath } from "@/lib/home-link/call-videos"

describe("videoPath (PDG2 d2)", () => {
  it("asks no cut of an episode home names none for, and only the cut of one it keeps in cuts", () => {
    expect(videoPath("playoff-delta", "2026-SF-08", null)).toBe(
      "/feeds/playoff-delta/videos/2026-SF-08/video"
    )
    expect(videoPath("playoff-delta", "week-12-2026-12-06", "landscape")).toBe(
      "/feeds/playoff-delta/videos/week-12-2026-12-06/video?cut=landscape"
    )
    expect(videoPath("cards-essay", "zfs-2026-11-02", "portrait")).toBe(
      "/feeds/cards-essay/videos/zfs-2026-11-02/video?cut=portrait"
    )
  })
})
