/**
 * @vitest-environment node
 *
 * SHL1: Studio's share says what it goes without as its sheet opens, so it is
 * said however the sheet ends, and not at all when no sheet opens.
 */
import { expect, it, vi } from "vitest"

import { shareStudio } from "@/lib/journal-share"

const share = vi.hoisted(() => vi.fn())
const writeFile = vi.hoisted(() => vi.fn())
vi.mock("@capacitor/share", () => ({ Share: { share } }))
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: { rmdir: (): Promise<void> => Promise.resolve(), writeFile },
}))

const missing = { unreached: 1, none: 0, unread: 0 }

function studio(said: (missing: unknown) => void): Promise<unknown> {
  return shareStudio(
    () =>
      Promise.resolve({
        files: [{ name: "context.json", data: "{}" }],
        sent: [],
        missing,
      }),
    "Studio takes",
    undefined,
    undefined,
    said
  )
}

it("says nothing when its files can't be written: no copy went", async () => {
  writeFile.mockRejectedValueOnce(new Error("no room"))
  const said = vi.fn()
  await expect(studio(said)).rejects.toThrow()
  expect(said).not.toHaveBeenCalled()
  expect(share).not.toHaveBeenCalled()
})

// Last: its sheet stays open, and holds the turn of any after it.
it("says what is missing as the sheet opens, though it is never heard back from", async () => {
  writeFile.mockResolvedValue({ uri: "file:///cache/context.json" })
  share.mockReturnValue(new Promise(() => undefined))
  const said = vi.fn()
  void studio(said)
  await vi.waitFor(() => {
    expect(share).toHaveBeenCalled()
  })
  expect(said).toHaveBeenCalledExactlyOnceWith(missing)
})
