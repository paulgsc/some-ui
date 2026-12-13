/**
 * @vitest-environment jsdom
 *
 * Today opens on the Now face alone: the place in the header turns the face
 * into the dial at its places, in place (C2209), and the header's icons go to the Timesheet and to what
 * Clock learned. Opening it keeps today's plan, as the Timesheet does.
 */
import type { ComponentProps, JSX } from "react"
import { useState } from "react"
import { ThemeProvider } from "@/providers/theme"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { facts } from "@/lib/clock/__tests__/world"
import { slotsOf } from "@/lib/clock/cost"
import type { Stamp } from "@/lib/clock/day"
import { modeRecord, planRecord } from "@/lib/clock/day"
import { deckNext, deckShown } from "@/lib/clock/deck-shown"
import { fold } from "@/lib/clock/fold"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords } from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { ClockNow, NowView } from "@/components/clock/now"
import { spreadMarks } from "@/components/clock/now-face"

const W = CLOCK_WORDS

/** Today with the dial held here, as the route holds it in its history (C2209). */
const Here = (
  props: Omit<ComponentProps<typeof NowView>, "dialing" | "onDialing">
): JSX.Element => {
  const [dialing, setDialing] = useState(false)
  return <NowView {...props} dialing={dialing} onDialing={setDialing} />
}

/** ClockNow, its dial held here as the route holds it. */
const ClockHere = (
  props: Omit<ComponentProps<typeof ClockNow>, "dialing" | "onDialing">
): JSX.Element => {
  const [dialing, setDialing] = useState(false)
  return <ClockNow {...props} dialing={dialing} onDialing={setDialing} />
}

/** Whether a screen reader reaches `el`: not inside an image's label, not hidden. */
const readable = (el: HTMLElement): boolean =>
  el.closest('[role="img"], [aria-hidden="true"]') === null

beforeEach(() => {
  localStorage.clear()
  // The deck has just been put away: the face is what these tests read.
  deckShown(minuteOf(new Date()), CLOCK_POLICY, 0)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const mount = async (): Promise<{
  timesheet: ReturnType<typeof vi.fn>
  learned: ReturnType<typeof vi.fn>
}> => {
  const timesheet = vi.fn()
  const learned = vi.fn()
  render(
    <ThemeProvider>
      <ClockHere onTimesheet={timesheet} onLearned={learned} />
    </ThemeProvider>
  )
  await act(() => Promise.resolve())
  return { timesheet, learned }
}

describe("CLL4: Today is the Now face, and the place opens the dial", () => {
  it("draws the face, with no timeline", async () => {
    // At an hour the plan leaves free, so the hub says nothing is said
    // rather than Clock's guess (C2206), whenever the test runs.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 11, 9, 23, 30))
    await mount()
    expect(screen.getByRole("region", { name: W.now.face })).toBeTruthy()
    expect(screen.queryByLabelText(W.timeline.label)).toBeNull()
    // The hub is read as words, not hidden inside an image or from a reader.
    const hub = within(screen.getByRole("region", { name: W.now.face }))
    expect(readable(hub.getByText(W.now.nothing))).toBe(true)
  })

  it("turns the face itself into the dial at the places, with no sheet, and back (C2209)", async () => {
    await mount()
    fireEvent.click(screen.getByRole("button", { name: W.now.change }))
    expect(screen.getByRole("region", { name: W.dial.title })).toBeTruthy()
    expect(screen.getByText(W.dial.places)).toBeTruthy()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByRole("region", { name: W.now.face })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: `‹ ${W.now.back}` }))
    expect(screen.getByRole("region", { name: W.now.face })).toBeTruthy()
    expect(screen.queryByRole("region", { name: W.dial.title })).toBeNull()
  })

  it("goes to the Timesheet and to what Clock learned", async () => {
    const { timesheet, learned } = await mount()
    fireEvent.click(screen.getByRole("button", { name: W.now.timesheet }))
    fireEvent.click(screen.getByRole("button", { name: W.now.learned }))
    expect(timesheet).toHaveBeenCalledOnce()
    expect(learned).toHaveBeenCalledOnce()
  })

  it("keeps today's plan the first time it opens", async () => {
    await mount()
    expect(clockRecords().some((r) => r.kind === "plan")).toBe(true)
  })
})

