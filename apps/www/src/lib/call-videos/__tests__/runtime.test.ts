/**
 * @vitest-environment node
 *
 * Studio's feed videos' runtime over one feed's fake ports: a video comes to
 * the phone a part at a time only on Watch, an episode already kept is ready
 * without asking home, a link home would refuse is never sent, and what fails
 * says why.
 */
import type { Mock } from "vitest"
import { describe, expect, it, vi } from "vitest"

import type { Episode, ListState } from "@/lib/call-videos/model"
import type { VideoFiles, VideosPorts } from "@/lib/call-videos/runtime"
import { createFeedVideos } from "@/lib/call-videos/runtime"

const episode = (over: Partial<Episode> = {}): Episode => ({
  key: "2026-10-30",
  videoBytes: 10,
  restBytes: 5,
  link: null,
  receipts: [],
  ...over,
})

/** `n` bytes as base64. */
const bytes = (n: number): string => Buffer.alloc(n).toString("base64")

type Fakes = {
  ports: {
    list: Mock<VideosPorts["list"]>
    part: Mock<VideosPorts["part"]>
    files: {
      size: Mock<VideoFiles["size"]>
      put: Mock<VideoFiles["put"]>
      where: Mock<VideoFiles["where"]>
      remove: Mock<VideoFiles["remove"]>
    }
    share: Mock<VideosPorts["share"]>
    saveLink: Mock<VideosPorts["saveLink"]>
    partBytes: number
  }
  kept: Map<string, number>
}

function fakes(
  list: ListState = { kind: "read", episodes: [episode()] }
): Fakes {
  const kept = new Map<string, number>()
  const ports = {
    list: vi.fn<VideosPorts["list"]>(() => Promise.resolve(list)),
    part: vi.fn<VideosPorts["part"]>((_key, start, end) =>
      Promise.resolve({
        kind: "bytes" as const,
        base64: bytes(end - start + 1),
      })
    ),
    files: {
      size: vi.fn<VideoFiles["size"]>((key) =>
        Promise.resolve(kept.get(key) ?? null)
      ),
      put: vi.fn<VideoFiles["put"]>((key, base64, first) => {
        const got = Buffer.from(base64, "base64").length
        kept.set(key, (first ? 0 : (kept.get(key) ?? 0)) + got)
        return Promise.resolve(true)
      }),
      where: vi.fn<VideoFiles["where"]>((key) =>
        Promise.resolve(
          kept.has(key)
            ? {
                uri: `file:///${key}.mp4`,
                src: `/_capacitor_file_/${key}.mp4`,
              }
            : null
        )
      ),
      remove: vi.fn<VideoFiles["remove"]>((key) => {
        kept.delete(key)
        return Promise.resolve(true)
      }),
    },
    share: vi.fn<VideosPorts["share"]>(() => Promise.resolve("shared")),
    saveLink: vi.fn<VideosPorts["saveLink"]>(() =>
      Promise.resolve({
        kind: "saved" as const,
        url: "https://youtu.be/dQw4w9WgXcQ",
      })
    ),
    partBytes: 4,
  }
  return { ports, kept }
}

