/**
 * @vitest-environment jsdom
 */

import type { IntentError } from "@some-ui/intent-kit"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  installShareSidecar,
  notShared,
  runsNatively,
  shareFiles,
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
