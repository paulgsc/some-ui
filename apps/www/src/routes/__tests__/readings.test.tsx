/**
 * @vitest-environment jsdom
 *
 * The Readings page (RR46, #4684): each command copies exactly as shown, a
 * refused copy leaves it to be selected, and Rust Rounds' week offers one only
 * while home says the owner's desk is paired. A page marked read leaves the list
 * and can come back; while home doesn't say what was read, every one is listed.
 */
import { withQueryClient } from "@/test-support/query-client"
import { withReadableLink } from "@/test-support/router-stubs"
import { onlineManager, QueryClient } from "@tanstack/react-query"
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

import { queryClient } from "@/providers/tanstack-query"
import { Route as OneRoute } from "@/routes/_dashboard/_lan/readings/$name"
import { Route } from "@/routes/_dashboard/_lan/readings/index"
import type { DeskSeen } from "@/lib/auth/desk/runtime"
import { dayAndTime } from "@/lib/format"
import { READINGS, READINGS_WORDS } from "@/lib/readings"
import { askedReadingQuery } from "@/lib/readings/queries"
import { ReadingPage } from "@/components/readings/page"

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
    /** What was said in Quickfire, whole; null on a home from before it. */
    asked: Array<Record<string, unknown>> | null
    asks: "ok" | "fails" | "waits"
  } => ({
    desk: [],
    read: [],
    saved: [],
    reads: "ok",
    marks: "ok",
    asked: [],
    asks: "ok",
  })
)

