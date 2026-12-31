/**
 * @vitest-environment jsdom
 *
 * Quickfire's screen on the simulated microphone: choose, then say why, and
 * nothing that says whether the choice was right.
 */
import { useState } from "react"
import type { JSX } from "react"
import { heard } from "@/test-support/pairing"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { QuickfireSet } from "@some-ui/interview-week"
import type { HeardAnswer } from "@some-ui/voice-capture"
import { heldTakes, letHeldGo, microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, takeButton } from "@some-ui/voice-capture/testing"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type * as HomeLink from "@/lib/home-link"
import { QUICKFIRE_SHAPE } from "@/lib/quickfire"
import {
  NO_HOME,
  NOW,
  REACT,
  TYPESCRIPT,
} from "@/lib/quickfire/__tests__/fixture"
import { withReasons } from "@/lib/quickfire/reasons"
import type { CameAnswer } from "@/lib/quickfire/reflection"
import type { QuickfirePorts } from "@/lib/quickfire/runtime"
import { createQuickfire } from "@/lib/quickfire/runtime"
import { quickfireStore } from "@/lib/quickfire/store"
import { QUICKFIRE_WORDS as WORDS } from "@/lib/quickfire/words"
import { patternPort } from "@/lib/takes-desk"
import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"
import { testDesk } from "@/lib/takes-desk/__tests__/desk"

import { QuickfireScreen } from "."

vi.mock("@/lib/home-link", async (original): Promise<typeof HomeLink> => {
  const { withPairing } = await import("@/test-support/pairing")
  return withPairing(await original<typeof HomeLink>())
})

