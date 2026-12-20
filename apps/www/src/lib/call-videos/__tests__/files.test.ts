/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest"

import { cachePath, DIR, videoFiles } from "@/lib/call-videos/files"

const free = vi.hoisted(
  (): { folders: Array<string>; release: () => void } => ({
    folders: [],
    release: (): void => undefined,
  })
)
const deleteFile = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock("@/lib/share-files", () => ({
  fileFree: (path: string): Promise<void> => {
    free.folders.push(path)
    return new Promise((resolve) => {
      free.release = resolve
    })
  },
}))
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: {
    stat: (): Promise<{ size: number }> => Promise.resolve({ size: 1 }),
    deleteFile,
  },
}))

describe("cachePath", () => {
  it("keeps the call's name, and names Playoff Delta's, the cards essays' and the previews' for their owner", () => {
    expect(cachePath("call", "2026-10-30")).toBe(`${DIR}/2026-10-30.mp4`)
    expect(cachePath("playoff-delta", "2026-SF-08")).toBe(
      `${DIR}/playoff-delta-2026-SF-08.mp4`
    )
    // An essay's episode and its page under Renders each keep their own.
    expect(cachePath("cards-essay", "zfs-2026-11-02")).toBe(
      `${DIR}/episode_cards-essay-zfs-2026-11-02.mp4`
    )
    expect(cachePath("essay-page", "zfs-2026-11-02")).toBe(
      `${DIR}/cards-essay-zfs-2026-11-02.mp4`
    )
    expect(cachePath("preview", "conference-call-20261108T074500Z")).toBe(
      `${DIR}/preview-conference-call-20261108T074500Z.mp4`
    )
  })
})

describe("videoFiles' remove", () => {
  it("waits until no open sheet holds the file before it deletes (C2459, SHR1)", async () => {
    const removing = videoFiles("call").remove("2026-10-30")
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(free.folders).toEqual([cachePath("call", "2026-10-30")])
    expect(deleteFile).not.toHaveBeenCalled()
    free.release()
    await expect(removing).resolves.toBe(true)
    expect(deleteFile).toHaveBeenCalledOnce()
  })
})
