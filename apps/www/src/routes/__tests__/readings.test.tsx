/**
 * @vitest-environment jsdom
 *
 * The Readings page (RR46, #4684): each command copies exactly as shown, a
 * refused copy leaves it to be selected, and Rust Rounds' week offers one only
 * while home says the owner's desk is paired.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { Route } from "@/routes/_dashboard/_lan/readings"
import type { DeskSeen } from "@/lib/auth/desk/runtime"
import { READINGS, READINGS_WORDS } from "@/lib/readings"

const home = vi.hoisted((): { desk: Array<unknown> } => ({ desk: [] }))

vi.mock("@/lib/auth/desk/home", () => ({
  homeDesk: (): object => ({
    read: () => Promise.resolve(home.desk.shift()),
  }),
}))

async function open(...desk: ReadonlyArray<DeskSeen>): Promise<void> {
  home.desk = [...desk]
  const Page = Route.options.component
  if (!Page) throw new Error("the page has no component")
  await act(async () => {
    render(<Page />)
    await Promise.resolve()
  })
}

const card = (at: number): HTMLElement => {
  const found = screen.getAllByRole("listitem").at(at)
  if (!found) throw new Error("no such card")
  return found
}

const clipboard = (writeText: (text: string) => Promise<void>): void => {
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("copies each command exactly as it is shown, and says so", async () => {
  const copied: Array<string> = []
  clipboard((text) => {
    copied.push(text)
    return Promise.resolve()
  })
  await open({ kind: "paired", expiresAt: 1 })
  for (let at = 0; at < READINGS.length; at += 1) {
    const shown = card(at).querySelector("code")?.textContent
    fireEvent.click(within(card(at)).getByRole("button", { name: "Copy" }))
    await waitFor(() => expect(copied).toHaveLength(at + 1))
    expect(copied.at(at)).toBe(shown)
    expect(shown).toMatch(/\breading (quickfire|desk|week)\b/)
  }
  expect((await screen.findAllByText(READINGS_WORDS.copied)).length).toBe(
    READINGS.length
  )
})

it("keeps the command there to select when the clipboard refuses it", async () => {
  clipboard(() => Promise.reject(new DOMException("no", "NotAllowedError")))
  await open({ kind: "unpaired" })
  fireEvent.click(within(card(0)).getByRole("button", { name: "Copy" }))
  expect(await screen.findByText(/Select the text instead/)).toBeTruthy()
  expect(card(0).querySelector("code")?.className).toContain("select-all")
  expect(screen.queryByText(READINGS_WORDS.copied)).toBeNull()
})

it("offers no command for the week while no desk is paired", async () => {
  await open({ kind: "unpaired" })
  expect(screen.getByText(READINGS_WORDS.noDesk)).toBeTruthy()
  expect(screen.queryByText("reading week")).toBeNull()
})

it("asks home again about the desk when it didn't say", async () => {
  await open({ kind: "unread" }, { kind: "paired", expiresAt: 1 })
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("reading week")).toBeTruthy()
})
