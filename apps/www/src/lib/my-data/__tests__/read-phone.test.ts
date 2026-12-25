/**
 * @vitest-environment jsdom
 *
 * My data's read of this phone's recordings (#4348): what couldn't be read is
 * said to be so, never taken for not being here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { OnPhone } from "@/lib/home-link/voice-candidates"

const phone = vi.hoisted((): { read: () => Promise<unknown> } => ({
  read: () => Promise.reject(new Error("idb")),
}))
vi.mock("@/lib/home-link/voice-candidates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordingsOnPhone: (): Promise<unknown> => phone.read(),
}))

const { readPhone } = await import("@/lib/my-data")
const { phoneRoom } = await import("@/lib/phone-room")

const take = (
  id: string,
  audio: OnPhone["audio"],
  over: Partial<OnPhone> = {}
): OnPhone => ({
  id,
  of: "lens",
  ref: "r",
  at: "2026-12-24T09:00:00.000Z",
  audio,
  ...over,
})

beforeEach(() => {
  localStorage.clear()
})

describe("this phone's recordings, read for My data", () => {
  it("says none could be read, rather than that none is here", async () => {
    phone.read = (): Promise<unknown> => Promise.reject(new Error("idb"))
    await expect(readPhone()).resolves.toEqual({ notes: [], unread: ["all"] })
    // What fills this phone has nothing to add up either.
    await expect(phoneRoom().check()).rejects.toThrow()
  })

  it("keeps one whose audio it couldn't read, says so of it, and leaves out one that isn't here", async () => {
    phone.read = (): Promise<unknown> =>
      Promise.resolve({
        notes: [
          take("ok", () => Promise.resolve(new Blob(["abc"]))),
          take("unreadable", () => Promise.reject(new Error("idb"))),
          take("left", () => Promise.resolve(null)),
        ],
        unread: [],
      })
    const { notes } = await readPhone()
    expect(
      notes.map(({ id, bytes, unreadable }) => [id, bytes, unreadable])
    ).toEqual([
      ["ok", 3, undefined],
      ["unreadable", 0, true],
    ])
  })

  it("never says one with nothing for home to hold it for goes home once paired", async () => {
    const audio = (): Promise<Blob | null> => Promise.resolve(new Blob(["a"]))
    phone.read = (): Promise<unknown> =>
      Promise.resolve({
        notes: [take("goes", audio), take("stays", audio, { staysHere: true })],
        unread: [],
      })
    const { notes } = await readPhone()
    expect(notes.map(({ word }) => word)).toEqual([
      { says: "not-yet", until: "paired" },
      { says: "not-yet", until: null },
    ])
  })
})