describe("CLL5: a screen reader hears what is under way, its name once", () => {
  it("reads the task, the time so far and the usual as words", () => {
    const now = 1045 * DAY + 21 * 60 + 7
    const known = fold([
      modeRecord("home/clean", { from: now - 27 }, [], {
        id: "c",
        at: "2026-12-11T20:40:00.000Z",
        now: now - 27,
      }),
    ])
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={known}
          policy={CLOCK_POLICY}
          placeNow="home"
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    const hub = within(screen.getByRole("region", { name: W.now.face }))
    const name = W.dial.mode("home/clean")
    expect(readable(hub.getByText(name))).toBe(true)
    expect(readable(hub.getByText(W.length(27)))).toBe(true)
    expect(readable(hub.getByText(W.now.noUsual))).toBe(true)
    // The glyph beside the name is not read as a second "Cleaning".
    expect(hub.queryAllByRole("img", { name })).toHaveLength(0)
  })
})

describe("CLD5: the gap deck comes up over the face when its moment has come", () => {
  it("asks about what is not said, and waits again once put away", () => {
    const now = 1045 * DAY + 21 * 60 + 7
    const shown = vi.fn()
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={fold([])}
          policy={CLOCK_POLICY}
          placeNow="home"
          deckIsDue
          onDeckShown={shown}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(screen.getByText(W.deck.title)).toBeTruthy()
    expect(screen.getByRole("button", { name: W.deck.forgot })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: W.deck.later }))
    expect(shown).toHaveBeenCalledOnce()
  })

  it("ends a sitting after the policy's many answers, though more gaps wait", () => {
    const shown = vi.fn()
    render(
      <ThemeProvider>
        <Here
          now={1045 * DAY + 21 * 60 + 7}
          known={fold([])}
          policy={{
            ...CLOCK_POLICY,
            deck: { ...CLOCK_POLICY.deck, most: 2 },
          }}
          placeNow="home"
          deckIsDue
          onDeckShown={shown}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole("button", { name: W.deck.forgot }))
    expect(shown).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: W.deck.forgot }))
    expect(shown).toHaveBeenCalledOnce()
  })

  it("spends a moment that comes with nothing to ask, so the deck waits for the next", () => {
    const shown = vi.fn()
    render(
      <ThemeProvider>
        <Here
          now={1045 * DAY + 21 * 60 + 7}
          known={fold([])}
          policy={{
            ...CLOCK_POLICY,
            deck: { ...CLOCK_POLICY.deck, most: 0 },
          }}
          placeNow="home"
          deckIsDue
          onDeckShown={shown}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(screen.queryByText(W.deck.title)).toBeNull()
    expect(shown).toHaveBeenCalledOnce()
  })
})

describe("CLL7: a routine's step is ticked on the dial's time face, from its mark", () => {
  it("opens the dial on that step, ready to say when", () => {
    const now = 1045 * DAY + 21 * 60 + 7
    const records = [
      {
        task: "home/sleep/prepare/teeth" as const,
        from: now - 17,
        until: now - 11,
      },
      { task: "home/sleep/prepare/bathe" as const, from: now - 11 },
    ].reduce<Array<ClockRecord>>(
      (out, w, i) => [
        ...out,
        modeRecord(w.task, w, out, {
          id: `b${String(i)}`,
          at: "2026-12-11T20:56:00.000Z",
          now: w.from,
        }),
      ],
      []
    )
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={fold(records)}
          policy={CLOCK_POLICY}
          placeNow="home"
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    const clothes = W.dial.mode("home/sleep/prepare/clothes")
    fireEvent.click(screen.getByRole("button", { name: W.now.tick(clothes) }))
    expect(screen.getByRole("region", { name: W.dial.title })).toBeTruthy()
    expect(screen.getByRole("button", { name: W.dial.hubUp })).toBeTruthy()
    expect(screen.getAllByText(clothes).length).toBeGreaterThan(0)
  })
})

