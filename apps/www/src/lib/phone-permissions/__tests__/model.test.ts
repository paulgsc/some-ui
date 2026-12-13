import { describe, expect, it } from "vitest"

import type { PermissionsState } from "@/lib/phone-permissions/model"
import { INITIAL, step, SWITCHABLE } from "@/lib/phone-permissions/model"

const read = (state: PermissionsState = INITIAL): PermissionsState =>
  step(state, { type: "read" }).state

describe("Settings › Permissions' model", () => {
  it("lists exactly the rows the person can turn on", () => {
    expect(SWITCHABLE).toEqual(["microphone", "notifications"])
  })

  it("reads, and drops an answer to an older read", () => {
    const first = read()
    const second = read(first)
    expect(step(first, { type: "read" }).effects).toEqual([
      { kind: "read", generation: 2 },
    ])
    const late = step(second, {
      type: "read-done",
      generation: first.generation,
      phone: "Galaxy S21",
      readings: { microphone: "on" },
    })
    expect(late.state).toBe(second)
    const fresh = step(second, {
      type: "read-done",
      generation: second.generation,
      phone: "Galaxy S26",
      readings: { microphone: "off", notifications: "on" },
    }).state
    expect(fresh.phase).toBe("ready")
    expect(fresh.phone).toBe("Galaxy S26")
    expect(fresh.readings).toEqual({ microphone: "off", notifications: "on" })
  })

  it("says it couldn't tell when a read fails", () => {
    const reading = read()
    const failed = step(reading, {
      type: "read-failed",
      generation: reading.generation,
    }).state
    expect(failed.readings).toEqual({
      microphone: "unknown",
      notifications: "unknown",
    })
  })

  it("asks Android for a prompt row, one at a time", () => {
    const asked = step(read(), { type: "turn-on", id: "microphone" })
    expect(asked.effects).toEqual([
      { kind: "ask", id: "microphone", ask: "microphone" },
    ])
    expect(asked.state.busy).toBe("microphone")
    expect(
      step(asked.state, { type: "turn-on", id: "notifications" }).effects
    ).toEqual([])
  })

  it("re-reads after a yes, and notes a no", () => {
    const busy = step(read(), { type: "turn-on", id: "microphone" }).state
    const yes = step(busy, {
      type: "asked",
      id: "microphone",
      answer: "granted",
    })
    expect(yes.state.busy).toBeNull()
    expect(yes.effects).toEqual([
      { kind: "read", generation: busy.generation + 1 },
    ])
    const no = step(busy, { type: "asked", id: "microphone", answer: "denied" })
    expect(no.state.note).toEqual({ kind: "declined", id: "microphone" })
  })

  it("opens the row's own screen when Android shows no question", () => {
    const busy = step(read(), { type: "turn-on", id: "notifications" }).state
    const blocked = step(busy, {
      type: "asked",
      id: "notifications",
      answer: "blocked",
    })
    expect(blocked.effects).toEqual([
      { kind: "open", id: "notifications", screen: "app-notifications" },
    ])
    const opened = step(blocked.state, { type: "opened", id: "notifications" })
    expect(opened.state.busy).toBeNull()
    expect(opened.state.note).toEqual({
      kind: "opened-screen",
      id: "notifications",
    })
  })

  it("notes a failure and lets the row be tried again", () => {
    const busy = step(read(), { type: "turn-on", id: "microphone" }).state
    const failed = step(busy, { type: "turn-on-failed", id: "microphone" })
    expect(failed.state.busy).toBeNull()
    // The person may have answered after the wait gave up: read again.
    expect(failed.effects).toEqual([
      { kind: "read", generation: busy.generation + 1 },
    ])
    expect(failed.state.note).toEqual({ kind: "failed", id: "microphone" })
    expect(step(failed.state, { type: "dismiss" }).state.note).toBeNull()
  })

  it("stops asking anything once the build can't", () => {
    const gone = step(read(), { type: "unavailable" }).state
    expect(step(gone, { type: "read" }).effects).toEqual([])
    expect(step(gone, { type: "turn-on", id: "microphone" }).effects).toEqual(
      []
    )
  })
})
