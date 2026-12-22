/**
 * @vitest-environment node
 *
 * A session's reflections read where it is listed: which, in what order, and
 * each line in the person's terms.
 */
import { describe, expect, it } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import type { Reflection } from "@/lib/session-reflection/policy"
import {
  READ_HERE,
  readHere,
  reflectionLine,
} from "@/lib/session-reflection/read-here"

const reflection = (
  id: string,
  sessionId: string,
  createdAt: string,
  body: Reflection["body"] = { kind: "text", text: id }
): Reflection => ({ id, sessionId, createdAt, atMs: null, body })

const VOICE = {
  kind: "voice",
  durationMs: 42_000,
  mimeType: "audio/webm",
  bytes: 10,
} as const

describe("reflections read here", () => {
  it("are a session's own in its view, oldest first", () => {
    const kept = [
      reflection("later", "done", "2026-12-02T00:00:00.000Z"),
      reflection("earlier", "done", "2026-12-01T00:00:00.000Z"),
      reflection("elsewhere", "going", "2026-12-01T00:00:00.000Z"),
      reflection("redone", "done", "2026-12-01T00:00:00.000Z", {
        ...VOICE,
        standing: "earlier",
      }),
    ]
    expect(readHere("done", kept).map((r) => r.id)).toEqual([
      "earlier",
      "later",
    ])
    expect(readHere("draft", kept)).toEqual([])
  })

  it("each say what was said", () => {
    const said = (body: Reflection["body"]): string =>
      reflectionLine(reflection("r", "s", "2026-12-01T00:00:00.000Z", body))
    expect(
      said({
        kind: "answers",
        answers: { worthwhile: "yes", difficulty: "too-hard" },
      })
    ).toBe("Worth it: yes · Pace: too hard")
    expect(said({ kind: "text", text: "Particles again." })).toBe(
      '"Particles again."'
    )
    expect(said(VOICE)).toMatch(/^A voice note, /)
    expect(said({ ...VOICE, deletedAt: "2026-12-02T00:00:00.000Z" })).toBe(
      READ_HERE.deleted
    )
  })

  it("name no machinery", () => {
    for (const words of [
      ...strings(READ_HERE),
      READ_HERE.read("Evening reading"),
      READ_HERE.close("Evening reading"),
      READ_HERE.voice("0:42"),
    ])
      expect(words).not.toMatch(MACHINERY)
  })
})
