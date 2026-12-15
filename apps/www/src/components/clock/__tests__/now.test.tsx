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
/**
 * @vitest-environment jsdom
 *
 * Now, prediction-first (#3938): Clock proposes what is going on as tiles
 * down the modes tree, the owner fixes the first wrong piece and saves when
 * it started. Each of the reference's Now paths: a right guess takes one
 * tap; a wrong lower layer is corrected alone; switching keeps the place; a
 * stale report sits under Last reported with no end invented; an edit
 * replaces the entry (CLE1); a start never writes over another entry. And
 * what Now kept from before: the gap deck over it, a routine's steps
 * (C2186–C2188), the cost of an overrun (C2202), a report run into a shift
 * (#3900), and today's plan kept on opening.
 */
import { SEED_TREE } from "@/lib/clock/modes"

import { facts } from "@/lib/clock/__tests__/world"
import { slotsOf } from "@/lib/clock/cost"
import type { Stamp } from "@/lib/clock/day"
import { modeRecord, planRecord } from "@/lib/clock/day"
import { deckNext, deckShown } from "@/lib/clock/deck-shown"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import type { Task } from "@/lib/clock/modes"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type { SensedPlace } from "@/lib/clock/sensors"
import { minuteOf, timeOf } from "@/lib/clock/time"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { ClockNow, NowView } from "@/components/clock/now"

const W = CLOCK_WORDS
const N = CLOCK_WORDS.now

const Here = NowView

beforeEach(() => {
  localStorage.clear()
  // The deck has just been put away: Now is what these tests read.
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
      <ClockNow
        onTimesheet={timesheet}
        onLearned={learned}
        onPractice={vi.fn()}
      />
    </ThemeProvider>
  )
  await act(() => Promise.resolve())
  return { timesheet, learned }
}

/** 21:07 on a Thursday. */
const NOW = 1045 * DAY + 21 * 60 + 7
const stamp = (id: string, now: number): Stamp => ({
  id,
  at: "2026-12-11T20:00:00.000Z",
  now,
})

/** Keeps each window as dialled, in order, and the records as they stand. */
function dialled(
  windows: ReadonlyArray<{ task: Task; from: number; until?: number }>
): ReadonlyArray<ClockRecord> {
  for (const [i, w] of windows.entries())
    keepClockRecord(
      modeRecord(
        w.task,
        w,
        clockRecords(),
        stamp(`w${String(i)}`, w.until ?? w.from)
      )
    )
  return clockRecords()
}

/** Now at `now` over `known`. */
const show = (
  known: Known,
  now: number = NOW,
  placeNow: SensedPlace | null = "home"
): void => {
  render(
    <ThemeProvider>
      <Here
        now={now}
        known={known}
        policy={CLOCK_POLICY}
        placeNow={placeNow}
        deckIsDue={false}
        onDeckShown={vi.fn()}
        onTimesheet={vi.fn()}
        onLearned={vi.fn()}
        onPractice={vi.fn()}
      />
    </ThemeProvider>
  )
}

/** Today's plan, kept at 6 AM, and its first planned practice. */
function planned(): {
  known: Known
  slot: NonNullable<ReturnType<typeof slotsOf>[number]>
} {
  const day = 1045
  const kept = freeze(day, fold([]).facts, CLOCK_POLICY, day * DAY + 6 * 60)
  const slot = slotsOf(kept.cells, day).at(0)
  if (slot === undefined) throw new Error("the plan has practice")
  const plan = planRecord(kept, CLOCK_POLICY, stamp("p1", day * DAY + 6 * 60))
  keepClockRecord(plan)
  return { known: fold([plan]), slot }
}

const tile = (role: string): HTMLElement =>
  screen.getByRole("button", { name: new RegExp(`^${role}:`) })

