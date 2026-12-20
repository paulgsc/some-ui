/**
 * @vitest-environment jsdom
 */

import type { IntentError } from "@some-ui/intent-kit"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  fileFree,
  installShareSidecar,
  notShared,
  runsNatively,
  shareFiles,
  shareUris,
} from "@/lib/share-files"

const share = vi.hoisted(() => vi.fn())
const writeFile = vi.hoisted(() => vi.fn())
const rmdir = vi.hoisted(() => vi.fn())

vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: { rmdir, writeFile },
}))
vi.mock("@capacitor/share", () => ({ Share: { share } }))

beforeEach(() => {
  // A failure is reported (`reportFailure`); the console line is not under test.
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  share.mockReset().mockResolvedValue({})
  writeFile
    .mockReset()
    .mockImplementation(({ path }: { path: string }) =>
      Promise.resolve({ uri: `file:///${path}` })
    )
  rmdir.mockReset().mockResolvedValue(undefined)
})

/** A let go's signal, and the sheet's opening heard. */
function letGoWait(): {
  controller: AbortController
  wait: { signal: AbortSignal; onSheet: () => void }
  sheets: () => number
} {
  const controller = new AbortController()
  let sheets = 0
  return {
    controller,
    wait: {
      signal: controller.signal,
      onSheet: (): void => {
        sheets += 1
      },
    },
    sheets: () => sheets,
  }
}

afterEach(() => {
  installShareSidecar(undefined)
})

describe("shareFiles", () => {
  it("treats backing out of the sheet as cancelled, a missing plugin as unavailable, and anything else as a failure", async () => {
    await expect(shareFiles("out", "t", [])).resolves.toEqual({
      status: "succeeded",
      value: "shared",
    })

    share.mockRejectedValueOnce(new Error("Share canceled"))
    await expect(shareFiles("out", "t", [])).resolves.toEqual({
      status: "succeeded",
      value: "cancelled",
    })

    share.mockRejectedValueOnce({ code: "UNIMPLEMENTED" })
    await expect(shareFiles("out", "t", [])).resolves.toMatchObject({
      status: "failed",
      error: { kind: "unavailable", retryable: false },
    })

    share.mockRejectedValueOnce(
      new Error("Can't share while sharing is in progress")
    )
    await expect(shareFiles("out", "t", [])).resolves.toMatchObject({
      status: "failed",
      error: { kind: "unknown", retryable: true },
    })
  })

  it("runs shares to one place one at a time, so none deletes files a sheet holds", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const first = shareFiles("out", "t", [])
    const second = shareFiles("out", "t", [])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    close()
    await expect(first).resolves.toMatchObject({ value: "shared" })
    await expect(second).resolves.toMatchObject({ value: "shared" })
    expect(share).toHaveBeenCalledTimes(2)
  })

  it("tells the sidecar when a sheet opens and when it settles, and shares the same when the sidecar throws", async () => {
    const events: Array<string> = []
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    installShareSidecar({
      opening: (dir) => {
        events.push(`open ${dir}`)
        return (): void => {
          events.push(`settle ${dir}`)
        }
      },
    })
    const shared = shareFiles("out", "t", [])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    expect(events).toEqual(["open out"])
    close()
    await expect(shared).resolves.toMatchObject({ value: "shared" })
    await vi.waitFor(() => expect(events).toEqual(["open out", "settle out"]))

    installShareSidecar({
      opening: () => {
        throw new Error("sidecar")
      },
    })
    await expect(shareFiles("out", "t", [])).resolves.toMatchObject({
      value: "shared",
    })
  })
})