describe("createFeedVideos", () => {
  it("reads the list on open, and fetches nothing until Watch", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    expect(calls.getSnapshot().list).toEqual({
      kind: "read",
      episodes: [episode()],
    })
    expect(ports.part).not.toHaveBeenCalled()
    expect(calls.getSnapshot().fetches).toEqual({})
  })

  it("keeps the list read last when an earlier read's answer lands after it", async () => {
    const { ports } = fakes()
    const older: ListState = {
      kind: "read",
      episodes: [episode({ key: "old" })],
    }
    const newer: ListState = {
      kind: "read",
      episodes: [episode({ key: "new" })],
    }
    let answerFirst: (list: ListState) => void = () => undefined
    ports.list
      .mockImplementationOnce(
        () =>
          new Promise<ListState>((answer) => {
            answerFirst = answer
          })
      )
      .mockImplementationOnce(() => Promise.resolve(newer))
    const calls = createFeedVideos(ports)
    const first = calls.open()
    await calls.open()
    answerFirst(older)
    await first
    expect(calls.getSnapshot().list).toEqual(newer)
  })

  it("ends an overtaken read only once the read that overtook it has landed", async () => {
    const { ports } = fakes()
    const newer: ListState = {
      kind: "read",
      episodes: [episode({ key: "new" })],
    }
    let answerSecond: (list: ListState) => void = () => undefined
    ports.list
      .mockImplementationOnce(() => Promise.resolve({ kind: "unreadable" }))
      .mockImplementationOnce(
        () =>
          new Promise<ListState>((answer) => {
            answerSecond = answer
          })
      )
    const calls = createFeedVideos(ports)
    let firstEnded = false
    const first = calls.open().then(() => {
      firstEnded = true
    })
    const second = calls.open()
    await Promise.resolve()
    await Promise.resolve()
    expect(firstEnded).toBe(false)
    answerSecond(newer)
    await Promise.all([first, second])
    expect(firstEnded).toBe(true)
    expect(calls.getSnapshot().list).toEqual(newer)
  })

  it("brings a video to the phone a part at a time, then hands its address", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    expect(ports.part.mock.calls.map(([, start, end]) => [start, end])).toEqual(
      [
        [0, 3],
        [4, 7],
        [8, 9],
      ]
    )
    expect(ports.files.put.mock.calls.map(([, , first]) => first)).toEqual([
      true,
      false,
      false,
    ])
    expect(calls.getSnapshot().fetches["2026-10-30"]).toEqual({
      kind: "ready",
      uri: "file:///2026-10-30.mp4",
      src: "/_capacitor_file_/2026-10-30.mp4",
    })
    // Already ready: Watch asks nothing more.
    await calls.watch("2026-10-30")
    expect(ports.part).toHaveBeenCalledTimes(3)
  })

  it("fetches an episode once when Watch is pressed twice at once", async () => {
    const { ports, kept } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await Promise.all([calls.watch("2026-10-30"), calls.watch("2026-10-30")])
    expect(ports.part).toHaveBeenCalledTimes(3)
    expect(kept.get("2026-10-30")).toBe(10)
    expect(calls.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
  })

  it("reads an episode the phone already keeps whole as ready, without asking home for it", async () => {
    const { ports, kept } = fakes()
    kept.set("2026-10-30", 10)
    const calls = createFeedVideos(ports)
    await calls.open()
    expect(calls.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
    expect(ports.part).not.toHaveBeenCalled()
  })

  it("forgets a ready episode whose file the phone no longer has, so Watch fetches it again", async () => {
    const { ports, kept } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    expect(calls.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
    kept.delete("2026-10-30")
    await calls.open()
    expect(calls.getSnapshot().fetches["2026-10-30"]).toBeUndefined()
    await calls.watch("2026-10-30")
    expect(ports.part).toHaveBeenCalledTimes(6)
    expect(calls.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
  })

  it("lets go of the phone's copy once home's went, and forgets it was ready", async () => {
    const { ports, kept } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    expect(await calls.forget("2026-10-30")).toBe(true)
    expect(kept.has("2026-10-30")).toBe(false)
    expect(calls.getSnapshot().fetches["2026-10-30"]).toBeUndefined()
  })

  it("stops bringing a video on Not now, back to Watch, and a new Watch starts after the stopped one's write (WT1)", async () => {
    const { ports, kept } = fakes()
    let finishPut = (): void => undefined
    ports.files.put.mockImplementationOnce((key, base64) => {
      const got = Buffer.from(base64, "base64").length
      return new Promise((resolve) => {
        finishPut = (): void => {
          kept.set(key, got)
          resolve(true)
        }
      })
    })
    const calls = createFeedVideos(ports)
    await calls.open()
    const watching = calls.watch("2026-10-30")
    await vi.waitFor(() => expect(ports.files.put).toHaveBeenCalled())
    calls.stopWatch("2026-10-30")
    expect(calls.getSnapshot().fetches["2026-10-30"]).toBeUndefined()
    const again = calls.watch("2026-10-30")
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The stopped Watch's write is still out: the new one hasn't asked yet.
    expect(ports.part).toHaveBeenCalledTimes(1)
    finishPut()
    await watching
    // The stopped one asked for nothing after its write; the new one starts.
    await Promise.resolve()
    await again
    // 10 bytes in parts of 4: the stopped run's one, then the new run's three.
    expect(ports.part).toHaveBeenCalledTimes(4)
    expect(calls.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
  })

  it("Not now alone asks for nothing more once the write in flight lands (WT1)", async () => {
    const { ports, kept } = fakes()
    let finishPut = (): void => undefined
    ports.files.put.mockImplementationOnce((key, base64) => {
      const got = Buffer.from(base64, "base64").length
      return new Promise((resolve) => {
        finishPut = (): void => {
          kept.set(key, got)
          resolve(true)
        }
      })
    })
    const calls = createFeedVideos(ports)
    await calls.open()
    const watching = calls.watch("2026-10-30")
    await vi.waitFor(() => expect(ports.files.put).toHaveBeenCalled())
    calls.stopWatch("2026-10-30")
    finishPut()
    await watching
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ports.part).toHaveBeenCalledTimes(1)
    expect(ports.files.put).toHaveBeenCalledTimes(1)
    expect(calls.getSnapshot().fetches["2026-10-30"]).toBeUndefined()
  })

  it("stops a fetch it lets go of, and removes the copy after the write it was in", async () => {
    const { ports, kept } = fakes()
    let finishPut = (): void => undefined
    ports.files.put.mockImplementationOnce((key, base64) => {
      const got = Buffer.from(base64, "base64").length
      return new Promise((resolve) => {
        finishPut = (): void => {
          kept.set(key, got)
          resolve(true)
        }
      })
    })
    const calls = createFeedVideos(ports)
    await calls.open()
    const watching = calls.watch("2026-10-30")
    await vi.waitFor(() => expect(ports.files.put).toHaveBeenCalled())
    const forgetting = calls.forget("2026-10-30")
    finishPut()
    await Promise.all([watching, forgetting])
    expect(kept.has("2026-10-30")).toBe(false)
    expect(ports.part).toHaveBeenCalledTimes(1)
    expect(calls.getSnapshot().fetches["2026-10-30"]).toBeUndefined()
  })

  it("opens no share of a copy while it is being let go (SHR1)", async () => {
    const { ports } = fakes()
    let removed: (went: boolean) => void = () => undefined
    ports.files.remove.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          removed = resolve
        })
    )
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    const forgetting = calls.forget("2026-10-30")
    await vi.waitFor(() => expect(ports.files.remove).toHaveBeenCalled())
    await calls.share("2026-10-30")
    expect(ports.share).not.toHaveBeenCalled()
    removed(true)
    await forgetting
  })

  it("keeps a copy that wouldn't go ready to watch", async () => {
    const { ports } = fakes()
    ports.files.remove.mockResolvedValueOnce(false)
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    const ready = calls.getSnapshot().fetches["2026-10-30"]
    // Said, so My data's sheet can tell the copy stayed (#3972).
    expect(await calls.forget("2026-10-30")).toBe(false)
    expect(calls.getSnapshot().fetches["2026-10-30"]).toEqual(ready)
  })

  it("says why a fetch failed: home gone quiet, the video gone, or the phone full", async () => {
    const away = fakes()
    away.ports.part.mockResolvedValueOnce({ kind: "away" })
    const a = createFeedVideos(away.ports)
    await a.open()
    await a.watch("2026-10-30")
    expect(a.getSnapshot().fetches["2026-10-30"]).toEqual({
      kind: "failed",
      why: "away",
    })

    const gone = fakes()
    gone.ports.part.mockResolvedValueOnce({ kind: "gone" })
    const g = createFeedVideos(gone.ports)
    await g.open()
    await g.watch("2026-10-30")
    expect(g.getSnapshot().fetches["2026-10-30"]).toEqual({
      kind: "failed",
      why: "gone",
    })

    const full = fakes()
    full.ports.files.put.mockResolvedValueOnce(false)
    const f = createFeedVideos(full.ports)
    await f.open()
    await f.watch("2026-10-30")
    expect(f.getSnapshot().fetches["2026-10-30"]).toEqual({
      kind: "failed",
      why: "phone",
    })
    // Watch again starts over.
    await f.watch("2026-10-30")
    expect(f.getSnapshot().fetches["2026-10-30"]?.kind).toBe("ready")
  })

  it("never fetches an episode with no video", async () => {
    const { ports } = fakes({
      kind: "read",
      episodes: [episode({ videoBytes: null })],
    })
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    expect(ports.part).not.toHaveBeenCalled()
  })

  it("never sends a link home would refuse, and reads the list again once one is saved", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.saveLink("2026-10-30", "https://www.youtube.com/@paulgsc")
    expect(ports.saveLink).not.toHaveBeenCalled()
    expect(calls.getSnapshot().links["2026-10-30"]).toEqual({
      kind: "notAVideo",
    })

    await calls.saveLink("2026-10-30", " https://youtu.be/dQw4w9WgXcQ ")
    expect(ports.saveLink).toHaveBeenCalledWith(
      "2026-10-30",
      "https://youtu.be/dQw4w9WgXcQ"
    )
    expect(calls.getSnapshot().said).toEqual({
      kind: "linkSaved",
      key: "2026-10-30",
    })
    expect(ports.list).toHaveBeenCalledTimes(2)
  })

  it("shares only a video the phone has, and says when the sheet failed", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.share("2026-10-30")
    expect(ports.share).not.toHaveBeenCalled()
    await calls.watch("2026-10-30")
    ports.share.mockResolvedValueOnce("failed")
    await calls.share("2026-10-30")
    expect(ports.share).toHaveBeenCalledWith(
      "file:///2026-10-30.mp4",
      "2026-10-30",
      null,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(calls.getSnapshot().said).toEqual({
      kind: "shareFailed",
      key: "2026-10-30",
    })
    expect(calls.getSnapshot().sharing).toBeNull()
  })

  it("says a share waits behind an earlier sheet until its own opens (SHR1)", async () => {
    const { ports } = fakes()
    let opened: () => void = () => undefined
    ports.share.mockImplementationOnce(
      (_uri, _key, _cut, wait) =>
        new Promise((resolve) => {
          wait.onBehind?.()
          opened = (): void => {
            wait.onSheet()
            resolve("shared")
          }
        })
    )
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    const sharing = calls.share("2026-10-30")
    await vi.waitFor(() =>
      expect(calls.getSnapshot().sharing).toMatchObject({ behind: true })
    )
    opened()
    await sharing
    expect(calls.getSnapshot().sharing).toBeNull()
  })

  it("withdraws Share in a build with no share sheet, and says why, not try again (F1, #3972)", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    ports.share.mockResolvedValueOnce("unavailable")
    await calls.share("2026-10-30")
    expect(calls.getSnapshot()).toMatchObject({
      sharing: null,
      shareWithdrawn: true,
      said: { kind: "shareUnavailable", key: "2026-10-30" },
    })
  })

  describe("letting a share go (WT1, C2459)", () => {
    type Held = {
      wait: { signal: AbortSignal; onSheet: () => void }
      end: (shared: "shared" | "cancelled" | "failed") => void
    }
    /** A runtime with its video on the phone and a share held open. */
    async function sharingHeld(): Promise<{
      calls: ReturnType<typeof createFeedVideos>
      held: Array<Held>
    }> {
      const { ports } = fakes()
      const held: Array<Held> = []
      ports.share.mockImplementation(
        (_uri, _key, _cut, wait) =>
          new Promise((resolve) => {
            held.push({ wait, end: resolve })
          })
      )
      const calls = createFeedVideos(ports)
      await calls.open()
      await calls.watch("2026-10-30")
      return { calls, held }
    }

    it("while it waits: the screen says so, one share at a time", async () => {
      const { calls, held } = await sharingHeld()
      void calls.share("2026-10-30")
      expect(calls.getSnapshot().sharing).toEqual({
        key: "2026-10-30",
        sheetOpened: false,
        behind: false,
      })
      void calls.share("2026-10-30")
      expect(held).toHaveLength(1)
      held[0]?.end("shared")
      await vi.waitFor(() => expect(calls.getSnapshot().sharing).toBeNull())
      expect(calls.getSnapshot().said).toBeNull()
    })

    it("let go before the sheet opened: aborted, back to nothing said, and its late answer dropped", async () => {
      const { calls, held } = await sharingHeld()
      const shared = calls.share("2026-10-30")
      calls.letGoShare("2026-10-30")
      expect(held[0]?.wait.signal.aborted).toBe(true)
      expect(calls.getSnapshot().sharing).toBeNull()
      expect(calls.getSnapshot().said).toBeNull()
      held[0]?.end("failed")
      await shared
      expect(calls.getSnapshot().said).toBeNull()
    })

    it("let go once the sheet opened: says the video may have gone", async () => {
      const { calls, held } = await sharingHeld()
      const shared = calls.share("2026-10-30")
      held[0]?.wait.onSheet()
      expect(calls.getSnapshot().sharing?.sheetOpened).toBe(true)
      calls.letGoShare("2026-10-30")
      expect(calls.getSnapshot().said).toEqual({
        kind: "shareMayHaveGone",
        key: "2026-10-30",
      })
      held[0]?.end("shared")
      await shared
      expect(calls.getSnapshot().said).toEqual({
        kind: "shareMayHaveGone",
        key: "2026-10-30",
      })
    })

    it("a share whose port throws ends failed, and frees the next one", async () => {
      const { ports } = fakes()
      ports.share.mockRejectedValueOnce(new Error("bridge"))
      const calls = createFeedVideos(ports)
      await calls.open()
      await calls.watch("2026-10-30")
      await calls.share("2026-10-30")
      expect(calls.getSnapshot().sharing).toBeNull()
      expect(calls.getSnapshot().said).toEqual({
        kind: "shareFailed",
        key: "2026-10-30",
      })
    })

    it("let go, then share again: the new share runs, and the old one's answer never ends it", async () => {
      const { calls, held } = await sharingHeld()
      void calls.share("2026-10-30")
      calls.letGoShare("2026-10-30")
      void calls.share("2026-10-30")
      expect(held).toHaveLength(2)
      // The let-go share's sheet opening late never marks the new one.
      held[0]?.wait.onSheet()
      expect(calls.getSnapshot().sharing?.sheetOpened).toBe(false)
      held[0]?.end("failed")
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(calls.getSnapshot().sharing).toEqual({
        key: "2026-10-30",
        sheetOpened: false,
        behind: false,
      })
      expect(calls.getSnapshot().said).toBeNull()
    })
  })
})