describe("RD1: Now opens on Clock's proposal, with the Timesheet a tap away", () => {
  it("shows what Clock suggests, not saved, and goes to the Timesheet and to what Clock learned", async () => {
    const { timesheet, learned } = await mount()
    expect(screen.getByRole("region", { name: N.title })).toBeTruthy()
    expect(screen.getByText(N.notSaved)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: N.timesheet }))
    fireEvent.click(screen.getByRole("button", { name: N.learned }))
    expect(timesheet).toHaveBeenCalledOnce()
    expect(learned).toHaveBeenCalledOnce()
  })

  it("keeps today's plan the first time it opens", async () => {
    await mount()
    expect(clockRecords().some((r) => r.kind === "plan")).toBe(true)
  })
})

describe("RD2: a right guess takes one start-time tap (C2206)", () => {
  it("keeps the guessed task from now, still going, and says so", () => {
    const { known, slot } = planned()
    const now = slot.from + 10
    show(known, now)
    const label = W.dial.mode(`home/study/${slot.practice}`, SEED_TREE)
    // The place is sensed; the rest is Clock's guess.
    expect(tile(N.role.place).getAttribute("aria-label")).toBe(
      N.tile(N.role.place, W.dial.mode("home", SEED_TREE), N.source.sensed)
    )
    expect(tile(N.role.activity).getAttribute("aria-label")).toBe(
      N.tile(N.role.activity, label, N.source.guessed)
    )
    const before = clockRecords().length
    fireEvent.click(
      screen.getByRole("button", { name: N.quickAt(N.startNow, timeOf(now)) })
    )
    expect(clockRecords()).toHaveLength(before + 1)
    const last = clockRecords().at(-1)
    expect(last).toMatchObject({
      kind: "mode",
      body: { via: "dial", path: `home/study/${slot.practice}`, from: now },
    })
    expect(last?.body).not.toHaveProperty("until")
    expect(screen.getByText(N.saved(label, timeOf(now)))).toBeTruthy()
  })

  it("says why it guessed, and that it is a guess until saved", () => {
    const { known, slot } = planned()
    show(known, slot.from + 10)
    fireEvent.click(screen.getByText(N.why))
    expect(screen.getByText(new RegExp(N.guessOnly))).toBeTruthy()
  })
})

describe("RD3: a wrong lower layer is corrected alone", () => {
  it("offers only what is under the pieces kept, and keeps them", () => {
    const { known, slot } = planned()
    const now = slot.from + 10
    show(known, now)
    fireEvent.click(tile(N.role.activity))
    const sheet = within(screen.getByRole("dialog"))
    // The ring under Home › Study, and nothing at another place.
    const offered = sheet.getAllByRole("button", { pressed: undefined })
    expect(
      sheet.queryByRole("button", {
        name: new RegExp(W.dial.mode("car", SEED_TREE)),
      })
    ).toBeNull()
    expect(offered.map((b) => b.textContent)).toEqual(
      expect.arrayContaining([
        W.dial.mode("home/study/topik", SEED_TREE),
        W.dial.mode("home/study/rust-rounds", SEED_TREE),
        W.dial.mode("home/study/interview", SEED_TREE),
      ])
    )
    const other =
      slot.practice === "interview"
        ? "home/study/topik"
        : "home/study/interview"
    fireEvent.click(
      sheet.getByRole("button", { name: W.dial.mode(other, SEED_TREE) })
    )
    expect(tile(N.role.place).getAttribute("aria-label")).toBe(
      N.tile(N.role.place, W.dial.mode("home", SEED_TREE), N.source.sensed)
    )
    expect(tile(N.role.kind).getAttribute("aria-label")).toBe(
      N.tile(
        N.role.kind,
        W.dial.mode("home/study", SEED_TREE),
        N.source.guessed
      )
    )
    expect(tile(N.role.activity).getAttribute("aria-label")).toBe(
      N.tile(N.role.activity, W.dial.mode(other, SEED_TREE), N.source.changed)
    )
    fireEvent.click(
      screen.getByRole("button", { name: N.quickAt(N.ago(5), timeOf(now - 5)) })
    )
    expect(clockRecords().at(-1)).toMatchObject({
      kind: "mode",
      body: { path: other, from: now - 5 },
    })
  })

  it("guesses every piece after a changed place again, and keeps a place away from the one sensed off", () => {
    show(fold([]), NOW, "home")
    fireEvent.click(tile(N.role.place))
    const sheet = within(screen.getByRole("dialog"))
    expect(
      sheet
        .getByRole("button", {
          name: new RegExp(N.layer("car", "place", SEED_TREE)),
        })
        .hasAttribute("disabled")
    ).toBe(true)
    cleanup()
    show(fold([]), NOW, null)
    fireEvent.click(tile(N.role.place))
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: new RegExp(N.layer("car", "place", SEED_TREE)),
      })
    )
    // In the car is a place; driving is a guess of what is done there.
    expect(tile(N.role.place).getAttribute("aria-label")).toBe(
      N.tile(N.role.place, N.layer("car", "place", SEED_TREE), N.source.changed)
    )
    expect(tile(N.role.activity).getAttribute("aria-label")).toBe(
      N.tile(N.role.activity, W.dial.mode("car", SEED_TREE), N.source.guessed)
    )
  })
})