describe("letting a share go (WT1, C2459)", () => {
  const FILES = [
    { name: "a.txt", data: "a" },
    { name: "b.txt", data: "b" },
  ]

  it("let go while its files are written: abandoned at once, the rest unwritten, and no sheet opens", async () => {
    let written: () => void = () => undefined
    writeFile.mockImplementationOnce(
      ({ path }: { path: string }) =>
        new Promise((resolve) => {
          written = (): void => resolve({ uri: `file:///${path}` })
        })
    )
    const { controller, wait, sheets } = letGoWait()
    const shared = shareFiles("out", "t", FILES, wait)
    await vi.waitFor(() => expect(writeFile).toHaveBeenCalledOnce())
    controller.abort()
    await expect(shared).resolves.toEqual({ status: "abandoned" })
    written()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(writeFile).toHaveBeenCalledOnce()
    expect(share).not.toHaveBeenCalled()
    expect(sheets()).toBe(0)
  })

  it("let go while an audio file is read for writing: it is never written (Codex on #4051)", async () => {
    let cleared: () => void = () => undefined
    rmdir.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          cleared = resolve
        })
    )
    const { controller, wait, sheets } = letGoWait()
    const shared = shareFiles(
      "blob",
      "t",
      [{ name: "take.m4a", data: new Blob(["audio"]) }],
      wait
    )
    // The let go lands as the blob's read begins: after the loop's check,
    // before the read settles on a later task.
    const { readAsDataURL } = FileReader.prototype
    const reading = vi
      .spyOn(FileReader.prototype, "readAsDataURL")
      .mockImplementation(function (this: FileReader, blob: Blob): void {
        controller.abort()
        readAsDataURL.call(this, blob)
      })
    await vi.waitFor(() => expect(rmdir).toHaveBeenCalledOnce())
    cleared()
    await expect(shared).resolves.toEqual({ status: "abandoned" })
    await new Promise((resolve) => setTimeout(resolve, 20))
    // The read did begin: the let go landed inside it.
    expect(reading).toHaveBeenCalledOnce()
    reading.mockRestore()
    expect(writeFile).not.toHaveBeenCalled()
    expect(share).not.toHaveBeenCalled()
    expect(sheets()).toBe(0)
  })

  it("let go while waiting its turn behind another share: abandoned at once, and it writes nothing", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const first = shareFiles("queue", "t", [])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    const { controller, wait } = letGoWait()
    const second = shareFiles("queue", "t", FILES, wait)
    controller.abort()
    await expect(second).resolves.toEqual({ status: "abandoned" })
    close()
    await expect(first).resolves.toMatchObject({ value: "shared" })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(writeFile).not.toHaveBeenCalled()
    expect(share).toHaveBeenCalledOnce()
  })

  it("let go while its sheet is open: says the sheet opened, abandons at once, and the next share waits for that sheet before clearing its files", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const { controller, wait, sheets } = letGoWait()
    const shared = shareFiles("held", "t", FILES, wait)
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    expect(sheets()).toBe(1)
    controller.abort()
    await expect(shared).resolves.toEqual({ status: "abandoned" })
    const clearsBefore = rmdir.mock.calls.length
    const next = shareFiles("held", "t", FILES)
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The abandoned sheet still holds its files: nothing is cleared yet.
    expect(rmdir.mock.calls.length).toBe(clearsBefore)
    close()
    await expect(next).resolves.toMatchObject({ value: "shared" })
    expect(rmdir.mock.calls.length).toBe(clearsBefore + 1)
  })

  it("let go while the sheet's code loads: the sheet never opens", async () => {
    let loaded: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      loaded = resolve
    })
    vi.resetModules()
    vi.doMock("@capacitor/share", async () => {
      await gate
      return { Share: { share } }
    })
    try {
      const fresh = await import("@/lib/share-files")
      const { controller, wait, sheets } = letGoWait()
      const shared = fresh.shareFiles("slow", "t", [], wait)
      await new Promise((resolve) => setTimeout(resolve, 0))
      controller.abort()
      await expect(shared).resolves.toEqual({ status: "abandoned" })
      loaded()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(share).not.toHaveBeenCalled()
      expect(sheets()).toBe(0)
    } finally {
      // The file's own mock again, for every test after this one: an
      // unmock would leave the real plugin behind it.
      loaded()
      vi.resetModules()
      vi.doMock("@capacitor/share", () => ({ Share: { share } }))
    }
  })

  it("shares as before after the test above, through the file's own mock", async () => {
    await expect(shareFiles("after", "t", [])).resolves.toEqual({
      status: "succeeded",
      value: "shared",
    })
    expect(share).toHaveBeenCalledOnce()
  })

  it("already let go: nothing is written and no sheet opens", async () => {
    const { controller, wait, sheets } = letGoWait()
    controller.abort()
    await expect(shareFiles("out", "t", FILES, wait)).resolves.toEqual({
      status: "abandoned",
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(writeFile).not.toHaveBeenCalled()
    expect(share).not.toHaveBeenCalled()
    expect(sheets()).toBe(0)
  })
})

