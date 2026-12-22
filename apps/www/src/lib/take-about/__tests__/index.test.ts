/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest"

import { spokenStore } from "@/lib/studio-spoken/store"
import { takeAbout } from "@/lib/take-about"
import { saidFor } from "@/lib/take-about/model"
import { browserLocalStorage } from "@/lib/tenant/storage"

describe("what the phone's stores say takes were said for", () => {
  it("finds every take of a video and of a spoken card's part by its id (C2701)", async () => {
    const kept = spokenStore(browserLocalStorage).write([
      {
        id: "c1",
        title: "The card",
        category: "introduction",
        pastedAt: "2026-12-01T10:00:00.000Z",
        parts: [
          {
            id: null,
            kind: "read",
            ask: null,
            text: "Hello",
            takes: ["t-part"],
            using: null,
          },
        ],
      },
    ])
    expect(kept).toBe(true)
    const about = takeAbout({
      ideas: () => [],
      videos: () =>
        Promise.resolve([
          {
            id: "v1",
            revisions: [{ cutList: { title: "The essay", shots: [] } }],
            takes: [{ id: "t-first" }, { id: "t-again" }],
          },
        ]),
    })
    const stop = about.subscribe(() => undefined)
    await vi.waitFor(() => {
      expect(about.getSnapshot().videos.size).toBe(1)
    })
    const page = (id: string): string | undefined =>
      saidFor(id, about.getSnapshot())?.page
    expect(page("t-first")).toBe("video:v1")
    expect(page("t-again")).toBe("video:v1")
    expect(page("t-part")).toBe("part:0:c1")
    stop()
  })
})