describe("RD4: switching keeps the place, and says what ends", () => {
  it("offers what is at the place, the task under way off, and keeps the switch from its start", () => {
    const records = dialled([{ task: "home/clean", from: NOW - 27 }])
    show(fold(records))
    expect(screen.getByRole("region", { name: N.recorded })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: N.switchActivity }))
    const sheet = within(screen.getByRole("dialog"))
    expect(
      sheet.getByText(N.placeIs(N.layer("home", "place", SEED_TREE)))
    ).toBeTruthy()
    expect(
      sheet
        .getByRole("button", { name: W.dial.mode("home/clean", SEED_TREE) })
        .hasAttribute("disabled")
    ).toBe(true)
    expect(
      sheet.queryByRole("button", {
        name: W.dial.mode("work/working", SEED_TREE),
      })
    ).toBeNull()
    fireEvent.click(
      sheet.getByRole("button", { name: W.dial.mode("home/eat", SEED_TREE) })
    )
    const start = within(screen.getByRole("dialog"))
    const at = timeOf(NOW)
    expect(
      start.getByText(
        `${N.preview.ends(W.dial.mode("home/clean", SEED_TREE), at)} / ${N.preview.starts(W.dial.mode("home/eat", SEED_TREE), at)}`
      )
    ).toBeTruthy()
    fireEvent.click(start.getByRole("button", { name: N.saveFrom }))
    expect(clockRecords().at(-1)).toMatchObject({
      kind: "mode",
      body: { path: "home/eat", from: NOW },
    })
    // Nothing was written for the cleaning: it ends where the eating starts.
    expect(clockRecords().filter((r) => r.kind === "mode")).toHaveLength(2)
  })

  it("writes nothing on Cancel", () => {
    const records = dialled([{ task: "home/clean", from: NOW - 27 }])
    show(fold(records))
    fireEvent.click(screen.getByRole("button", { name: N.switchActivity }))
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: N.cancel })
    )
    expect(clockRecords()).toHaveLength(records.length)
  })
})

describe("RD5: a stale report sits under Last reported, its end never invented", () => {
  it("moves the guess on and keeps the drive as said, its end unconfirmed", () => {
    // A drive said 45 minutes ago: past the policy's half hour.
    const records = dialled([{ task: "car", from: NOW - 45 }])
    const before = clockRecords().length
    show(fold(records), NOW, null)
    expect(screen.getByRole("region", { name: N.title })).toBeTruthy()
    const last = within(screen.getByRole("region", { name: N.lastReported }))
    expect(last.getByText(W.dial.mode("car", SEED_TREE))).toBeTruthy()
    expect(
      last.getByText(`${N.startedAt(timeOf(NOW - 45))} · ${N.endUnconfirmed}`)
    ).toBeTruthy()
    expect(clockRecords()).toHaveLength(before)
    expect(clockRecords().at(-1)?.body).not.toHaveProperty("until")
  })
})