describe("shareUris (files already in the cache)", () => {
  it("waits for a sheet let go of while open: no second sheet joins it (#3972)", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const { controller, wait } = letGoWait()
    const first = shareUris("videos", "t", ["file:///a.mp4"], wait)
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    controller.abort()
    await expect(first).resolves.toEqual({ status: "abandoned" })
    let behind = 0
    const next = shareUris("videos", "t", ["file:///b.mp4"], {
      signal: new AbortController().signal,
      onSheet: () => undefined,
      onBehind: () => {
        behind += 1
      },
    })
    // The same folder's wait is said too.
    expect(behind).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(share).toHaveBeenCalledOnce()
    close()
    await expect(next).resolves.toMatchObject({ value: "shared" })
    expect(share).toHaveBeenCalledTimes(2)
    expect(writeFile).not.toHaveBeenCalled()
  })

  it("let go while waiting its turn: no sheet, and the sidecar hears none", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const opened: Array<string> = []
    installShareSidecar({
      opening: (dir) => {
        opened.push(dir)
      },
    })
    const first = shareUris("turn", "t", ["file:///a.mp4"])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    const { controller, wait, sheets } = letGoWait()
    const second = shareUris("turn", "t", ["file:///b.mp4"], wait)
    controller.abort()
    await expect(second).resolves.toEqual({ status: "abandoned" })
    close()
    await expect(first).resolves.toMatchObject({ value: "shared" })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(share).toHaveBeenCalledOnce()
    expect(sheets()).toBe(0)
    expect(opened).toEqual(["turn"])
  })
})

/**
 * SHR1: no two share sheets overlap in the app, and nothing deletes a file a
 * sheet holds or is about to open.
 *
 * - Claim: every share waits its folder's turn and then the app's one sheet
 *   turn, which a sheet holds, let go of or not, until its native work ends
 *   or passes its deadline; a file a `shareUris` sheet will open is held from
 *   the moment its share is asked for until that sheet ends (`fileFree`).
 * - Family: a share let go of while queued, while writing, while waiting the
 *   app's turn, or with its sheet open, against a new share in the same
 *   folder or another, and against a removal of its file.
 * - Proof: the tests below, one per member of the Family, and the deadline
 *   test under fake timers.
 * - Tolerance: a let-go sheet whose native call never returns holds the
 *   app's turn, and its file, for up to its 10 minute deadline
 *   (`SHARE_DEADLINE_MS`).
 */