vi.mock("@/lib/file-host-config/client", async (original) => ({
  ...(await original<object>()),
  createFileHostTransport:
    () =>
    (route: string, init?: RequestInit): Promise<Response> => {
      if (route.startsWith("/readings/asked")) {
        if (home.asks === "fails") return Promise.reject(new Error("offline"))
        if (home.asks === "waits") return new Promise(() => undefined)
        const note = route.split("/").at(3)
        const found =
          note === undefined
            ? home.asked && { asked: home.asked }
            : home.asked?.find((each) => each["note"] === note)?.["answer"]
        return Promise.resolve(
          found
            ? Response.json(found)
            : // One from before it has the list's path as a name to mark.
              Response.json({}, { status: note === undefined ? 405 : 404 })
        )
      }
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

vi.mock("@tanstack/react-router", async (original) =>
  withReadableLink(await original())
)

vi.mock("@/lib/auth/desk/home", () => ({
  homeDesk: (): object => ({
    read: () => Promise.resolve(home.desk.shift()),
  }),
}))

async function open(
  desk: DeskSeen | ReadonlyArray<DeskSeen>,
  client?: QueryClient
): Promise<void> {
  home.desk = [desk].flat()
  const Page = Route.options.component
  if (!Page) throw new Error("the page has no component")
  await act(async () => {
    render(withQueryClient(<Page />, client))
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
  Object.assign(home, {
    read: [],
    saved: [],
    reads: "ok",
    marks: "ok",
    asked: [],
    asks: "ok",
  })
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
  await open([{ kind: "unread" }, { kind: "paired", expiresAt: 1 }])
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

const AT = "2027-01-06T10:20:00Z"
const BLOCKS = [
  { kind: "heading", text: "Capture by `ref`" },
  { kind: "text", text: "`move` says how it is taken in." },
  { kind: "item", text: "It borrows by default." },
  { kind: "definition", term: "Closure", text: "A value one can call." },
  { kind: "law", text: "Fn ⊆ FnMut ⊆ FnOnce." },
  {
    kind: "code",
    language: "rust",
    text: "fn main() {}",
    outcome: "compile-error",
    output: "E0382: use of moved value",
  },
  {
    kind: "code",
    language: "typescript",
    text: "const quiet = 1",
    outcome: "prints",
    output: "",
  },
  {
    kind: "source",
    url: "https://doc.rust-lang.org/reference/types/closure.html",
    version: "1.92",
    says: "Closure types all implement FnOnce.",
  },
]
/** One thing said, with its answer whole; the list reads what it needs of it. */
const said = (note: string, came: object | null): Record<string, unknown> => ({
  note,
  ref: "2027-w01-rust:reflection",
  saidAt: "2027-01-05T18:00:00Z",
  answer: came && {
    schema: "some-ui.reading/1",
    note,
    ref: "2027-w01-rust:reflection",
    at: AT,
    ...came,
  },
})
const WRITTEN = said("n1", {
  outcome: "written",
  about: "Closures in Rust",
  page: { title: "Closures", covers: "What one holds.", blocks: BLOCKS },
})

it("lists a reading asked for first, opened here with no desk, and says what became of the rest", async () => {
  home.asked = [
    said("n2", null),
    WRITTEN,
    said("n3", { outcome: "refused", about: "C++", why: "It isn't covered." }),
    said("n4", { outcome: "none" }),
  ]
  await open({ kind: "unpaired" })
  expect(await screen.findByText("Closures")).toBeTruthy()
  const opens = within(card(0)).getByLabelText(
    `${READINGS_WORDS.read}: Closures`
  )
  expect(opens.getAttribute("to")).toBe("/readings/$name")
  expect(opens.getAttribute("params")).toBe('{"name":"n1"}')
  expect(card(0).querySelector("code")).toBeNull()
  expect(screen.getByText(READINGS_WORDS.waits)).toBeTruthy()
  const when = READINGS_WORDS.saidOn(
    dayAndTime(Date.parse("2027-01-05T18:00:00Z"))
  )
  // Each of the three with no reading, by when it was said.
  expect(screen.getAllByText(when)).toHaveLength(3)
  expect(
    screen.getByText("C++: no reading was made. It isn't covered.")
  ).toBeTruthy()
  expect(screen.getByText(READINGS_WORDS.noneAsked)).toBeTruthy()
  // Past weeks aren't in the list, and it says so.
  expect(screen.getByText(READINGS_WORDS.leftOut)).toBeTruthy()

  pressOn(READINGS_WORDS.markRead, "Closures")
  expect(await screen.findByText(READINGS_WORDS.said.read)).toBeTruthy()
  expect(home.read).toEqual(["n1"])
  const past = screen.getByText(READINGS_WORDS.alreadyRead).closest("details")
  if (past === null) throw new Error("no list of those read")
  expect(
    within(past).getByLabelText(`${READINGS_WORDS.read}: Closures`)
  ).toBeTruthy()
})

it("shows one it can't read as such, and spoils no other by it", async () => {
  home.asked = [said("n9", { outcome: "sung" }), WRITTEN]
  await open({ kind: "unpaired" })
  expect(await screen.findByText("Closures")).toBeTruthy()
  expect(screen.getByText(READINGS_WORDS.unknown)).toBeTruthy()
})

it("shows only what asked for nothing when that is all there is", async () => {
  home.asked = [said("n4", { outcome: "none" })]
  await open({ kind: "unpaired" })
  expect(await screen.findByText(READINGS_WORDS.noneAsked)).toBeTruthy()
  expect(screen.getByText(READINGS_WORDS.noneAskedHint)).toBeTruthy()
})

/** A fresh client with the app's own defaults, which ask nothing again as a page opens. */
const appClient = (): QueryClient =>
  new QueryClient({ defaultOptions: queryClient.getDefaultOptions() })

it("asks again each time the page opens, and says when home didn't answer that", async () => {
  const client = appClient()
  home.asked = [said("n1", null)]
  await open({ kind: "unpaired" }, client)
  expect(await screen.findByText(READINGS_WORDS.waits)).toBeTruthy()
  cleanup()
  home.asked = [WRITTEN]
  await open({ kind: "unpaired" }, client)
  expect(await screen.findByText("Closures")).toBeTruthy()
  cleanup()
  home.asks = "fails"
  await open({ kind: "unpaired" }, client)
  expect(await screen.findByText(READINGS_WORDS.askedStale)).toBeTruthy()
  expect(screen.getByText("Closures")).toBeTruthy()
  home.asks = "ok"
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await waitFor(() =>
    expect(screen.queryByText(READINGS_WORDS.askedStale)).toBeNull()
  )
})

it("lists nothing until home answers, so no card moves under a finger", async () => {
  home.asks = "waits"
  const Page = Route.options.component
  if (!Page) throw new Error("the page has no component")
  render(withQueryClient(<Page />))
  // The marks have answered by the time the week's line has.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
  expect(screen.queryAllByRole("listitem")).toEqual([])
})

it("lists the readings on the computer at once while offline", async () => {
  onlineManager.setOnline(false)
  try {
    home.asks = "fails"
    await open({ kind: "unpaired" })
    expect(screen.getByText(READINGS_WORDS.askedUnread)).toBeTruthy()
  } finally {
    onlineManager.setOnline(true)
  }
})

it("opens the reading its address names", async () => {
  home.asked = [WRITTEN]
  vi.spyOn(OneRoute, "useParams").mockReturnValue({ name: "n1" })
  const Page = OneRoute.options.component
  if (!Page) throw new Error("the page has no component")
  render(withQueryClient(<Page />))
  expect(await screen.findByText("Closures")).toBeTruthy()
})

it("asks again for a reading that wasn't there, and never for one that was", async () => {
  const client = appClient()
  home.asked = [said("n1", { outcome: "none" })]
  const openOne = async (shows: string): Promise<void> => {
    render(withQueryClient(<ReadingPage name="n1" />, client))
    expect(await screen.findByText(shows)).toBeTruthy()
    cleanup()
  }
  await openOne(READINGS_WORDS.gone)
  home.asked = [WRITTEN]
  await openOne("Closures")
  const { queryKey } = askedReadingQuery("n1")
  const at = client.getQueryState(queryKey)?.dataUpdatedAt
  home.asks = "fails"
  await openOne("Closures")
  expect(client.getQueryState(queryKey)).toMatchObject({
    dataUpdatedAt: at,
    fetchStatus: "idle",
    status: "success",
  })
})

it("says when home doesn't tell what was asked for, and asks again", async () => {
  home.asks = "fails"
  home.asked = [WRITTEN]
  await open({ kind: "unpaired" })
  expect(await screen.findByText(READINGS_WORDS.askedUnread)).toBeTruthy()
  home.asks = "ok"
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("Closures")).toBeTruthy()
  expect(screen.queryByText(READINGS_WORDS.askedUnread)).toBeNull()
})

it("lists the others as before on a home from before readings were asked for", async () => {
  home.asked = null
  await open({ kind: "unpaired" })
  expect(screen.queryByText(READINGS_WORDS.askedUnread)).toBeNull()
  expect(screen.queryByText(READINGS_WORDS.asked)).toBeNull()
  expect(screen.getAllByRole("listitem")).toHaveLength(READINGS.length)
})

it("draws a reading whole, each program with what it did and each quote with its page", async () => {
  home.asked = [WRITTEN, said("n4", { outcome: "none" })]
  render(withQueryClient(<ReadingPage name="n1" />))
  expect(await screen.findByRole("heading", { name: "Closures" })).toBeTruthy()
  expect(screen.getByRole("heading", { name: "Capture by ref" })).toBeTruthy()
  expect(screen.getByText("move").tagName).toBe("CODE")
  expect(screen.getByText("What one holds.")).toBeTruthy()
  for (const text of [
    "Closure. A value one can call.",
    "fn main() {}",
    "const quiet = 1",
  ])
    expect(document.body.textContent).toContain(text)
  expect(screen.queryByText(READINGS_WORDS.outcomes.prints)).toBeNull()
  expect(screen.getByText(READINGS_WORDS.back).getAttribute("to")).toBe(
    "/readings"
  )
  for (const text of [
    "It borrows by default.",
    READINGS_WORDS.silent,
    "Fn ⊆ FnMut ⊆ FnOnce.",
    READINGS_WORDS.outcomes["compile-error"],
    "E0382: use of moved value",
    "Closure types all implement FnOnce.",
  ])
    expect(screen.getByText(text)).toBeTruthy()
  expect(
    screen
      .getByRole("link", { name: READINGS_WORDS.from("1.92") })
      .getAttribute("href")
  ).toBe("https://doc.rust-lang.org/reference/types/closure.html")
})

it.each(["n4", "n9"])("says there is no reading at %s", async (name) => {
  home.asked = [said("n4", { outcome: "none" })]
  render(withQueryClient(<ReadingPage name={name} />))
  expect(await screen.findByText(READINGS_WORDS.gone)).toBeTruthy()
})

it("says when home didn't answer for a reading, and asks again", async () => {
  home.asks = "fails"
  home.asked = [WRITTEN]
  render(withQueryClient(<ReadingPage name="n1" />))
  expect(await screen.findByText(READINGS_WORDS.away)).toBeTruthy()
  home.asks = "ok"
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("Closures")).toBeTruthy()
})

it("says a reading it can't show is one, not that home didn't answer", async () => {
  home.asked = [
    said("n1", {
      outcome: "written",
      about: "Closures",
      page: { title: "C", covers: "c", blocks: [{ kind: "film" }] },
    }),
  ]
  render(withQueryClient(<ReadingPage name="n1" />))
  expect(await screen.findByText(READINGS_WORDS.unreadable)).toBeTruthy()
})