describe("RD6: Edit start replaces the entry, counted once (CLE1)", () => {
  it("names the same entry, keeps it going, and leaves one saying", () => {
    const records = dialled([{ task: "home/clean", from: NOW - 27 }])
    show(fold(records))
    fireEvent.click(screen.getByRole("button", { name: N.editStart }))
    const sheet = within(screen.getByRole("dialog"))
    fireEvent.change(sheet.getByLabelText(N.started), {
      target: { value: "20:45" },
    })
    expect(
      sheet.getByText(N.preview.same(timeOf(NOW - 27), timeOf(NOW - 22)))
    ).toBeTruthy()
    fireEvent.click(sheet.getByRole("button", { name: N.saveCorrection }))
    expect(
      screen.getByText(
        N.updated(W.dial.mode("home/clean", SEED_TREE), timeOf(NOW - 22))
      )
    ).toBeTruthy()
    const said = fold(clockRecords()).happened.checkIns
    expect(said).toHaveLength(1)
    expect(said[0]).toMatchObject({ mode: "home/clean", from: NOW - 22 })
    expect(said[0]).not.toHaveProperty("until")
  })

  it("names both sides of the boundary with the report before it", () => {
    const records = dialled([
      { task: "home/eat", from: NOW - 60 },
      { task: "home/clean", from: NOW - 27 },
    ])
    show(fold(records))
    fireEvent.click(screen.getByRole("button", { name: N.editStart }))
    const sheet = within(screen.getByRole("dialog"))
    fireEvent.change(sheet.getByLabelText(N.started), {
      target: { value: "20:35" },
    })
    const at = timeOf(NOW - 32)
    expect(
      sheet.getByText(
        `${N.preview.ends(W.dial.mode("home/eat", SEED_TREE), at)} / ${N.preview.starts(W.dial.mode("home/clean", SEED_TREE), at)}. ${N.preview.noNew}`
      )
    ).toBeTruthy()
  })
})

describe("RD7: a start never writes over another entry", () => {
  it("names what it would overlap, and keeps Save off", () => {
    const records = dialled([
      { task: "home/eat", from: NOW - 37, until: NOW - 17 },
    ])
    show(fold(records))
    fireEvent.click(screen.getByRole("button", { name: N.otherTime }))
    const sheet = within(screen.getByRole("dialog"))
    fireEvent.change(sheet.getByLabelText(N.started), {
      target: { value: "20:40" },
    })
    expect(
      sheet.getByText(
        N.preview.overlaps([
          `${W.dial.mode("home/eat", SEED_TREE)} ${timeOf(NOW - 27)}–${timeOf(NOW - 17)}`,
        ])
      )
    ).toBeTruthy()
    expect(
      sheet.getByRole("button", { name: N.saveFrom }).hasAttribute("disabled")
    ).toBe(true)
  })
})

describe("RD8: a routine's steps on Now (C2186, C2187), and leaving it finishes it (C2188)", () => {
  const bedtime = (): ReadonlyArray<ClockRecord> =>
    dialled([
      { task: "home/sleep/prepare/teeth", from: NOW - 17, until: NOW - 11 },
      { task: "home/sleep/prepare/bathe", from: NOW - 11 },
    ])

  it("marks a step still to do as done, with no time", () => {
    show(fold(bedtime()))
    const steps = within(
      screen.getByRole("region", {
        name: N.steps(W.dial.mode("home/sleep/prepare", SEED_TREE)),
      })
    )
    fireEvent.click(
      steps.getByRole("button", {
        name: new RegExp(W.dial.mode("home/sleep/prepare/clothes", SEED_TREE)),
      })
    )
    fireEvent.click(steps.getByRole("button", { name: N.doneNoTime }))
    expect(clockRecords().at(-1)).toMatchObject({
      kind: "step",
      body: {
        path: "home/sleep/prepare/clothes",
        mark: "done",
        routine: NOW - 17,
      },
    })
  })

  it("keeps the task left for, and marks each step still to do as skipped", () => {
    show(fold(bedtime()), NOW, null)
    fireEvent.click(screen.getByRole("button", { name: N.switchActivity }))
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: N.changePlace,
      })
    )
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: new RegExp(N.layer("car", "place", SEED_TREE)),
      })
    )
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: W.dial.mode("car", SEED_TREE),
      })
    )
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: N.saveFrom,
      })
    )
    const steps = clockRecords().filter((r) => r.kind === "step")
    expect(steps.map((r) => r.body)).toEqual([
      expect.objectContaining({
        path: "home/sleep/prepare/clothes",
        mark: "skipped",
        routine: NOW - 17,
      }),
      expect.objectContaining({
        path: "home/sleep/prepare/bed",
        mark: "skipped",
        routine: NOW - 17,
      }),
    ])
    expect(
      clockRecords().find((r) => r.kind === "mode" && r.body.path === "car")
    ).toMatchObject({ body: { from: NOW } })
  })
})