describe("one share sheet for the whole app (SHR1)", () => {
  it("a sheet whose native call never returns frees the app's turn at its deadline", async () => {
    vi.useFakeTimers()
    try {
      share.mockImplementationOnce(() => new Promise<void>(() => undefined))
      const stuck = shareUris("never-a", "t", ["file:///never-a.mp4"])
      await vi.advanceTimersByTimeAsync(0)
      expect(share).toHaveBeenCalledOnce()
      const next = shareUris("never-b", "t", ["file:///never-b.mp4"])
      await vi.advanceTimersByTimeAsync(9 * 60_000)
      expect(share).toHaveBeenCalledOnce()
      await vi.advanceTimersByTimeAsync(60_000 + 1)
      await expect(stuck).resolves.toMatchObject({ status: "failed" })
      await vi.advanceTimersByTimeAsync(0)
      expect(share).toHaveBeenCalledTimes(2)
      await expect(next).resolves.toMatchObject({ value: "shared" })
    } finally {
      vi.useRealTimers()
    }
  })

  it("a share in another folder waits for a let-go sheet still open, and is told it waits", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const { controller, wait } = letGoWait()
    const first = shareUris("videos", "t", ["file:///a.mp4"], wait)
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    controller.abort()
    await expect(first).resolves.toEqual({ status: "abandoned" })
    let behind = 0
    const next = shareFiles("thumbnails", "t", [{ name: "a.png", data: "a" }], {
      signal: new AbortController().signal,
      onSheet: () => undefined,
      onBehind: () => {
        behind += 1
      },
    })
    // Told at once, as it is asked for.
    expect(behind).toBe(1)
    // Its own folder is free, so its files are written; its sheet waits.
    await vi.waitFor(() => expect(writeFile).toHaveBeenCalledOnce())
    expect(share).toHaveBeenCalledOnce()
    close()
    await expect(next).resolves.toMatchObject({ value: "shared" })
    expect(share).toHaveBeenCalledTimes(2)
  })

  it("a share with nothing before it is never told it waits", async () => {
    let behind = 0
    await shareUris("alone", "t", ["file:///a.mp4"], {
      signal: new AbortController().signal,
      onSheet: () => undefined,
      onBehind: () => {
        behind += 1
      },
    })
    expect(behind).toBe(0)
  })

  it("fileFree waits for a let-go sheet still holding that file, and no other file", async () => {
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    const { controller, wait } = letGoWait()
    const first = shareUris(
      "held-videos",
      "t",
      ["file:///cache/held-videos/a.mp4"],
      wait
    )
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    controller.abort()
    await expect(first).resolves.toEqual({ status: "abandoned" })
    let free = false
    const freed = fileFree("held-videos/a.mp4").then(() => {
      free = true
    })
    await expect(fileFree("held-videos/b.mp4")).resolves.toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(free).toBe(false)
    close()
    await freed
    expect(free).toBe(true)
  })

  it("fileFree holds a queued share's file until its sheet ends, not only an open one", async () => {
    let closeB: () => void = () => undefined
    let closeA: () => void = () => undefined
    share
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            closeB = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            closeA = resolve
          })
      )
    const b = letGoWait()
    const first = shareUris(
      "queued-videos",
      "t",
      ["file:///c/queued-videos/b.mp4"],
      b.wait
    )
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    b.controller.abort()
    await expect(first).resolves.toEqual({ status: "abandoned" })
    const second = shareUris("queued-videos", "t", [
      "file:///c/queued-videos/a.mp4",
    ])
    let free = false
    const freed = fileFree("queued-videos/a.mp4").then(() => {
      free = true
    })
    closeB()
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect(free).toBe(false)
    closeA()
    await expect(second).resolves.toMatchObject({ value: "shared" })
    await freed
    expect(free).toBe(true)
  })

  it("two shares asked in one tick in one folder: the second is told it waits", async () => {
    let behind = 0
    const first = shareUris("same-tick", "t", ["file:///a.mp4"])
    const second = shareUris("same-tick", "t", ["file:///b.mp4"], {
      signal: new AbortController().signal,
      onSheet: () => undefined,
      onBehind: () => {
        behind += 1
      },
    })
    expect(behind).toBe(1)
    await Promise.all([first, second])
    expect(behind).toBe(1)
  })

  it("a share still writing when another folder's sheet opens is told once it reaches its sheet", async () => {
    let wrote: () => void = () => undefined
    writeFile.mockImplementationOnce(
      ({ path }: { path: string }) =>
        new Promise((resolve) => {
          wrote = (): void => resolve({ uri: `file:///${path}` })
        })
    )
    let close: () => void = () => undefined
    share.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          close = resolve
        })
    )
    let behind = 0
    const writing = shareFiles(
      "late-writer",
      "t",
      [{ name: "a.txt", data: "a" }],
      {
        signal: new AbortController().signal,
        onSheet: () => undefined,
        onBehind: () => {
          behind += 1
        },
      }
    )
    await vi.waitFor(() => expect(writeFile).toHaveBeenCalledOnce())
    expect(behind).toBe(0)
    const open = shareUris("late-other", "t", ["file:///o.mp4"])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    wrote()
    await vi.waitFor(() => expect(behind).toBe(1))
    close()
    await Promise.all([open, writing])
    expect(behind).toBe(1)
  })

  it("fileFree also waits on a share of the file asked for while it waits", async () => {
    let closeFirst: () => void = () => undefined
    let closeSecond: () => void = () => undefined
    share
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            closeFirst = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            closeSecond = resolve
          })
      )
    const first = shareUris("again-videos", "t", [
      "file:///c/again-videos/a.mp4",
    ])
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
    let free = false
    const freed = fileFree("again-videos/a.mp4").then(() => {
      free = true
    })
    const second = shareUris("again-videos", "t", [
      "file:///c/again-videos/a.mp4",
    ])
    closeFirst()
    await expect(first).resolves.toMatchObject({ value: "shared" })
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect(free).toBe(false)
    closeSecond()
    await expect(second).resolves.toMatchObject({ value: "shared" })
    await freed
    expect(free).toBe(true)
  })

  it("a share still writing its files, with no sheet yet, never says a sheet is open before it", async () => {
    let wrote: () => void = () => undefined
    writeFile.mockImplementationOnce(
      ({ path }: { path: string }) =>
        new Promise((resolve) => {
          wrote = (): void => resolve({ uri: `file:///${path}` })
        })
    )
    const first = shareFiles("writing", "t", [{ name: "a.txt", data: "a" }])
    await vi.waitFor(() => expect(writeFile).toHaveBeenCalledOnce())
    let behind = 0
    const second = shareUris("other", "t", ["file:///b.mp4"], {
      signal: new AbortController().signal,
      onSheet: () => undefined,
      onBehind: () => {
        behind += 1
      },
    })
    await expect(second).resolves.toMatchObject({ value: "shared" })
    expect(behind).toBe(0)
    wrote()
    await expect(first).resolves.toMatchObject({ value: "shared" })
  })
})