describe("createFeedVideos: an episode home keeps in two cuts (PDG2 d3)", () => {
  const talk = episode({
    key: "week-12-2026-12-06",
    videoBytes: 6,
    cuts: [
      { cut: "portrait", videoBytes: 6, durationMs: 1_000 },
      { cut: "landscape", videoBytes: 8, durationMs: 1_000 },
    ],
  })

  it("brings each cut as its own file, asking home for that cut", async () => {
    const { ports, kept } = fakes({ kind: "read", episodes: [talk] })
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch(talk.key, "landscape")
    expect(
      ports.part.mock.calls.every(([, , , cut]) => cut === "landscape")
    ).toBe(true)
    expect(kept.get("week-12-2026-12-06.landscape")).toBe(8)
    expect(
      calls.getSnapshot().fetches["week-12-2026-12-06.landscape"]?.kind
    ).toBe("ready")
    // Its first cut keeps the episode's own key, as every copy kept before cuts.
    await calls.watch(talk.key, "portrait")
    expect(kept.get("week-12-2026-12-06")).toBe(6)
  })

  it("finds each cut already kept on open, and lets every cut's file go", async () => {
    const { ports, kept } = fakes({ kind: "read", episodes: [talk] })
    kept.set("week-12-2026-12-06", 6)
    kept.set("week-12-2026-12-06.landscape", 8)
    const calls = createFeedVideos(ports)
    await calls.open()
    expect(Object.keys(calls.getSnapshot().fetches).sort()).toEqual([
      "week-12-2026-12-06",
      "week-12-2026-12-06.landscape",
    ])
    await calls.forget(talk.key)
    expect(kept.size).toBe(0)
    expect(calls.getSnapshot().fetches).toEqual({})
  })

  it("lets every cut's file go while home's list is away or busy", async () => {
    for (const now of [{ kind: "away" }, { kind: "busy" }] as const) {
      const { ports, kept } = fakes({ kind: "read", episodes: [talk] })
      kept.set("week-12-2026-12-06", 6)
      kept.set("week-12-2026-12-06.landscape", 8)
      const calls = createFeedVideos(ports)
      await calls.open()
      ports.list.mockResolvedValueOnce(now)
      await calls.open()
      expect(calls.getSnapshot().list.kind).toBe(now.kind)
      await calls.forget(talk.key)
      expect(kept.size).toBe(0)
      expect(calls.getSnapshot().fetches).toEqual({})
    }
  })

  it("asks no cut of an episode home names none for", async () => {
    const { ports } = fakes()
    const calls = createFeedVideos(ports)
    await calls.open()
    await calls.watch("2026-10-30")
    expect(ports.part.mock.calls.every(([, , , cut]) => cut === null)).toBe(
      true
    )
  })
})
