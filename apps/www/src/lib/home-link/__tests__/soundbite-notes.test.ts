/**
 * What a phone noted beside each soundbite, read back for Takes (HOME-STATE
 * HS5, #4050): asked once as the list opens, each note this build reads by
 * its soundbite's id, and what was read stays when home gives nothing.
 */
import { describe, expect, it, vi } from "vitest"

import { soundbiteNotes } from "@/lib/home-link/soundbite-notes"
import type { Asked } from "@/lib/home-link/while-busy"

const NOTE = {
  id: "b1",
  recordedAt: "2026-12-20T09:00:00.000Z",
  durationMs: 4000,
  mimeType: "audio/webm",
  bytes: 10,
  context: {
    source: "reminder",
    lastSessionAt: null,
    openSessions: 1,
    timeZone: "UTC",
  },
}

const answered = (body: unknown, status = 200): Asked => ({
  kind: "answered",
  answer: { status, body: JSON.stringify(body) },
})

describe("soundbiteNotes", () => {
  it("asks once as the list opens, and leaves out a note it can't read", async () => {
    const ask = vi.fn(() =>
      Promise.resolve(
        answered({
          notes: [
            { id: "b1", note: NOTE },
            { id: "b2", note: { id: "b2" } },
          ],
        })
      )
    )
    const notes = soundbiteNotes(ask)
    expect(notes.getSnapshot().size).toBe(0)
    const heard = vi.fn()
    const stop = notes.subscribe(heard)
    notes.subscribe(() => undefined)
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1))
    expect(ask).toHaveBeenCalledTimes(1)
    expect([...notes.getSnapshot().keys()]).toEqual(["b1"])
    expect(notes.getSnapshot().get("b1")?.context.source).toBe("reminder")
    stop()
  })

  it.each([
    ["away", { kind: "unreachable" } as const],
    ["a home from before it", answered({}, 404)],
    ["a refusal", answered({}, 403)],
    ["what isn't notes", answered({ notes: 1 })],
  ])("keeps what it read when home then gives %s", async (_, next) => {
    let answer: Asked = answered({ notes: [{ id: "b1", note: NOTE }] })
    const ask = vi.fn(() => Promise.resolve(answer))
    const notes = soundbiteNotes(ask)
    const stop = notes.subscribe(() => undefined)
    await vi.waitFor(() => expect(notes.getSnapshot().size).toBe(1))
    stop()
    answer = next
    notes.subscribe(() => undefined)
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2))
    await Promise.resolve()
    expect(notes.getSnapshot().size).toBe(1)
  })
})