describe("CLL8: a routine's marks never sit closer than a mark's width", () => {
  it("moves a mark too close to the one before it on, and leaves the rest where they are", () => {
    expect(spreadMarks([0, 0.1, 1, 1.05, 3], 0.4)).toEqual([0, 0.4, 1, 1.4, 3])
    expect(spreadMarks([2, 0, 0], 0.5)).toEqual([2, 0, 0.5])
  })

  it("never passes the top onto the first marks: what overflows is pulled back", () => {
    const top = 2 * Math.PI
    const out = spreadMarks([0, 5.6, 5.62, 5.64, 5.66], 0.42)
    for (const a of out) expect(a).toBeLessThanOrEqual(top - 0.42 + 1e-9)
    const sorted = [...out].sort((a, b) => a - b)
    for (let i = 1; i < sorted.length; i++)
      expect((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)).toBeGreaterThanOrEqual(
        0.42 - 1e-9
      )
  })

  it("ticks only a step still to do: the one under way and those done are not buttons", () => {
    const now = 1045 * DAY + 21 * 60 + 7
    const records = [
      {
        task: "home/sleep/prepare/teeth" as const,
        from: now - 17,
        until: now - 11,
      },
      { task: "home/sleep/prepare/bathe" as const, from: now - 11 },
    ].reduce<Array<ClockRecord>>(
      (out, w, i) => [
        ...out,
        modeRecord(w.task, w, out, {
          id: `m${String(i)}`,
          at: "2026-12-11T20:56:00.000Z",
          now: w.from,
        }),
      ],
      []
    )
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={fold(records)}
          policy={CLOCK_POLICY}
          placeNow="home"
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    const name = (t: Parameters<typeof W.dial.mode>[0]): string =>
      W.dial.mode(t)
    expect(
      screen.queryByRole("button", {
        name: W.now.tick(name("home/sleep/prepare/bathe")),
      })
    ).toBeNull()
    expect(
      screen.queryByRole("button", {
        name: W.now.tick(name("home/sleep/prepare/teeth")),
      })
    ).toBeNull()
    expect(
      screen.getByRole("img", {
        name: W.now.ticked(name("home/sleep/prepare/teeth")),
      })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", {
        name: W.now.tick(name("home/sleep/prepare/bed")),
      })
    ).toBeTruthy()
  })
})

describe("CLL10: leaving a routine through the dial finishes it, what is left undone skipped (C2188)", () => {
  it("keeps the task left for, and marks each step still to do as skipped", () => {
    const now = 1045 * DAY + 21 * 60 + 7
    const records = [
      {
        task: "home/sleep/prepare/teeth" as const,
        from: now - 17,
        until: now - 11,
      },
      { task: "home/sleep/prepare/bathe" as const, from: now - 11 },
    ].reduce<Array<ClockRecord>>(
      (out, w, i) => [
        ...out,
        modeRecord(w.task, w, out, {
          id: `l${String(i)}`,
          at: "2026-12-11T20:56:00.000Z",
          now: w.from,
        }),
      ],
      []
    )
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={fold(records)}
          policy={CLOCK_POLICY}
          placeNow={null}
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole("button", { name: W.now.change }))
    // A tap on the car's glyph keeps it, from now (C2208).
    fireEvent.click(screen.getByRole("img", { name: W.dial.mode("car") }))
    const drive = clockRecords().at(-3)
    expect(drive).toMatchObject({
      kind: "mode",
      body: { path: "car", from: now },
    })
    expect(drive?.body).not.toHaveProperty("until")
    const steps = clockRecords().filter((r) => r.kind === "step")
    expect(steps.map((r) => r.body)).toEqual([
      expect.objectContaining({
        path: "home/sleep/prepare/clothes",
        mark: "skipped",
        routine: now - 17,
      }),
      expect.objectContaining({
        path: "home/sleep/prepare/bed",
        mark: "skipped",
        routine: now - 17,
      }),
    ])
  })
})

