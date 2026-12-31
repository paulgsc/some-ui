/**
 * @vitest-environment jsdom
 *
 * The Readings page (RR46, #4684): each command copies exactly as shown, a
 * refused copy leaves it to be selected, and Rust Rounds' week offers one only
 * while home says the owner's desk is paired. A page marked read leaves the list
 * and can come back; while home doesn't say what was read, every one is listed.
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

/** Home: what it says of the desk, in turn, and the marks it keeps. */
const home = vi.hoisted(
  (): {
    desk: Array<unknown>
    read: Array<string>
    /** How it answers a read, then a mark; `lost` keeps the mark unsaid. */
    reads: "ok" | "none-here" | "fails"
    marks: "ok" | "lost" | "fails"
  } => ({ desk: [], read: [], reads: "ok", marks: "ok" })
)

vi.mock("@/lib/file-host-config/client", async (original) => ({
  ...(await original<object>()),
  createFileHostTransport:
    () =>
    (route: string, init?: RequestInit): Promise<Response> => {
      if (init?.method !== "PUT") {
        if (home.reads === "none-here")
          return Promise.resolve(Response.json({}, { status: 404 }))
        return home.reads === "ok"
          ? Promise.resolve(
              Response.json({ read: home.read.map((name) => ({ name })) })
            )
          : Promise.reject(new Error("offline"))
      }
      if (home.marks === "fails") return Promise.reject(new Error("offline"))
      const name = route.replace("/readings/", "")
      const read = init.body === JSON.stringify({ read: true })
      home.read = home.read.filter((other) => other !== name)
      if (read) home.read.push(name)
      return home.marks === "lost"
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(Response.json({ change: "added", read }))
    },
}))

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
  await screen.findAllByRole("listitem")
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
  Object.assign(home, { read: [], reads: "ok", marks: "ok" })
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

const QUICKFIRE = "Quickfire's wait, derived from the code"
const press = (label: string): void => {
  fireEvent.click(
    screen.getByRole("button", { name: `${label}: ${QUICKFIRE}`, hidden: true })
  )
}
const listsIt = (): boolean =>
  screen.queryByRole("heading", { name: QUICKFIRE }) !== null

it.each(["ok", "lost"] as const)(
  "a page marked read leaves the list, and comes back unread (answer %s)",
  async (marks) => {
    home.marks = marks
    await open({ kind: "unpaired" })
    press(READINGS_WORDS.markRead)
    expect(await screen.findByText(READINGS_WORDS.said.read)).toBeTruthy()
    // Its button went with its row: a keyboard is at the page's heading.
    expect(document.activeElement?.textContent).toBe(READINGS_WORDS.title)
    expect(listsIt()).toBe(false)
    expect(home.read).toEqual(["quickfire"])
    press(READINGS_WORDS.markUnread)
    expect(await screen.findByText(READINGS_WORDS.said.unread)).toBeTruthy()
    expect(listsIt()).toBe(true)
    expect(home.read).toEqual([])
  }
)

it("says a mark home didn't take, and leaves the page where it was", async () => {
  home.marks = "fails"
  await open({ kind: "unpaired" })
  press(READINGS_WORDS.markRead)
  expect(await screen.findByText(READINGS_WORDS.said.notMarked)).toBeTruthy()
  expect(listsIt()).toBe(true)
})

it("never says a mark failed when home didn't say, and says nothing of it once asked again", async () => {
  await open({ kind: "unpaired" })
  home.marks = "lost"
  home.reads = "fails"
  press(READINGS_WORDS.markRead)
  expect(await screen.findByText(READINGS_WORDS.said.unsure)).toBeTruthy()
  home.reads = "ok"
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await waitFor(() => expect(listsIt()).toBe(false))
  expect(screen.queryByText(READINGS_WORDS.said.unsure)).toBeNull()
})

it("lists every page, with no mark, while home doesn't say what was read", async () => {
  home.read = ["quickfire"]
  home.reads = "fails"
  await open({ kind: "unpaired" })
  expect(listsIt()).toBe(true)
  expect(screen.queryByRole("button", { name: /Mark as/ })).toBeNull()
  home.reads = "ok"
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await waitFor(() => expect(listsIt()).toBe(false))
})

it("offers no mark on a home from before them, or on the week", async () => {
  home.reads = "none-here"
  await open({ kind: "unpaired" })
  expect(screen.queryByRole("button", { name: /Mark as/ })).toBeNull()
  expect(screen.queryByText(READINGS_WORDS.marksUnread)).toBeNull()
  cleanup()
  home.reads = "ok"
  await open({ kind: "unpaired" })
  expect(screen.getAllByRole("button", { name: /Mark as/ })).toHaveLength(
    READINGS.length - 1
  )
})