beforeEach(() => {
  heard.pairing = null
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

const flush = async (ms = 0): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** Told which set is on screen. */
const onScreen = vi.fn<(set: string | null) => void>()

/** The way out the phone's own Back takes, past the screen's buttons. */
let systemBack: () => void = () => undefined

function open(
  limits = { max: 60, maxMs: 60_000 },
  {
    write,
    hear,
    came,
    keeps = true,
    refusing,
    also = [],
    opens = /^TypeScript/,
  }: {
    write?: () => Promise<void>
    hear?: QuickfirePorts["hear"]
    came?: QuickfirePorts["came"]
    keeps?: boolean
    refusing?: "quickfire"
    /** Later rounds, beside the week's first. */
    also?: ReadonlyArray<QuickfireSet>
    /** The set tapped open. */
    opens?: RegExp
  } = {}
): TestDesk {
  const mic = simulatedMicrophone({ now: Date.now })
  const desk = testDesk(
    mic,
    microphoneOwner(),
    limits,
    undefined,
    QUICKFIRE_SHAPE,
    undefined,
    refusing
  )
  const store = quickfireStore(inMemoryStorage())
  store.hold(TYPESCRIPT)
  store.hold(REACT)
  for (const set of also) store.hold(set)
  const quickfire = createQuickfire({
    ...NO_HOME,
    home: { ...NO_HOME.home, onScreen },
    store: keeps ? store : { ...store, pick: (): boolean => false },
    ...(hear === undefined ? {} : { hear }),
    ...(came === undefined ? {} : { came }),
    write: write ?? ((): Promise<void> => Promise.resolve()),
    now: Date.now,
  })
  const takes = withReasons(
    patternPort({ phone: () => desk.phone }),
    store,
    Date.now
  )
  const Phone = (): JSX.Element => {
    const [set, setSet] = useState<string | null>(null)
    systemBack = (): void => setSet(null)
    return (
      <QuickfireScreen
        quickfire={quickfire}
        takes={takes}
        open={set}
        onOpen={setSet}
      />
    )
  }
  render(<Phone />)
  fireEvent.click(screen.getByRole("button", { name: opens }))
  return desk
}

const choice = (name: RegExp): HTMLElement =>
  screen.getByRole("button", { name })

/** The whole page, with the picked choice drawn as every other is. */
function pageButForThePick(): string {
  const page = document.body.cloneNode(true)
  if (!(page instanceof HTMLElement)) throw new Error("no page")
  const others = page.querySelector('[role="group"] [aria-pressed="false"]')
  for (const button of page.querySelectorAll('[role="group"] button')) {
    button.setAttribute("aria-pressed", "false")
    button.className = others?.className ?? ""
  }
  return page.innerHTML
}

it("asks why only once something is picked, and the whole page is the same whichever it is", () => {
  open()
  expect(screen.queryByText(WORDS.sayWhy)).toBeNull()
  const pages = [/^A ?300/, /^B ?done/, /^C ?100/, /^D ?done/].map((name) => {
    fireEvent.click(choice(name))
    expect(choice(name).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByText(WORDS.told)).toBeTruthy()
    return { page: pageButForThePick(), picked: choice(name).className }
  })
  expect(new Set(pages.map(({ page }) => page)).size).toBe(1)
  expect(new Set(pages.map(({ picked }) => picked)).size).toBe(1)
})

it("keeps a spoken reason under its card, and turns no card meanwhile", async () => {
  const desk = open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(takeButton())
  await flush(3_000)
  expect(choice(/^B ?done/)).toHaveProperty("disabled", true)
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  expect(screen.getByText(/forEach respect/)).toBeTruthy()
  fireEvent.click(takeButton())
  await flush()
  expect(desk.listed().map(({ line }) => line)).toEqual([`${TYPESCRIPT.id}:q1`])
})

it("leaves a reason the phone had no room for to the app's notice, which holds it, and offers the card as before (#4224)", async () => {
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  open(undefined, { refusing: "quickfire" })
  fireEvent.click(choice(/^A ?300/))
  const before = document.body.textContent
  fireEvent.click(takeButton())
  await flush(3_000)
  fireEvent.click(takeButton())
  await flush(100)
  expect(heldTakes.getSnapshot().get("quickfire")).toMatchObject({
    held: 1,
    why: "full",
  })
  expect(document.body.textContent).toBe(before)
  expect(takeButton()).toHaveProperty("disabled", false)
  letHeldGo("quickfire")
})

it("says which pick a reason was said for, though the pick changes", async () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  expect(screen.queryByText(WORDS.saidFor("A"))).toBeNull()
  await flush(1_000)
  fireEvent.click(takeButton())
  await flush(3_000)
  fireEvent.click(takeButton())
  await flush(1_000)
  expect(screen.getByText(WORDS.saidFor("A"))).toBeTruthy()
  fireEvent.click(choice(/^B ?done/))
  expect(choice(/^B ?done/).getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByText(WORDS.saidFor("A"))).toBeTruthy()
})

it("shows on each card what home says of its own reason, once it says more too", async () => {
  const answers = new Map<string, HeardAnswer>()
  const desk = open(undefined, {
    hear: (take) => Promise.resolve(answers.get(take) ?? { kind: "notYet" }),
  })
  const sayOne = async (card: string): Promise<string> => {
    fireEvent.click(takeButton())
    await flush(3_000)
    fireEvent.click(takeButton())
    await flush(1_000)
    const take = desk
      .listed()
      .find(({ line }) => line === `${TYPESCRIPT.id}:${card}`)
    if (take === undefined) throw new Error("nothing was kept")
    return take.id
  }
  fireEvent.click(choice(/^A ?300/))
  expect(screen.queryByText(WORDS.heard)).toBeNull()
  const first = await sayOne("q1")
  expect(screen.getByText("Home has no words for it yet.")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(choice(/^A ?satisfies/))
  const second = await sayOne("q2")
  answers.set(first, { kind: "heard", text: "It never waits." })
  answers.set(second, { kind: "heard", text: "" })
  // Asked again by the page's minute clock.
  await flush(60_000)
  expect(screen.getByText("Home heard no words in it.")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: /previous/i }))
  await flush()
  expect(screen.getByText("It never waits.")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  expect(screen.getByText("Home heard no words in it.")).toBeTruthy()
  expect(screen.queryByText("It never waits.")).toBeNull()
  // One home deleted has nothing more to say.
  act(() => {
    desk.home.deleted(second)
    desk.phone.recount()
  })
  expect(screen.queryByText(WORDS.heard)).toBeNull()
})

it("ends a round in a page to look back on it, kept as the whole set's, with what came of it", async () => {
  let came: CameAnswer = { kind: "notHeld" }
  const asked = vi.fn<(take: string) => void>()
  const desk = open(undefined, {
    hear: () => Promise.resolve({ kind: "heard", text: "Explain satisfies." }),
    came: (take) => {
      asked(take)
      return Promise.resolve(came)
    },
  })
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  expect(screen.queryByText(WORDS.reflect)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  // Offered though no card was picked, and it says nothing of home yet.
  expect(screen.getByText(WORDS.reflect)).toBeTruthy()
  expect(screen.queryByText(WORDS.came)).toBeNull()
  expect(screen.getByRole("button", { name: /next/i })).toHaveProperty(
    "disabled",
    true
  )
  fireEvent.click(takeButton())
  await flush(3_000)
  fireEvent.click(takeButton())
  await flush(1_000)
  const take = desk.listed()[0]
  expect(take.line).toBe(`${TYPESCRIPT.id}:reflection`)
  expect(screen.getByText("Explain satisfies.")).toBeTruthy()
  expect(screen.getByText(WORDS.cameWords(came))).toBeTruthy()
  came = { kind: "listed", came: null }
  await flush(60_000)
  expect(screen.getByText(WORDS.cameWords(came))).toBeTruthy()
  // Listed as waiting, it is asked for again within the hour and not each minute.
  const before = asked.mock.calls.length
  await flush(30 * 60_000)
  expect(asked).toHaveBeenCalledTimes(before)
  came = {
    kind: "listed",
    came: {
      at: "2027-01-14T10:20:00Z",
      outcome: "written",
      page: { title: "What satisfies keeps", covers: "satisfies" },
    },
  }
  await flush(31 * 60_000)
  expect(screen.getByText(/What satisfies keeps/)).toBeTruthy()
  // Never written over, so never asked for again.
  const answered = asked.mock.calls.length
  await flush(2 * 3_600_000)
  expect(asked).toHaveBeenCalledTimes(answered)
  expect(new Set(asked.mock.calls.flat())).toEqual(new Set([take.id]))
})

it("asks a round from before January 4 to look back on nothing", () => {
  vi.setSystemTime(Date.parse("2026-12-30T18:00:00Z"))
  open(undefined, {
    also: [
      {
        ...REACT,
        id: "2026-w53-nextjs",
        topic: "nextjs",
        opens: "2026-12-28T00:00:00-08:00",
        due: "2027-01-03T23:59:00-08:00",
        cards: REACT.cards.map((card) => ({ ...card, subject: "nextjs" })),
      },
    ],
    opens: /^Next/,
  })
  expect(screen.getByText(/keeps a value/)).toBeTruthy()
  expect(screen.queryByText(WORDS.reflect)).toBeNull()
  // Its one card is its last page: the deck turns to nothing after it.
  const next = screen.queryByRole("button", { name: /next/i })
  if (next !== null) fireEvent.click(next)
  expect(screen.queryByText(WORDS.reflect)).toBeNull()
})

it("keeps the look back said before when it is said again, and one under way as the page is left", async () => {
  const desk = open()
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  const say = async (): Promise<void> => {
    fireEvent.click(takeButton())
    await flush(3_000)
  }
  await say()
  fireEvent.click(takeButton())
  await flush(1_000)
  // Said for the round, so for no pick.
  expect(screen.queryByText(/^Said when your pick/)).toBeNull()
  await say()
  act(() => systemBack())
  await flush(1_000)
  const kept = desk.listed()
  expect(kept.map(({ line }) => line)).toContain(`${TYPESCRIPT.id}:reflection`)
  expect(new Set(kept.map(({ line }) => line)).size).toBe(1)
  // Both are kept, the later one in the first's place.
  const inOrder = kept.sort((a, b) => a.takenAt - b.takenAt)
  expect(inOrder.map(({ standing }) => standing)).toEqual([
    "earlier",
    undefined,
  ])
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  expect(takeButton()).toHaveProperty("disabled", false)
})

it("opens a set part-way through on its first card not picked", () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  expect(screen.getByText(/checks an object/)).toBeTruthy()
})

it("puts a round once answered below the others, and says when new cards are written", () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  const sets = (): Array<string> =>
    screen.getAllByRole("button").map(({ textContent }) => textContent)
  // One card picked is not a round answered.
  expect(sets()[0]).toMatch(/^TypeScript/)
  expect(screen.queryByText(WORDS.answered)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  fireEvent.click(choice(/^A ?satisfies/))
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  expect(sets()).toEqual([
    expect.stringMatching(/^React/),
    `TypeScript${WORDS.next("typescript")}`,
  ])
  expect(screen.getByText(WORDS.answered)).toBeTruthy()
})

it("lists a later round by its number, and only the newest says new cards come", () => {
  const later = { ...REACT, id: `${REACT.id}-2` }
  open(undefined, { also: [later] })
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  for (const name of [/^React(?!,)/, /^React, round 2/]) {
    fireEvent.click(screen.getByRole("button", { name }))
    fireEvent.click(choice(/^B ?useRef/))
    fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  }
  expect(screen.getAllByText(WORDS.next("react"))).toHaveLength(1)
  expect(
    screen.getByRole("button", { name: /^React, round 2/ }).textContent
  ).toContain(WORDS.next("react"))
})

it("tells which set is on screen once as it opens, and none as it is left", async () => {
  onScreen.mockClear()
  open()
  fireEvent.click(choice(/^A ?300/))
  await flush(130_000)
  expect(onScreen.mock.calls).toEqual([[TYPESCRIPT.id]])
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  expect(onScreen.mock.calls).toEqual([[TYPESCRIPT.id], [null]])
})

it("says in words that it keeps no more reasons until home has some", async () => {
  open({ max: 1, maxMs: 60_000 })
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(takeButton())
  await flush(3_000)
  fireEvent.click(takeButton())
  await flush()
  expect(screen.getByText(WORDS.noRoom.untilHome)).toBeTruthy()
})

it("says a copy landed once, and not again on coming back to its card", async () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: WORDS.copy }))
  await flush()
  expect(screen.getByText(WORDS.copied)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(screen.getByRole("button", { name: /previous/i }))
  expect(screen.getByText(/forEach respect/)).toBeTruthy()
  expect(screen.queryByText(WORDS.copied)).toBeNull()
})

