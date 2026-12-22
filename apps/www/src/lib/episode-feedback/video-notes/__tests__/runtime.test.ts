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
import type { ShareWait } from "@/lib/share-files"

const file = (name: string, size = 10, type = ""): PickedFile =>
  Object.assign(new Blob([new Uint8Array(size)], { type }), { name })

type Shared = ForeignOutcome<"shared" | "cancelled">

type Made = {
  readonly notes: VideoNotes
  readonly say: (id: string) => void
  readonly clear: ReturnType<typeof vi.fn>
  readonly share: ReturnType<typeof vi.fn>
  readonly closed: ReadonlyArray<string>
  readonly stored: () => Working
}

type Options = {
  share?: (name: string, zip: Blob, wait: ShareWait) => Promise<Shared>
  /** Whether the phone stores a write; true unless a test says. */
  writes?: () => boolean
  audio?: () => Promise<Blob | null>
}

function made(options: Options = {}): Made {
  let stored: Working = { kind: "empty" }
  const writes = options.writes ?? ((): boolean => true)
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
        if (!writes()) return false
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
      audio:
        options.audio ??
        ((): Promise<Blob> => Promise.resolve(new Blob([new Uint8Array([7])]))),
      clear,
    },
    report: () => undefined,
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

  it("reads what a picked file is: audio by its type or its ending, else a video", () => {
    const { notes } = made()
    notes.pick(file("talk.bin", 10, "audio/mpeg"))
    expect(notes.getSnapshot().state.working).toMatchObject({
      file: { kind: "audio", name: "talk.bin", bytes: 10 },
    })
    const other = made()
    other.notes.pick(file("talk.m4a"))
    expect(other.notes.getSnapshot().state.working).toMatchObject({
      file: { kind: "audio" },
    })
    const third = made()
    third.notes.pick(file("essay.mp4"))
    expect(third.notes.getSnapshot().state.working).toMatchObject({
      file: { kind: "video" },
    })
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
      file: { name: "other.mp4" },
      notes: [],
    })
  })

  it("downloads first, then loads the other file, audio after a video", async () => {
    const { notes, say, share, clear } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp3"))
    notes.downloadThenReplace()
    await settle()
    expect(share).toHaveBeenCalledOnce()
    expect(share.mock.calls[0]?.[0]).toBe("essay-notes.zip")
    expect(clear).toHaveBeenCalledOnce()
    expect(notes.getSnapshot().state.working).toMatchObject({
      file: { kind: "audio", name: "other.mp3" },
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
    expect(sending).toEqual({ kind: "sent", count: 1, left: 0 })
    expect(state.working).toMatchObject({ downloaded: ["a"] })
  })

  describe("letting a download go (WT1, C2459)", () => {
    /** A runtime with one note and its download held at the share sheet. */
    async function held(): Promise<{
      made: Made
      wait: () => ShareWait
      end: (shared: Shared) => void
    }> {
      let end: (shared: Shared) => void = () => undefined
      let handed: ShareWait | null = null
      const m = made({
        share: (_name, _zip, wait) => {
          handed = wait
          return new Promise<Shared>((resolve) => {
            end = resolve
          })
        },
      })
      m.notes.pick(file("essay.mp4"))
      m.say("a")
      m.notes.keep(open("a", 1000))
      m.notes.download()
      await vi.waitFor(() => expect(m.share).toHaveBeenCalledOnce())
      return {
        made: m,
        wait: (): ShareWait => {
          if (handed === null) throw new Error("no share was asked")
          return handed
        },
        end: (shared): void => {
          end(shared)
        },
      }
    }

    it("let go before the sheet opened: aborted, nothing marked, and its late answer dropped", async () => {
      const { made: m, wait, end } = await held()
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "making",
        sheetOpened: false,
        behind: false,
      })
      m.notes.letGoDownload()
      expect(wait().signal.aborted).toBe(true)
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "letGo",
        mayHaveGone: false,
      })
      end({ status: "succeeded", value: "shared" })
      await settle()
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "letGo",
        mayHaveGone: false,
      })
      expect(m.stored()).toMatchObject({ downloaded: [] })
    })

    it("let go once the sheet opened: says it may have gone, and still marks nothing", async () => {
      const { made: m, wait, end } = await held()
      wait().onSheet()
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "making",
        sheetOpened: true,
        behind: false,
      })
      m.notes.letGoDownload()
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "letGo",
        mayHaveGone: true,
      })
      end({ status: "succeeded", value: "shared" })
      await settle()
      expect(m.stored()).toMatchObject({ downloaded: [] })
    })

    it("a download after a let go runs, and the old sheet's opening never speaks for it", async () => {
      const { made: m, wait } = await held()
      m.notes.letGoDownload()
      m.share.mockResolvedValueOnce({ status: "succeeded", value: "shared" })
      m.notes.download()
      wait().onSheet()
      wait().onBehind?.()
      // The old sheet and its wait speak for nothing now.
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "making",
        sheetOpened: false,
        behind: false,
      })
      await settle()
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "sent",
        count: 1,
        left: 0,
      })
    })
  })

  it("says a download waits behind an earlier share's sheet (SHR1)", async () => {
    const handed: { wait: ShareWait | null } = { wait: null }
    const m = made({
      share: (_name, _zip, wait) => {
        handed.wait = wait
        return new Promise<Shared>(() => undefined)
      },
    })
    m.notes.pick(file("essay.mp4"))
    m.say("a")
    m.notes.keep(open("a", 1000))
    m.notes.download()
    await vi.waitFor(() => expect(handed.wait).not.toBeNull())
    handed.wait?.onBehind?.()
    expect(m.notes.getSnapshot().sending).toMatchObject({ behind: true })
  })

  it("a let-go download's late failure never speaks for a newer one", async () => {
    let calls = 0
    let failFirst: (error: unknown) => void = () => undefined
    const m = made({
      share: () => {
        calls += 1
        return calls === 1
          ? new Promise<Shared>((_resolve, reject) => {
              failFirst = reject
            })
          : new Promise<Shared>(() => undefined)
      },
    })
    m.notes.pick(file("essay.mp4"))
    m.say("a")
    m.notes.keep(open("a", 1000))
    m.notes.download()
    await vi.waitFor(() => expect(calls).toBe(1))
    m.notes.letGoDownload()
    m.notes.download()
    await vi.waitFor(() => expect(calls).toBe(2))
    failFirst(new Error("late"))
    await settle()
    expect(m.notes.getSnapshot().sending).toMatchObject({ kind: "making" })
  })

  it("a failure after the download's own answer ends in words, and Download all works again", async () => {
    let writes = 0
    const m = made({
      // The pick is stored; the mark after the share throws.
      writes: () => {
        writes += 1
        if (writes > 1) throw new Error("store")
        return true
      },
    })
    m.notes.pick(file("essay.mp4"))
    m.say("a")
    m.notes.keep(open("a", 1000))
    m.notes.download()
    await vi.waitFor(() =>
      expect(m.notes.getSnapshot().sending).toEqual({
        kind: "failed",
        summary: null,
      })
    )
    m.notes.download()
    expect(m.notes.getSnapshot().sending).toMatchObject({ kind: "making" })
  })

  it("a let go while the clips are read opens no sheet", async () => {
    let read: (blob: Blob) => void = () => undefined
    const m = made({
      audio: () =>
        new Promise<Blob>((resolve) => {
          read = resolve
        }),
    })
    m.notes.pick(file("essay.mp4"))
    m.say("a")
    m.notes.keep(open("a", 1000))
    m.notes.download()
    m.notes.letGoDownload()
    read(new Blob([new Uint8Array([7])]))
    await settle()
    expect(m.share).not.toHaveBeenCalled()
    expect(m.notes.getSnapshot().sending).toEqual({
      kind: "letGo",
      mayHaveGone: false,
    })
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

  it("changes nothing, takes included, when the phone refuses the new video", () => {
    let room = true
    const { notes, say, clear } = made({ writes: () => room })
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp4"))
    room = false
    notes.replace()
    const snapshot = notes.getSnapshot()
    expect(clear).not.toHaveBeenCalled()
    expect(snapshot.refused).toBe("file")
    expect(snapshot.src).toBe("blob:1")
    expect(snapshot.state.working).toMatchObject({
      file: { name: "essay.mp4" },
    })
    expect(snapshot.state.asking?.name).toBe("other.mp4")
  })

  it("keeps asking when a note was kept while the zip was made", async () => {
    let finish: (shared: Shared) => void = () => undefined
    const { notes, say, clear } = made({
      share: () =>
        new Promise<Shared>((done) => {
          finish = done
        }),
    })
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.pick(file("other.mp4"))
    notes.downloadThenReplace()
    await settle()
    // A second download while one is made is ignored, as is a pick's reset.
    notes.download()
    notes.keep({ ...open("b", 2000), picked: ["pacing"] })
    finish({ status: "succeeded", value: "shared" })
    await settle()
    expect(clear).not.toHaveBeenCalled()
    expect(notes.getSnapshot().state.asking?.name).toBe("other.mp4")
    expect(notes.getSnapshot().sending).toEqual({
      kind: "sent",
      count: 1,
      left: 0,
    })
  })

  it("names no clip it couldn't read, and leaves its note waiting", async () => {
    const { notes, say, share } = made({
      audio: () => Promise.reject(new Error("unreadable")),
    })
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.download()
    await settle()
    expect(share).toHaveBeenCalledOnce()
    // The note whose clip was left out still waits to be downloaded.
    expect(notes.getSnapshot().sending).toEqual({
      kind: "sent",
      count: 0,
      left: 1,
    })
    expect(notes.getSnapshot().state.working).toMatchObject({ downloaded: [] })
  })

  it("starts over after a download, letting the takes go and keeping the video", async () => {
    const { notes, say, clear } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.keep(open("a", 1000))
    notes.restart()
    expect(clear).not.toHaveBeenCalled()
    notes.download()
    await settle()
    notes.restart()
    expect(clear).toHaveBeenCalledOnce()
    expect(notes.getSnapshot().refused).toBeNull()
    expect(notes.getSnapshot().src).toBe("blob:1")
    expect(notes.getSnapshot().state.working).toMatchObject({ notes: [] })
  })

  it("lets a cancelled draft's takes go with its video, though no note was kept", () => {
    const { notes, say, clear } = made()
    notes.pick(file("essay.mp4"))
    say("a")
    notes.pick(file("other.mp4"))
    expect(notes.getSnapshot().state.asking).toBeNull()
    expect(clear).toHaveBeenCalledOnce()
  })
})
