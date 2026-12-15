/**
 * @vitest-environment jsdom
 *
 * The redesign's acceptance walkthroughs (#3937; Codex's
 * clock-acceptance-walkthroughs, 2026-12-15) where they touch Now, run
 * against the screen with a fixture clock and the phone's own records:
 * A, the whole day with sparse input; B, a switch and a known shared
 * boundary corrected, the older end kept or not, and #3932's open TOPIK
 * edited once; A7–A8 and D's steps on Now, the practice that fits a stop
 * (#3933, RD3a). Each step re-reads what was kept, as the phone does.
 */
import type { JSX } from "react"
import { ThemeProvider } from "@/providers/theme"
import type { EngagementEvent } from "@some-ui/engagement"
import { setEngagementSink } from "@some-ui/engagement"
import type { BoundFunctions, queries } from "@testing-library/react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SEED_TREE } from "@/lib/clock/modes"

import type { Stamp } from "@/lib/clock/day"
import { modeRecord, planRecord } from "@/lib/clock/day"
import { deckShown } from "@/lib/clock/deck-shown"
import { fold } from "@/lib/clock/fold"
import type { Mode, Task } from "@/lib/clock/modes"
import { layersOf } from "@/lib/clock/now-say"
import { clockDay } from "@/lib/clock/nudge"
import { observed } from "@/lib/clock/observed"
import type { PracticeOffer } from "@/lib/clock/offer"
import { OFFER_WORDS } from "@/lib/clock/offer-words"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type { SensedPlace } from "@/lib/clock/sensors"
import { minuteOf, timeOf } from "@/lib/clock/time"
import { DAY, dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { NowView } from "@/components/clock/now"

const W = CLOCK_WORDS
const N = CLOCK_WORDS.now

/** A Tuesday. */
const DAY0 = 1046
const at = (h: number, m = 0): number => DAY0 * DAY + h * 60 + m

beforeEach(() => {
  localStorage.clear()
  deckShown(minuteOf(new Date()), CLOCK_POLICY, 0)
})
afterEach(cleanup)

/** Now at `now`, over what the phone has kept so far. */
function show(
  now: number,
  placeNow: SensedPlace | null = null,
  onPractice: (offer: PracticeOffer) => void = vi.fn()
): void {
  cleanup()
  render(
    <ThemeProvider>
      <NowView
        now={now}
        known={fold(clockRecords())}
        policy={CLOCK_POLICY}
        placeNow={placeNow}
        deckIsDue={false}
        onDeckShown={vi.fn()}
        onTimesheet={vi.fn()}
        onLearned={vi.fn()}
        onPractice={onPractice}
      />
    </ThemeProvider>
  )
}

const TILE = /^(Place|Kind|Routine|Step|Activity):/

/** Each layer's tile, in order. */
const tiles = (): Array<HTMLElement> =>
  screen.getAllByRole("button", { name: TILE })

/** Corrects only the layers that are wrong, first to last, until the tiles are `task`. */
function correctTo(task: Task): void {
  const want = layersOf(task)
  want.forEach((mode: Mode, i) => {
    const tile = tiles().at(i)
    if (tile === undefined) throw new Error(`no layer ${String(i)}`)
    const role = (tile.getAttribute("aria-label") ?? "").split(":")[0] ?? ""
    const name = N.layer(mode, i === 0 ? "place" : "activity", SEED_TREE)
    if ((tile.getAttribute("aria-label") ?? "").startsWith(`${role}: ${name},`))
      return
    fireEvent.click(tile)
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: new RegExp(`^${name}$`),
      })
    )
  })
}

const said = (): ReturnType<typeof fold>["happened"]["checkIns"] =>
  fold(clockRecords()).happened.checkIns

const quickNow = (now: number): void => {
  fireEvent.click(
    screen.getByRole("button", { name: N.quickAt(N.startNow, timeOf(now)) })
  )
}

