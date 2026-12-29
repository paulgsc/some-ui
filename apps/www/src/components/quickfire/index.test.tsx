/**
 * @vitest-environment jsdom
 *
 * Quickfire's screen on the simulated microphone: choose, then say why, and
 * nothing that says whether the choice was right.
 */
import { useState } from "react"
import type { JSX } from "react"
import { inMemoryStorage } from "@some-ui/core-utils"
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, takeButton } from "@some-ui/voice-capture/testing"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { NOW, REACT, TYPESCRIPT } from "@/lib/quickfire/__tests__/fixture"
import { createQuickfire } from "@/lib/quickfire/runtime"
import { quickfireStore } from "@/lib/quickfire/store"
import { QUICKFIRE_WORDS as WORDS } from "@/lib/quickfire/words"
import { patternPort } from "@/lib/takes-desk"
import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"
import { testDesk } from "@/lib/takes-desk/__tests__/desk"

import { QuickfireScreen } from "."

beforeEach(() => {
  vi.useFakeTimers()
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

function open(limits = { max: 60, maxMs: 60_000 }): TestDesk {
  const mic = simulatedMicrophone({ now: Date.now })
  const desk = testDesk(mic, microphoneOwner(), limits)
  const store = quickfireStore(inMemoryStorage())
  store.hold(TYPESCRIPT)
  store.hold(REACT)
  const quickfire = createQuickfire({
    store,
    write: () => Promise.resolve(),
    now: () => NOW,
  })
  const takes = patternPort({ phone: () => desk.phone })
  const Phone = (): JSX.Element => {
    const [set, setSet] = useState<string | null>(null)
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
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  return desk
}

const choice = (name: RegExp): HTMLElement =>
  screen.getByRole("button", { name })

it("asks why only once something is picked, and looks the same whichever it is", () => {
  open()
  expect(screen.queryByText(WORDS.sayWhy)).toBeNull()
  const looks = [/^A ?300/, /^B ?done/, /^C ?100/, /^D ?done/].map((name) => {
    fireEvent.click(choice(name))
    expect(choice(name).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByText(WORDS.told)).toBeTruthy()
    const picked = choice(name).className
    const others = screen
      .getAllByRole("button", { pressed: false })
      .map((button) => button.className)
    return { picked, others }
  })
  expect(new Set(looks.map((each) => JSON.stringify(each))).size).toBe(1)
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

it("opens a set part-way through on its first card not picked", () => {
  open()
  fireEvent.click(choice(/^A ?300/))
  fireEvent.click(screen.getByRole("button", { name: WORDS.back }))
  fireEvent.click(screen.getByRole("button", { name: /^TypeScript/ }))
  expect(screen.getByText(/checks an object/)).toBeTruthy()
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
