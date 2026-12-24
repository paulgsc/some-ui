/**
 * @vitest-environment node
 *
 * A Rust Rounds note's audio back from home (RR6, the owner's D4;
 * `GET /voice-notes/:id/audio`): one GET by the note's id, the bytes played
 * only when they hash to home's SHA-256, and none for anything else.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { sha256Hex } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

let pairedNow = true
let pairedWith = "home-a"
/** What the link says of its pairing instead, where a test says so. */
let pairedNowOr: () => unknown = () => null
/** What the voice record says home A holds. */
let holding: ReadonlyArray<string> = ["r3"]
/** What it says home A held and has no sound for (HLS1). */
let lost: Readonly<Record<string, null>> = {}
/** Runs as a request waits in the link, before it is sent. */
let parked: () => void = () => undefined
let answer: HomeAnswer | Error | null = { status: 404, body: "" }
const asked: Array<[string, string]> = []

vi.mock("@/lib/home-link", () => ({
  homeLink: (): unknown => ({
    keep: async (
      run: (send: HomeCall) => Promise<unknown>
    ): Promise<
      { kind: "done"; value: unknown } | { kind: "refused"; why: string }
    > => {
      // A link busy with another run turns this one away.
      if (!pairedNow) return { kind: "refused", why: "unpaired" }
      if (answer === null) return { kind: "refused", why: "busy" }
      const reply = answer
      parked()
      const value = await run((method, path) => {
        asked.push([method, path])
        return reply instanceof Error
          ? Promise.reject(reply)
          : Promise.resolve(reply)
      })
      return { kind: "done", value }
    },
  }),
  pairing: (): unknown =>
    pairedNowOr() ??
    (pairedNow ? { kind: "paired", id: pairedWith } : { kind: "unpaired" }),
}))

vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: () => ({ pairing: "home-a", held: holding, lost }),
    heardSound: (id: string, pairing: string, has: boolean): void => {
      if (pairing !== "home-a") return
      if (has) {
        if (id in lost) holding = [...holding, id]
        lost = {}
      } else if (holding.includes(id)) {
        holding = holding.filter((each) => each !== id)
        lost = { ...lost, [id]: null }
      }
    },
  }),
}))

const { askAudio, audioPath, homeHasNoSound, readAudio } =
  await import("@/lib/home-link/voice-audio")
const { homeLacksSound, onHomeSound } =
  await import("@/lib/home-link/home-sound")

const BYTES = new TextEncoder().encode("opus frames")
const SHA256 = await sha256Hex(BYTES.buffer)

const held = (overrides: Record<string, unknown> = {}): HomeAnswer => ({
  status: 200,
  body: JSON.stringify({
    id: "r1",
    contentType: "audio/webm",
    sha256: SHA256,
    audio: btoa(String.fromCharCode(...BYTES)),
    ...overrides,
  }),
})

beforeEach(() => {
  pairedNow = true
  pairedWith = "home-a"
  answer = { status: 404, body: "" }
  asked.length = 0
  holding = ["r3"]
  pairedNowOr = (): unknown => null
  parked = (): void => undefined
})

describe("a note's audio back from home (RR6)", () => {
  it("reads the note's bytes, its container and home's hash, and nothing from any other answer", () => {
    expect(readAudio(held(), "r1")).toEqual({
      contentType: "audio/webm",
      bytes: BYTES,
      sha256: SHA256,
    })
    for (const other of [
      { status: 404, body: "" },
      { status: 304, body: "" },
      { status: 200, body: "not json" },
      held({ id: "r2" }),
      held({ sha256: "abc" }),
      held({ audio: "%%%" }),
    ]) {
      expect(readAudio(other, "r1")).toBeNull()
    }
  })

  it("asks once, by the note's id, and plays only bytes that hash to home's", async () => {
    answer = held()
    const blob = await askAudio("r1")
    expect(asked).toEqual([["GET", "/voice-notes/r1/audio"]])
    expect(blob?.type).toBe("audio/webm")
    if (blob === null) throw new Error("home gave the note back")
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(BYTES)

    answer = held({ sha256: "0".repeat(64) })
    expect(await askAudio("r1")).toBeNull()
  })

  it("gives none when unpaired, busy, refused or unanswered, and never rejects", async () => {
    pairedNow = false
    expect(await askAudio("r1")).toBeNull()
    expect(asked).toEqual([])
    pairedNow = true
    answer = null
    expect(await askAudio("r1")).toBeNull()
    answer = { status: 404, body: "" }
    expect(await askAudio("r1")).toBeNull()
    expect(homeHasNoSound("r1")).toBe(true)
    // Not answered: what home said before is not what it has now.
    answer = new Error("no answer")
    expect(await askAudio("r1")).toBeNull()
    expect(homeHasNoSound("r1")).toBe(false)
    expect(audioPath("a b")).toBe("/voice-notes/a%20b/audio")
  })

  it("OHS1: keeps that home has no sound for a note until it gives it, for that home alone, and tells of each move", async () => {
    let moves = 0
    const stop = onHomeSound(() => {
      moves += 1
    })
    answer = held({ id: "r3" })
    await askAudio("r3")
    expect([homeLacksSound("r3"), moves]).toEqual([false, 0])
    answer = { status: 404, body: "" }
    await askAudio("r3")
    await askAudio("r3")
    expect([homeLacksSound("r3"), moves]).toEqual([true, 1])
    // Unanswered, answered otherwise, or with bytes that aren't the
    // recording's: what home said stands.
    for (const other of [
      new Error("no answer"),
      null,
      { status: 503, body: "" },
      held({ id: "r3", sha256: "0".repeat(64) }),
    ]) {
      answer = other
      await askAudio("r3")
      expect([homeLacksSound("r3"), moves]).toEqual([true, 1])
    }
    // Another home's word is not this one's (HP1).
    pairedWith = "home-b"
    expect(homeLacksSound("r3")).toBe(false)
    pairedWith = "home-a"
    answer = held({ id: "r3" })
    await askAudio("r3")
    expect([homeLacksSound("r3"), moves]).toEqual([false, 2])
    stop()
  })

  it("OHS1: takes the word of the home paired with as it is sent, and only of a note that home holds", async () => {
    // Asked while the pairing is still read: the link waits, then sends it.
    let reading = true
    pairedNowOr = (): unknown => (reading ? { kind: "reading" } : null)
    parked = (): void => {
      reading = false
    }
    await askAudio("r3")
    expect(homeLacksSound("r3")).toBe(true)
    // One whose copy still waits here: home has it once it is sent.
    await askAudio("waits")
    holding = ["waits"]
    expect(homeLacksSound("waits")).toBe(false)
    // Paired with a home not known to hold it: nothing is said of it.
    pairedWith = "home-b"
    await askAudio("r3")
    expect(homeLacksSound("r3")).toBe(false)
  })
})