describe("ACC-A: a whole day, sparse input, nothing kept for the owner", () => {
  it("keeps only what was said, and lets every guess move on unsaid", () => {
    // 1. 7:00, Waking up at Home / In bed: the suggested start, kept.
    show(at(7))
    correctTo("home/wake/in-bed")
    quickNow(at(7))
    expect(said()).toEqual([
      expect.objectContaining({ mode: "home/wake/in-bed", from: at(7) }),
    ])

    // 2. 7:15, Bathing guessed: left unconfirmed. In bed is still in time.
    show(at(7, 15))
    expect(screen.getByRole("region", { name: N.recorded })).toBeTruthy()
    expect(said()).toHaveLength(1)

    // 3. 7:30, In bed's target passed: it stops looking active.
    show(at(7, 30))
    expect(screen.queryByRole("region", { name: N.recorded })).toBeNull()
    const last = within(screen.getByRole("region", { name: N.lastReported }))
    expect(
      last.getByText(`${N.startedAt(timeOf(at(7)))} · ${N.endUnconfirmed}`)
    ).toBeTruthy()
    expect(said()).toHaveLength(1)

    // 4. 8:00, Bluetooth: in the car is sensed, driving only guessed.
    show(at(8), "car")
    expect(tiles()[0]?.getAttribute("aria-label")).toBe(
      N.tile(N.role.place, N.layer("car", "place", SEED_TREE), N.source.sensed)
    )
    expect(tiles()[1]?.getAttribute("aria-label")).toBe(
      N.tile(N.role.activity, W.dial.mode("car", SEED_TREE), N.source.guessed)
    )
    expect(said().some((c) => c.mode === "car")).toBe(false)

    // 5. 8:35, On shift reported at 8:35. In bed's end stays unsaid.
    show(at(8, 35))
    correctTo("work/working")
    quickNow(at(8, 35))
    expect(said()).toEqual([
      expect.objectContaining({ mode: "home/wake/in-bed", from: at(7) }),
      expect.objectContaining({ mode: "work/working", from: at(8, 35) }),
    ])
    expect(said()[0]).not.toHaveProperty("until")

    // 8. 12:45: time passing saves no end and no start.
    show(at(12, 45))
    expect(said()).toHaveLength(2)

    // 9. 1:00 PM, past what Clock reads a report as holding: On shift stays
    // once, as said under Last reported, and whatever Clock guesses is
    // marked as its guess, never a second entry.
    show(at(13))
    expect(screen.queryByRole("region", { name: N.recorded })).toBeNull()
    const shift = within(screen.getByRole("region", { name: N.lastReported }))
    expect(shift.getByText(W.dial.mode("work/working", SEED_TREE))).toBeTruthy()
    expect(
      shift.getByText(`${N.startedAt(timeOf(at(8, 35)))} · ${N.endUnconfirmed}`)
    ).toBeTruthy()
    expect(screen.getByText(N.notSaved)).toBeTruthy()
    expect(screen.queryByText(N.youSaid)).toBeNull()
    expect(said()).toHaveLength(2)

    // 10. 5:05 PM, Bluetooth again: no Driving report.
    show(at(17, 5), "car")
    expect(said().some((c) => c.mode === "car")).toBe(false)

    // 14. 10:30 PM: sleep left unconfirmed. Now kept the two said.
    show(at(22, 30), "home")
    expect(said()).toHaveLength(2)
  })
})

const stamp = (id: string, now: number): Stamp => ({
  id,
  at: "2026-12-16T12:00:00.000Z",
  now,
})

/** Keeps `task` dialled from `from`, still going. */
const dial = (task: Task, from: number, id: string): void => {
  keepClockRecord(modeRecord(task, { from }, clockRecords(), stamp(id, from)))
}

/** Opens Edit start and sets `hhmm`: the sheet. */
const editTo = (hhmm: string): HTMLElement => {
  fireEvent.click(screen.getByRole("button", { name: N.editStart }))
  const sheet = screen.getByRole("dialog")
  fireEvent.change(within(sheet).getByLabelText(N.started), {
    target: { value: hhmm },
  })
  return sheet
}