describe("notShared", () => {
  it("says a build with no share sheet as unavailable, and any other end as failed (F1, #3972)", () => {
    const failed = (
      kind: "unavailable" | "unknown"
    ): { status: "failed"; error: IntentError } => ({
      status: "failed",
      error: {
        kind,
        retryable: kind !== "unavailable",
        summary: "",
        cause: null,
      },
    })
    expect(notShared(failed("unavailable"))).toBe("unavailable")
    expect(notShared(failed("unknown"))).toBe("failed")
    expect(notShared({ status: "abandoned" })).toBe("failed")
  })

  it("is what a share in a build without the share plugin comes to", async () => {
    share.mockRejectedValueOnce(
      Object.assign(new Error("not implemented"), { code: "UNIMPLEMENTED" })
    )
    const shared = await shareFiles("none", "t", [])
    if (shared.status === "succeeded") throw new Error("shared")
    expect(notShared(shared)).toBe("unavailable")
  })
})

describe("runsNatively", () => {
  it("asks the native bridge's Capacitor global, and is false without one", () => {
    expect(runsNatively({})).toBe(false)
    expect(runsNatively({ Capacitor: {} })).toBe(false)
    expect(
      runsNatively({ Capacitor: { isNativePlatform: (): boolean => false } })
    ).toBe(false)
    expect(
      runsNatively({ Capacitor: { isNativePlatform: (): boolean => true } })
    ).toBe(true)
  })
})