describe("RD9: an overrun says what it costs, and offers nothing (C2202)", () => {
  it("says which practice it pushes back, under Last reported", () => {
    const { slot } = planned()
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
      [...clockRecords()]
    )
    const known = fold([
      ...records,
      modeRecord("home/clean", { from: now - 40 }, records, stamp("c0", now)),
    ])
    const before = clockRecords().length
    show(known, now, null)
    expect(
      screen.getByText(N.costly("usual", { k: "slot", slot }))
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^(Move|Split) / })).toBeNull()
    expect(clockRecords()).toHaveLength(before)
  })
})

describe("RD10: a report run into a fact of another kind gives way to it, never ended for the owner (#3900)", () => {
  it("proposes the shift, says why, and keeps the drive as said", () => {
    const MON = 28
    const at = (h: number, m = 0): number => MON * DAY + h * 60 + m
    const drive = modeRecord(
      "car",
      { from: at(8, 35) },
      [],
      stamp("d1", at(8, 35))
    )
    keepClockRecord(drive)
    show({ ...fold([drive]), facts: facts() }, at(8, 50), null)
    cleanup()
    show({ ...fold([drive]), facts: facts() }, at(9, 20), null)
    expect(
      within(screen.getByRole("region", { name: N.lastReported })).getByText(
        N.ranInto("Work", "9:00 AM")
      )
    ).toBeTruthy()
    expect(tile(N.role.activity).getAttribute("aria-label")).toBe(
      N.tile(
        N.role.activity,
        W.dial.mode("work/working", SEED_TREE),
        N.source.guessed
      )
    )
    fireEvent.click(screen.getByText(N.why))
    expect(screen.getByText(new RegExp("Work began at 9:00 AM"))).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: N.quickAt(N.startNow, "9:20 AM") })
    )
    expect(clockRecords().at(-1)).toMatchObject({
      kind: "mode",
      body: { path: "work/working", from: at(9, 20) },
    })
  })
})

describe("CLD5: the gap deck comes up over Now when its moment has come", () => {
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
          onPractice={vi.fn()}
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
          onPractice={vi.fn()}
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
          onPractice={vi.fn()}
        />
      </ThemeProvider>
    )
    expect(screen.queryByText(W.deck.title)).toBeNull()
    expect(shown).toHaveBeenCalledOnce()
  })
})

describe("LT2: opening Clock shows Now, never the deck, though its moment has come (C2204)", () => {
  it("leaves the face uncovered, and the deck due once the face has settled", async () => {
    // The deck's moment came an hour ago; every stretch of today is unsaid.
    const now = minuteOf(new Date())
    deckShown(now - 60 - CLOCK_POLICY.deck.apartMinutes, CLOCK_POLICY, 0)
    expect(deckNext()).toBe(now - 60)
    await mount()
    expect(screen.queryByText(W.deck.title)).toBeNull()
    expect(screen.getByRole("region", { name: W.now.title })).toBeTruthy()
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