describe("ACC-B: a known shared boundary, corrected in its place", () => {
  const NOW = at(12, 30)

  it("moves both sides of the boundary and counts nothing twice", () => {
    dial("home/eat", at(12), "e")
    dial("home/clean", at(12, 23), "c")
    show(NOW)
    const sheet = within(editTo("12:24"))
    expect(
      sheet.getByText(
        `${N.preview.ends(W.dial.mode("home/eat", SEED_TREE), timeOf(at(12, 24)))} / ${N.preview.starts(W.dial.mode("home/clean", SEED_TREE), timeOf(at(12, 24)))}. ${N.preview.noNew}`
      )
    ).toBeTruthy()
    fireEvent.click(sheet.getByRole("button", { name: N.saveCorrection }))
    expect(said()).toEqual([
      expect.objectContaining({ mode: "home/eat", from: at(12) }),
      expect.objectContaining({ mode: "home/clean", from: at(12, 24) }),
    ])
    expect(said()[0]).not.toHaveProperty("until")
  })

  it("keeps the older end when asked, leaving the minute between unsaid", () => {
    dial("home/eat", at(12), "e")
    dial("home/clean", at(12, 23), "c")
    show(NOW)
    const sheet = within(editTo("12:24"))
    fireEvent.click(
      sheet.getByRole("checkbox", {
        name: N.keepEnd(W.dial.mode("home/eat", SEED_TREE), timeOf(at(12, 23))),
      })
    )
    expect(
      sheet.getByText(
        N.preview.gap(
          timeOf(at(12, 23)),
          timeOf(at(12, 24)),
          W.dial.mode("home/clean", SEED_TREE),
          timeOf(at(12, 24))
        )
      )
    ).toBeTruthy()
    fireEvent.click(sheet.getByRole("button", { name: N.saveCorrection }))
    expect(said()).toHaveLength(2)
    expect(said()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          mode: "home/eat",
          from: at(12),
          until: at(12, 23),
        }),
        expect.objectContaining({ mode: "home/clean", from: at(12, 24) }),
      ])
    )
    // The minute between is said by nothing: the gap is on purpose.
    const known = fold(clockRecords())
    const world = {
      facts: known.facts,
      happened: known.happened,
      policy: CLOCK_POLICY,
      now: NOW,
    }
    expect(observed(at(12, 23), world)?.src).not.toBe("said")
    expect(observed(at(12, 22), world)?.src).toBe("said")
  })

  it("writes nothing when a draft is cancelled", () => {
    dial("home/eat", at(12), "e")
    dial("home/clean", at(12, 23), "c")
    const before = clockRecords().length
    show(NOW)
    const sheet = within(editTo("12:24"))
    fireEvent.click(sheet.getByRole("button", { name: N.cancel }))
    expect(clockRecords()).toHaveLength(before)
  })

  it("keeps an open TOPIK edited from 7:25 to 7:30 open, counted once, and a retry saves nothing (#3932)", () => {
    dial("home/study/topik", at(19, 25), "t")
    show(at(19, 35))
    fireEvent.click(
      within(editTo("19:30")).getByRole("button", { name: N.saveCorrection })
    )
    expect(said()).toEqual([
      expect.objectContaining({ mode: "home/study/topik", from: at(19, 30) }),
    ])
    expect(said()[0]).not.toHaveProperty("until")
    // Reopened, the same edit again changes nothing, and Save stays off.
    show(at(19, 36))
    const again = within(editTo("19:30"))
    expect(
      again
        .getByRole("button", { name: N.saveCorrection })
        .hasAttribute("disabled")
    ).toBe(true)
    expect(said()).toHaveLength(1)
  })

  it("opens an edit of a start said yesterday on yesterday", () => {
    dial("home/clean", at(23, 30) - DAY, "y")
    show(at(0, 30))
    fireEvent.click(screen.getByRole("button", { name: N.editStart }))
    const sheet = within(screen.getByRole("dialog"))
    expect(
      sheet
        .getByRole("button", { name: N.yesterdayDay })
        .getAttribute("aria-pressed")
    ).toBe("true")
    expect(
      sheet
        .getByRole("button", { name: N.saveCorrection })
        .hasAttribute("disabled")
    ).toBe(true)
  })
})

const O = OFFER_WORDS

/** What the engagement sink was sent while a test ran. */
const sent: Array<EngagementEvent> = []
beforeEach(() => {
  sent.length = 0
  setEngagementSink((e) => sent.push(e))
})
afterEach(() => setEngagementSink(null))

/** The practice offer's events, by kind and ending. */
const offerEvents = (): Array<string> =>
  sent
    .filter((e) => e.affordance === "practice-offer")
    .map((e) => (e.kind === "passed-over" ? `passed-over:${e.ending}` : e.kind))

const slot = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("region", { name: O.heading }))

const OPEN = /^Open (TOPIK|Rust Rounds|Interview)$/

/** Three earlier breaks, 12:00 to 12:45: enough for Clock to expect a break's length. */
function earlierBreaks(): void {
  for (const back of [1, 2, 3])
    keepClockRecord(
      modeRecord(
        "work/break",
        { from: at(12) - back * DAY, until: at(12, 45) - back * DAY },
        clockRecords(),
        stamp(`break-${String(back)}`, at(12, 45) - back * DAY)
      )
    )
}

