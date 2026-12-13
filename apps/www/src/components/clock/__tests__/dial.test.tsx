/**
 * @vitest-environment jsdom
 *
 * The dial (#3845): from place to task to a window kept, and Keep this?.
 * CLT6: when the phone refuses to keep a window, the window stays as it was
 * and a Notice says why. CLP1: a task's glyph tapped on a ring keeps it from
 * now (C2208); a glyph that holds tasks only turns.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import type * as Records from "@/lib/clock/records"
import type { Sensing } from "@/lib/clock/sensed"
import type * as SensedCar from "@/lib/clock/sensed-car"
import type { EdgeSensing } from "@/lib/clock/sensed-edges"
import type * as SensedHome from "@/lib/clock/sensed-home"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { Dial } from "@/components/clock/dial"
import { KeepSheet } from "@/components/clock/keep-sheet"

const W = CLOCK_WORDS.dial

const kept: { next: string; records: Array<ClockRecord> } = vi.hoisted(() => ({
  next: "kept",
  records: [],
}))

vi.mock("@/lib/clock/records", async (importOriginal) => ({
  ...(await importOriginal<typeof Records>()),
  clockRecords: (): ReadonlyArray<ClockRecord> => kept.records,
  keepClockRecord: (r: ClockRecord): string => {
    if (kept.next === "kept") kept.records.push(r)
    return kept.next
  },
}))

const sensing: Sensing = vi.hoisted(() => ({
  stretch: null,
  keptUntil: null,
  heard: null,
}))

vi.mock("@/lib/clock/sensed-home", async (importOriginal) => ({
  ...(await importOriginal<typeof SensedHome>()),
  sensedHome: (): Sensing => sensing,
}))

const car: { sensing: EdgeSensing } = vi.hoisted(() => ({
  sensing: { open: null, keptUntil: null, connected: null, through: null },
}))

vi.mock("@/lib/clock/sensed-car", async (importOriginal) => ({
  ...(await importOriginal<typeof SensedCar>()),
  sensedCar: (): EdgeSensing => car.sensing,
}))

beforeEach(() => {
  kept.next = "kept"
  kept.records = []
  Object.assign(sensing, { stretch: null, keptUntil: null, heard: null })
  car.sensing = { open: null, keptUntil: null, connected: null, through: null }
})
afterEach(cleanup)

const NOW = 3 * DAY + 21 * 60 + 7

function open(
  records: ReadonlyArray<ClockRecord> = []
): ReturnType<typeof vi.fn> {
  const onKept = vi.fn()
  render(
    <Dial
      night="mochi-night"
      now={NOW}
      known={fold(records)}
      policy={CLOCK_POLICY}
      onKept={onKept}
    />
  )
  return onKept
}

const tap = (name: string): void => {
  fireEvent.click(screen.getByRole("button", { name }))
}

describe("the dial", () => {
  it("drills from the places to a task, and keeps it open from an hour back", () => {
    const onKept = open()
    expect(screen.getByText(W.places)).toBeTruthy()
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/study") }))
    tap(W.hubIn("home/study"))
    tap(W.hubIn("home/study/topik"))
    expect(
      screen.getByText(`${W.startAt("8:00 PM")} · ${W.stillGoing}`)
    ).toBeTruthy()
    tap(`${W.slide} ›`)
    tap(W.agree)
    expect(kept.records).toHaveLength(1)
    expect(kept.records[0]).toMatchObject({
      kind: "mode",
      body: { path: "home/study/topik", from: NOW - 67, via: "dial" },
    })
    expect(kept.records[0]?.body).not.toHaveProperty("until")
    expect(onKept).toHaveBeenCalledWith(W.kept("TOPIK", "8:00 PM", null))
  })

  it("CLP1: a task's glyph on a ring keeps it from now, at one tap (C2208)", () => {
    const onKept = open()
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/leisure") }))
    expect(kept.records).toHaveLength(1)
    expect(kept.records[0]).toMatchObject({
      kind: "mode",
      body: { path: "home/leisure", from: NOW, via: "dial" },
    })
    expect(kept.records[0]?.body).not.toHaveProperty("until")
    expect(onKept).toHaveBeenCalledWith(W.kept("Leisure", "9:07 PM", null))
  })

  it("CLP1: a glyph that holds tasks only turns the ring, and keeps nothing", () => {
    open()
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/study") }))
    expect(kept.records).toHaveLength(0)
    expect(
      screen.getByRole("button", { name: W.hubIn("home/study") })
    ).toBeTruthy()
  })

  it("CLP1: a refused tap keeps nothing, and says why", () => {
    kept.next = "too-long"
    const onKept = open()
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/leisure") }))
    expect(kept.records).toHaveLength(0)
    expect(onKept).toHaveBeenCalledWith(CLOCK_WORDS.notKept("too-long"))
  })

  it("CLP1: a tap on the task already under way keeps nothing, so it never starts again", () => {
    const running = modeRecord("home/leisure", { from: NOW - 67 }, [], {
      id: "running",
      at: "2026-12-11T20:00:00.000Z",
      now: NOW - 67,
    })
    const onKept = open([running])
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/leisure") }))
    expect(kept.records).toHaveLength(0)
    expect(onKept).not.toHaveBeenCalled()
    expect(
      screen.getByRole("button", { name: W.hubIn("home/leisure") })
    ).toBeTruthy()
  })

  it("CLP1: away from home while home is sensed, a tap only marks the task", () => {
    Object.assign(sensing, { heard: NOW })
    const onKept = open()
    fireEvent.click(screen.getByRole("img", { name: W.mode("car") }))
    expect(kept.records).toHaveLength(0)
    expect(onKept).not.toHaveBeenCalled()
    expect(screen.getByText(W.sensedHere("home"))).toBeTruthy()
  })

  it("in the car while its Bluetooth is connected, a home task only marks, and the car wins over home (C2241)", () => {
    Object.assign(sensing, { heard: NOW })
    car.sensing = {
      open: { from: NOW - 30, until: NOW - 5 },
      keptUntil: null,
      connected: true,
      through: null,
    }
    const onKept = open()
    tap(W.hubIn("home"))
    fireEvent.click(screen.getByRole("img", { name: W.mode("home/leisure") }))
    expect(kept.records).toHaveLength(0)
    expect(onKept).not.toHaveBeenCalled()
    expect(screen.getByText(W.sensedHere("car"))).toBeTruthy()
  })

  it("takes a task straight from the ribbon, practice first", () => {
    open()
    fireEvent.click(
      screen.getAllByRole("img", { name: W.mode("home/study/topik") })[0]
    )
    expect(screen.getByRole("button", { name: W.hubUp })).toBeTruthy()
  })

  it("hides the slide while a pinned start waits for its end", () => {
    open()
    fireEvent.click(
      screen.getAllByRole("img", { name: W.mode("home/study/rust-rounds") })[0]
    )
    tap(W.bubble)
    tap(W.pinStart)
    expect(screen.queryByText(`${W.slide} ›`)).toBeNull()
  })

  it("warns of a window away from home over a stretch home was sensed in, and keeps it only when asked (C2133)", () => {
    render(
      <KeepSheet
        night="mochi-night"
        sensed={[{ place: "home", from: NOW - 120, until: NOW - 30 }]}
        initial={{ task: "car", from: NOW - 90, until: NOW - 60 }}
        kept={[]}
        now={NOW}
        onCancel={vi.fn()}
        onKeep={vi.fn()}
      />
    )
    expect(
      screen.getByText(W.sensedThen("home", "7:07 PM", "8:37 PM"))
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: W.agree }).hasAttribute("disabled")
    ).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: W.anyway }))
    expect(
      screen.getByRole("button", { name: W.agree }).hasAttribute("disabled")
    ).toBe(false)
  })

  it("CLT6: a refusal keeps the window as it was, and says why", () => {
    kept.next = "too-long"
    const onKept = open()
    fireEvent.click(
      screen.getAllByRole("img", { name: W.mode("home/study/interview") })[0]
    )
    tap(`${W.slide} ›`)
    tap(W.agree)
    expect(onKept).not.toHaveBeenCalled()
    expect(screen.getByText(CLOCK_WORDS.notKept("too-long"))).toBeTruthy()
    expect(screen.getByRole("button", { name: W.agree })).toBeTruthy()
  })
})
