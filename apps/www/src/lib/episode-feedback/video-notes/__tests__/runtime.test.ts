/**
 * @vitest-environment node
 *
 * The runtime over its ports: a replaced video takes its takes, a download
 * marks what it carried, and "download first" loads the other only after.
 */
import type { ForeignOutcome } from "@some-ui/intent-kit"
import type { PatternTake } from "@some-ui/voice-capture"
import { describe, expect, it, vi } from "vitest"

import type { Draft } from "@/lib/episode-feedback"
import type { Working } from "@/lib/episode-feedback/video-notes"
import { fileNoteLine } from "@/lib/episode-feedback/video-notes"
import type {
  PickedFile,
  VideoNotes,
} from "@/lib/episode-feedback/video-notes/runtime"
import { createVideoNotes } from "@/lib/episode-feedback/video-notes/runtime"

const file = (name: string, size = 10): PickedFile =>
  Object.assign(new Blob([new Uint8Array(size)]), { name })

type Shared = ForeignOutcome<"shared" | "cancelled">

type Made = {
  readonly notes: VideoNotes
  readonly say: (id: string) => void
  readonly clear: ReturnType<typeof vi.fn>
  readonly share: ReturnType<typeof vi.fn>
  readonly closed: ReadonlyArray<string>
  readonly stored: () => Working
}

function made(options: { share?: () => Promise<Shared> } = {}): Made {
  let stored: Working = { kind: "empty" }
  let listed: Array<PatternTake> = []
  const clear = vi.fn(() => {
    listed = []
  })
  const share = vi.fn(
    options.share ??
      ((): Promise<Shared> =>
        Promise.resolve({ status: "succeeded", value: "shared" }))
  )
  const closed: Array<string> = []
  let n = 0
  const notes = createVideoNotes({
    store: {
      read: () => stored,
      write: (working) => {
        stored = working
        return true
      },
      keep: (_before, next) => {
        stored = next
        return "kept"
      },
    },
    takes: {
      listed: () => listed,
      clips: () =>
        new Map(listed.map((t) => [t.id, { mimeType: "audio/webm" }])),
      audio: () => Promise.resolve(new Blob([new Uint8Array([7])])),
      clear,
    },
    share,
    address: {
      open: () => `blob:${(n += 1)}`,
      close: (src) => closed.push(src),
    },
    now: () => new Date("2026-12-03T20:00:00Z"),
  })
  const say = (id: string): void => {
    listed = [
      {
        id: `take-${id}`,
        answers: fileNoteLine(id),
        durationMs: 2000,
        recordedAt: "2026-12-03T20:00:00.000Z",
        standing: "current",
        kept: { place: "phone" },
      },
      ...listed,
    ]
  }
  return { notes, say, clear, share, closed, stored: () => stored }
}

const open = (id: string, atMs: number): Extract<Draft, { kind: "open" }> => ({
  kind: "open",
  id,
  atMs,
  picked: [],
  refused: null,
})

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

describe("the video notes runtime", () => {
  it("keeps a note with something said, naming its take", () => {
    const { notes, say, stored } = made()
    notes.pick(file("essay.mp4"))
    expect(notes.getSnapshot().src).toBe("blob:1")
    expect(notes.keepable(open("a", 1000))).toBe(false)
    expect(notes.keep(open("a", 1000))).toBeNull()
    say("a")
    expect(notes.keep(open("a", 1000))).toBe("kept")
    const working = stored()
    expect(working.kind === "working" && working.notes[0]?.take).toBe("take-a")
  })

  it("asks before another video, and lets the takes go with the old one", () => {
    const { notes, say, clear, closed } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp4"))
    expect(notes.getSnapshot().state.asking?.name).toBe("other.mp4")
    expect(clear).not.toHaveBeenCalled()
    notes.replace()
    expect(clear).toHaveBeenCalledOnce()
    expect(closed).toEqual(["blob:1"])
    expect(notes.getSnapshot().src).toBe("blob:2")
    expect(notes.getSnapshot().state.working).toMatchObject({
      video: { name: "other.mp4" },
      notes: [],
    })
  })

  it("downloads first, then loads the other video", async () => {
    const { notes, say, share, clear } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp4"))
    notes.downloadThenReplace()
    await settle()
    expect(share).toHaveBeenCalledOnce()
    expect(share.mock.calls[0]?.[0]).toBe("essay-notes.zip")
    expect(clear).toHaveBeenCalledOnce()
    expect(notes.getSnapshot().state.working).toMatchObject({
      video: { name: "other.mp4" },
    })
  })

  it("stays on the old video when the download is backed out of", async () => {
    const { notes, say, clear } = made({
      share: () => Promise.resolve({ status: "succeeded", value: "cancelled" }),
    })
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp4"))
    notes.downloadThenReplace()
    await settle()
    expect(clear).not.toHaveBeenCalled()
    expect(notes.getSnapshot().sending).toEqual({ kind: "cancelled" })
    expect(notes.getSnapshot().state.asking?.name).toBe("other.mp4")
  })

  it("marks what a download carried, and nothing kept after", async () => {
    const { notes, say } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.download()
    await settle()
    notes.keep({ ...open("b", 2000), picked: ["pacing"] })
    const { state, sending } = notes.getSnapshot()
    expect(sending).toEqual({ kind: "sent", count: 1 })
    expect(state.working).toMatchObject({ downloaded: ["a"] })
  })

  it("reopens the same video without asking, after a relaunch", () => {
    const { notes, clear } = made()
    notes.pick(file("essay.mp4"))
    notes.close()
    expect(notes.getSnapshot().src).toBeNull()
    notes.pick(file("essay.mp4"))
    expect(notes.getSnapshot().state.asking).toBeNull()
    expect(notes.getSnapshot().src).toBe("blob:2")
    expect(clear).not.toHaveBeenCalled()
  })
})
