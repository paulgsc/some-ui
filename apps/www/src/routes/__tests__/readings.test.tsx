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
    /** Null on a home from before it kept which pages are saved. */
    saved: Array<string> | null
    /** How it answers a read, then a mark; `lost` keeps the mark unsaid. */
    reads: "ok" | "none-here" | "fails"
    marks: "ok" | "lost" | "fails"
  } => ({ desk: [], read: [], saved: [], reads: "ok", marks: "ok" })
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
              Response.json({
                read: home.read.map((name) => ({ name })),
                saved: home.saved?.map((name) => ({ name })),
              })
            )
          : Promise.reject(new Error("offline"))
      }
      if (home.marks === "fails") return Promise.reject(new Error("offline"))
      const name = route.replace("/readings/", "")
      const kind = init.body?.toString().includes("saved") ? "saved" : "read"
      const isOn = init.body === JSON.stringify({ [kind]: true })
      const others = (home[kind] ?? []).filter((other) => other !== name)
      home[kind] = isOn ? [...others, name] : others
      return home.marks === "lost"
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(Response.json({ change: "added", [kind]: isOn }))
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

/** A reading's card: the list's own items, not a step's. */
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
  Object.assign(home, { read: [], saved: [], reads: "ok", marks: "ok" })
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
    expect(shown).toMatch(/^reading /)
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
/** As a keyboard presses it: focused, so losing the button loses the focus. */
const pressOn = (label: string, title: string): void => {
  const button = screen.getByRole("button", {
    name: `${label}: ${title}`,
    hidden: true,
  })
  button.focus()
  fireEvent.click(button)
}
const press = (label: string): void => pressOn(label, QUICKFIRE)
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

const DESK_PAGE = "Your desk and home: what would run"
const SAVES = /^reading get desk /
const pressDesk = (label: string): void => pressOn(label, DESK_PAGE)

it("shows a page's commands one step at a time, and only the open one once it is saved", async () => {
  clipboard(() => Promise.resolve())
  await open({ kind: "unpaired" })
  const within1 = within(card(1))
  expect(within1.getByText("Step 1 of 2")).toBeTruthy()
  expect(within1.getByText(SAVES)).toBeTruthy()
  // The second is named, and folded until it is asked for.
  expect(within1.queryByText("reading desk")).toBeNull()
  // Copying a command says nothing of what was done with it.
  fireEvent.click(within1.getByRole("button", { name: "Copy" }))
  await screen.findByText(READINGS_WORDS.copied)
  expect(home.saved).toEqual([])
  expect(within1.getByText(SAVES)).toBeTruthy()

  pressDesk(READINGS_WORDS.isSaved)
  expect(await screen.findByText(READINGS_WORDS.said.saved)).toBeTruthy()
  expect(home.saved).toEqual(["desk"])
  expect(document.activeElement?.textContent).toBe(READINGS_WORDS.title)
  expect(screen.queryByText(/^Step/)).toBeNull()
  expect(screen.queryByText(SAVES)).toBeNull()
  expect(screen.getByText("reading desk")).toBeTruthy()

  pressDesk(READINGS_WORDS.notSaved)
  expect(await screen.findByText(READINGS_WORDS.said.unsaved)).toBeTruthy()
  expect(home.saved).toEqual([])
  expect(screen.getByText(SAVES)).toBeTruthy()
})

it("shows one already read with the command that opens it, never the step that saves it", async () => {
  home.read = ["desk"]
  await open({ kind: "unpaired" })
  expect(screen.getByText("reading desk")).toBeTruthy()
  expect(screen.queryByText(SAVES)).toBeNull()
})

it("knows a page was kept as saved though the answer was lost", async () => {
  home.marks = "lost"
  await open({ kind: "unpaired" })
  pressDesk(READINGS_WORDS.isSaved)
  expect(await screen.findByText(READINGS_WORDS.said.saved)).toBeTruthy()
  expect(screen.queryByText(SAVES)).toBeNull()
})

it("says it is unsure of a page kept as saved when home doesn't say", async () => {
  await open({ kind: "unpaired" })
  home.marks = "lost"
  home.reads = "fails"
  pressDesk(READINGS_WORDS.isSaved)
  expect(await screen.findByText(READINGS_WORDS.said.unsure)).toBeTruthy()
  // Both steps stay until home does.
  expect(screen.getByText(SAVES)).toBeTruthy()
})

it("gives no command to open a page until it is saved, except where home can't keep that", async () => {
  const second = (): void => {
    fireEvent.click(screen.getByRole("button", { name: /Step 2 of 2/ }))
  }
  await open({ kind: "unpaired" })
  second()
  expect(await screen.findByText(READINGS_WORDS.notYet)).toBeTruthy()
  expect(screen.queryByText("reading desk")).toBeNull()
  expect(within(card(1)).queryByRole("button", { name: "Copy" })).toBeNull()
  cleanup()
  home.saved = null
  await open({ kind: "unpaired" })
  second()
  expect(await screen.findByText("reading desk")).toBeTruthy()
  // It says what running it too early does.
  expect(screen.getByText(/Save the page first/)).toBeTruthy()
})

it("offers no \u201cIt's saved\u201d on a home that can't keep it", async () => {
  home.saved = null
  await open({ kind: "unpaired" })
  expect(screen.getByText(SAVES)).toBeTruthy()
  expect(
    screen.queryByRole("button", { name: new RegExp(READINGS_WORDS.isSaved) })
  ).toBeNull()
  expect(screen.getAllByRole("button", { name: /Mark as read/ })).toHaveLength(
    READINGS.length - 1
  )
})