describe("ACC-A7, A8: a stop said, a practice that fits it, and Not now", () => {
  it("offers practice in the stop, sets it aside on Not now, and keeps the stop", () => {
    earlierBreaks()
    // 7. 12:00, a break at work, said explicitly.
    show(at(12))
    correctTo("work/break")
    quickNow(at(12))
    const before = said()
    expect(before.at(-1)).toEqual(
      expect.objectContaining({ mode: "work/break", from: at(12) })
    )

    // A practice that fits the break, with room before its expected end.
    // Only this step's events: the noon screen closes first.
    cleanup()
    sent.length = 0
    show(at(12, 10))
    expect(slot().getByRole("button", { name: OPEN })).toBeTruthy()
    expect(
      slot().getByText(/A break until about 12:45 PM, 35 min left\./)
    ).toBeTruthy()
    expect(offerEvents()).toEqual(["offered"])

    // Not now: the practice is set aside, and the break stays as said.
    fireEvent.click(slot().getByRole("button", { name: O.notNow }))
    expect(offerEvents()).toEqual(["offered", "passed-over:put-away"])
    expect(slot().getByText(O.none("set-aside"))).toBeTruthy()
    expect(screen.getByRole("region", { name: N.recorded })).toBeTruthy()
    expect(said()).toEqual(before)

    // 8. 12:50, past the break's expected end: nothing to open, and no end
    // or next start kept for the owner.
    show(at(12, 50))
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull()
    expect(said()).toEqual(before)
  })

  it("withdraws a shown offer once too little is left, and says it was taken back", () => {
    // A break from 12:01, so it is not the offer an earlier test set
    // aside: what Not now sets aside lasts as long as the app runs.
    earlierBreaks()
    show(at(12, 1))
    correctTo("work/break")
    quickNow(at(12, 1))
    const before = said()
    show(at(12, 30))
    expect(slot().getByRole("button", { name: OPEN })).toBeTruthy()
    // Re-drawn at 12:45 on the same screen: one minute is left.
    const now = vi.fn()
    cleanup()
    const view = (t: number): JSX.Element => (
      <ThemeProvider>
        <NowView
          now={t}
          known={fold(clockRecords())}
          policy={CLOCK_POLICY}
          placeNow={null}
          deckIsDue={false}
          onDeckShown={vi.fn()}
          onTimesheet={vi.fn()}
          onLearned={vi.fn()}
          onPractice={now}
        />
      </ThemeProvider>
    )
    sent.length = 0
    const { rerender } = render(view(at(12, 30)))
    rerender(view(at(12, 45)))
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull()
    expect(offerEvents()).toEqual(["offered", "passed-over:offer-changed"])
    expect(said()).toEqual(before)
  })
})

describe("ACC-D: an open is an open, and only the practice records practice", () => {
  it("Open goes to the practice and keeps nothing: one open, no practice", () => {
    // From 12:02: an offer of its own (see above).
    earlierBreaks()
    show(at(12, 2))
    correctTo("work/break")
    quickNow(at(12, 2))
    const before = fold(clockRecords()).happened
    const opened = vi.fn()
    show(at(12, 10), null, opened)
    fireEvent.click(slot().getByRole("button", { name: OPEN }))
    expect(opened).toHaveBeenCalledTimes(1)
    expect(offerEvents()).toEqual(["offered", "taken"])
    // The open is all: nothing said, nothing recorded, no practice counted.
    const after = fold(clockRecords()).happened
    expect(after.checkIns).toEqual(before.checkIns)
    expect(after.recorded).toEqual([])
    expect(sent.filter((e) => e.kind === "left")).toEqual([])
  })

  it("Bluetooth alone, driving said, and a stop run out surface nothing to open", () => {
    // Today's plan kept at 6 AM, as Clock keeps it when it first opens
    // (C1755), and an hour it plans for practice, nothing said over it.
    keepClockRecord(
      planRecord(
        freeze(DAY0, fold([]).facts, CLOCK_POLICY, at(6)),
        CLOCK_POLICY,
        stamp("plan", at(6))
      )
    )
    const day = clockDay(fold(clockRecords()), at(6), CLOCK_POLICY)
    const hour = day.planned.find(
      (p) => dayOf(minuteOf(p.at)) === DAY0 && !p.done
    )
    if (hour === undefined) throw new Error("no hour planned today")
    const inHour = minuteOf(hour.at) + 10
    show(inHour)
    expect(slot().getByRole("button", { name: OPEN })).toBeTruthy()

    // Bluetooth only: in the car is not parked.
    show(inHour, "car")
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull()
    expect(slot().getByText(O.none("in-the-car"))).toBeTruthy()

    // Driving said.
    keepClockRecord(
      modeRecord(
        "car",
        { from: inHour - 5 },
        clockRecords(),
        stamp("drive", inHour - 5)
      )
    )
    show(inHour, "car")
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull()
    expect(slot().getByText(O.none("driving"))).toBeTruthy()

    // Offered once, in the hour, and passed over as Now closed; never in
    // the car or while driving.
    expect(offerEvents()).toEqual(["offered", "passed-over:moved-on"])
  })
})