describe("CLL16: an overrun says what it costs on the face, and offers nothing (C2202)", () => {
  it("says which practice it pushes back, with no proposal to answer", () => {
    const day = 1045
    const stamp = (id: string, now: number): Stamp => ({
      id,
      at: "2026-12-11T20:56:00.000Z",
      now,
    })
    const kept = freeze(day, fold([]).facts, CLOCK_POLICY, day * DAY + 6 * 60)
    const slot = slotsOf(kept.cells, day).at(0)
    if (slot === undefined) throw new Error("the plan has practice")
    const now = slot.from - 20
    const records = [1, 2, 3].reduce<Array<ClockRecord>>(
      (out, back) => [
        ...out,
        modeRecord(
          "home/clean",
          { from: now - back * DAY, until: now - back * DAY + 30 },
          out,
          stamp(`c${String(back)}`, now - back * DAY)
        ),
      ],
      [planRecord(kept, CLOCK_POLICY, stamp("p1", day * DAY + 6 * 60))]
    )
    const known = fold([
      ...records,
      modeRecord("home/clean", { from: now - 40 }, records, stamp("c0", now)),
    ])
    const before = clockRecords().length
    render(
      <ThemeProvider>
        <Here
          now={now}
          known={known}
          policy={CLOCK_POLICY}
          placeNow={null}
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(
      screen.getByText(W.now.costly("usual", { k: "slot", slot }))
    ).toBeTruthy()
    // It says why; it is no planner (C2202).
    expect(screen.queryByRole("button", { name: /^(Move|Split) / })).toBeNull()
    expect(clockRecords()).toHaveLength(before)
  })
})

describe("LT2: opening Clock shows the face, never the deck, though its moment has come (C2204)", () => {
  it("leaves the face uncovered, and the deck due once the face has settled", async () => {
    // The deck's moment came an hour ago; every stretch of today is unsaid.
    const now = minuteOf(new Date())
    deckShown(now - 60 - CLOCK_POLICY.deck.apartMinutes, CLOCK_POLICY, 0)
    expect(deckNext()).toBe(now - 60)
    await mount()
    expect(screen.queryByText(W.deck.title)).toBeNull()
    expect(screen.getByRole("region", { name: W.now.face })).toBeTruthy()
    const next = deckNext() ?? 0
    expect(next - now).toBeGreaterThanOrEqual(CLOCK_POLICY.deck.settleMinutes)
    expect(next - now).toBeLessThanOrEqual(CLOCK_POLICY.deck.settleMinutes + 1)
  })

  it("waits again when the app comes back after a moment that came while it was away", async () => {
    // The clock held still: a minute turning over before the app goes away
    // would bring the moment before it, not while it was away.
    vi.useFakeTimers({ toFake: ["Date"] })
    const now = minuteOf(new Date())
    await mount()
    const visibility = vi.spyOn(document, "visibilityState", "get")
    visibility.mockReturnValue("hidden")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    // The moment came while the app was away: back five minutes later.
    act(() =>
      deckShown(now + 1 - CLOCK_POLICY.deck.apartMinutes, CLOCK_POLICY, 0)
    )
    vi.setSystemTime(Date.now() + 5 * 60_000)
    visibility.mockReturnValue("visible")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    expect(screen.queryByText(W.deck.title)).toBeNull()
    expect((deckNext() ?? 0) - (now + 5)).toBeGreaterThanOrEqual(
      CLOCK_POLICY.deck.settleMinutes
    )
    vi.useRealTimers()
    visibility.mockRestore()
  })

  it("leaves a deck up when the owner left it up", async () => {
    const now = minuteOf(new Date())
    await mount()
    // Its moment came, and it came up, before the app went away.
    act(() =>
      deckShown(now - 60 - CLOCK_POLICY.deck.apartMinutes, CLOCK_POLICY, 0)
    )
    const visibility = vi.spyOn(document, "visibilityState", "get")
    visibility.mockReturnValue("hidden")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    visibility.mockReturnValue("visible")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    expect(deckNext()).toBe(now - 60)
    visibility.mockRestore()
  })
})

describe("CLG2: Clock's guess for now is confirmed with one tap, kept from now (C2206)", () => {
  it("keeps the guessed task as dialled from this minute, and says so", () => {
    const day = 1045
    const kept = freeze(day, fold([]).facts, CLOCK_POLICY, day * DAY + 6 * 60)
    const slot = slotsOf(kept.cells, day).at(0)
    if (slot === undefined) throw new Error("the plan has practice")
    render(
      <ThemeProvider>
        <Here
          now={slot.from + 10}
          known={fold([
            planRecord(kept, CLOCK_POLICY, {
              id: "p1",
              at: "2026-12-11T06:00:00.000Z",
              now: day * DAY + 6 * 60,
            }),
          ])}
          policy={CLOCK_POLICY}
          placeNow="home"
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    const label = W.practice(slot.practice)
    fireEvent.click(screen.getByRole("button", { name: W.now.yesThat }))
    expect(screen.getByText(W.now.fromNow(label))).toBeTruthy()
    const last = clockRecords().at(-1)
    expect(last).toMatchObject({
      kind: "mode",
      body: { via: "dial", path: `home/study/${slot.practice}` },
    })
    expect(last?.body).not.toHaveProperty("until")
  })
})

describe("CLF3: a saying run into a fact of another kind is asked about on the face, kept from now on Yes (#3900)", () => {
  it("asks Still Drive? once the shift began, and keeps the drive again from now", () => {
    const MON = 28
    const at = (h: number, m = 0): number => MON * DAY + h * 60 + m
    const drive = modeRecord("car", { from: at(8, 35) }, [], {
      id: "d1",
      at: "2026-12-11T08:35:00.000Z",
      now: at(8, 35),
    })
    render(
      <ThemeProvider>
        <Here
          now={at(9, 20)}
          known={{ ...fold([drive]), facts: facts() }}
          policy={CLOCK_POLICY}
          placeNow={null}
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
        />
      </ThemeProvider>
    )
    const label = W.dial.mode("car")
    expect(screen.getByText(W.now.still(label))).toBeTruthy()
    expect(screen.getByText(W.now.ranInto("Work", "9:00 AM"))).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: W.now.yes }))
    expect(screen.getByText(W.now.fromNow(label))).toBeTruthy()
    const last = clockRecords().at(-1)
    expect(last).toMatchObject({
      kind: "mode",
      body: { via: "dial", path: "car" },
    })
    expect(last?.body).not.toHaveProperty("until")
  })
})