it("says nothing of an old copy on coming back by the phone's own Back", async () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: /next/i }))
  fireEvent.click(choice(/^A ?satisfies/))
  fireEvent.click(screen.getByRole("button", { name: /previous/i }))
  fireEvent.click(screen.getByRole("button", { name: WORDS.copy }))
  await flush()
  expect(screen.getByText(WORDS.copied)).toBeTruthy()
  act(() => systemBack())
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  expect(screen.getByText(/forEach respect/)).toBeTruthy()
  expect(screen.queryByText(WORDS.copied)).toBeNull()
})

it("says each time this phone can't keep a pick", () => {
  open(undefined, { keeps: false })
  fireEvent.click(choice(/^A ?300/))
  expect(screen.getByText(WORDS.notKept)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: /dismiss|close/i }))
  expect(screen.queryByText(WORDS.notKept)).toBeNull()
  fireEvent.click(choice(/^A ?300/))
  expect(screen.getByText(WORDS.notKept)).toBeTruthy()
})

it("leaves a copy the phone refused on the card, to select", async () => {
  open(undefined, { write: () => Promise.reject(new Error("no")) })
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: WORDS.copy }))
  await flush()
  expect(screen.getByText(WORDS.copyFailed)).toBeTruthy()
  expect(screen.getByText(/I picked A: 300/)).toBeTruthy()
})

it("closes a set as its week ends, and keeps the reason being said", async () => {
  vi.setSystemTime(Date.parse("2027-01-18T07:58:10Z"))
  const desk = open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(takeButton())
  await flush(2_000)
  // Past 23:59 on Sunday, the owner's time, by the page's minute clock.
  heard.pairing = { kind: "paired", id: "p" }
  await flush(115_000)
  expect(screen.queryByText(/forEach respect/)).toBeNull()
  expect(
    screen.getByText(WORDS.none({ kind: "unasked" }, new Date()))
  ).toBeTruthy()
  expect(desk.listed().map(({ line }) => line)).toEqual([`${TYPESCRIPT.id}:q1`])
})
