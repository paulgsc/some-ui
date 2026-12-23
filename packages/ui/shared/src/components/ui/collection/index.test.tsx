/**
 * What `Collection` owns that jsdom can see: the kind's orders and filters as
 * chips, selection by a tap on the row, a many-ready act run on what it
 * applies to and said in one notice, the wait said while it runs, the delete
 * path opened on the selection, and each record's edges: its preview, its
 * own acts, the page it opens as a card link, and what it belongs to.
 */
import type { JSX, ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { CollectionKind } from "../../../lib/collection"
import { declareKind } from "../../../lib/collection"
import { COLLECTION_WORDS } from "../../../lib/collection/words"

import type { FromHome } from "."
import { Collection } from "."

const W = COLLECTION_WORDS

afterEach(cleanup)

type Rec = { id: string; at: number; refused: boolean }

const KIND = declareKind<Rec>()({
  id: (r) => r.id,
  name: (r) => `take ${r.id}`,
  orders: {
    newest: { label: "Newest", by: (r) => r.at, desc: true },
    oldest: { label: "Oldest", by: (r) => r.at, desc: false },
  },
  order: "newest",
  filters: { refused: { label: "Not taken", keeps: (r) => r.refused } },
  edges: {},
  acts: {
    again: {
      does: "sendHome",
      label: "Send again",
      applies: (r) => r.refused,
      doing: (n) => `Sending ${n} home again…`,
      done: (n) => `${n} going home again`,
    },
  },
  deletes: { applies: () => true, label: (n) => `Delete ${n}…` },
})

const RECS: ReadonlyArray<Rec> = [
  { id: "a", at: 1, refused: true },
  { id: "b", at: 3, refused: false },
  { id: "c", at: 2, refused: true },
]

const names = (): Array<string> =>
  screen.getAllByTestId("body").map((node) => node.textContent)

const Body = ({ record }: { record: Rec }): JSX.Element => (
  <span data-testid="body">{record.id}</span>
)

describe("Collection", () => {
  it("lists in the kind's order, and orders and filters by its chips", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: (ids) => ids.length }}
        empty="Nothing yet"
      />
    )
    expect(names()).toEqual(["b", "c", "a"])
    fireEvent.click(screen.getByRole("button", { name: "Oldest" }))
    expect(names()).toEqual(["a", "c", "b"])
    fireEvent.click(screen.getByRole("button", { name: /Not taken/ }))
    expect(names()).toEqual(["a", "c"])
    fireEvent.click(screen.getByRole("button", { name: /^All/ }))
    expect(names()).toHaveLength(3)
  })

  it("opens under the filter a link names, with All a tap away", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        initialFilter="refused"
        empty="Nothing yet"
      />
    )
    expect(names()).toEqual(["c", "a"])
    fireEvent.click(screen.getByRole("button", { name: /^All/ }))
    expect(names()).toHaveLength(3)
  })

  it("closes a preview once its row leaves the screen, whatever took it, and never while it shows", () => {
    const stop = vi.fn()
    const toggle = vi.fn()
    const list = (
      records: ReadonlyArray<Rec>,
      playing: string,
      atOnce?: number
    ): JSX.Element => (
      <Collection
        kind={KIND}
        records={records}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        preview={(r) => ({
          kind: "preview",
          how: "play",
          label: `Play ${r.id}`,
          showing: r.id === playing,
          busy: false,
          toggle,
          close: stop,
        })}
        atOnce={atOnce}
        empty="Nothing yet"
      />
    )
    render(list(RECS, "a", 3))
    // Every row still drawn: a new order closes nothing.
    fireEvent.click(screen.getByRole("button", { name: "Oldest" }))
    expect(names()).toEqual(["a", "c", "b"])
    expect(stop).not.toHaveBeenCalled()
    cleanup()

    // Reordered past Show more.
    render(list(RECS, "b", 2))
    expect(stop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Oldest" }))
    expect(names()).toEqual(["a", "c"])
    expect(stop).toHaveBeenCalledTimes(1)
    cleanup()

    // Pushed past it by rows read since.
    const later = render(list(RECS, "c", 2))
    expect(stop).toHaveBeenCalledTimes(1)
    later.rerender(list([...RECS, { id: "d", at: 4, refused: false }], "c", 2))
    expect(names()).toEqual(["d", "b"])
    expect(stop).toHaveBeenCalledTimes(2)
    cleanup()

    // Its row now a checkbox.
    render(list(RECS, "a"))
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    expect(stop).toHaveBeenCalledTimes(3)
    // Never by its toggle, which would start one its host had just stopped.
    expect(toggle).not.toHaveBeenCalled()
  })

  it("leaves a preview with no close to its host when its row leaves the screen", () => {
    const toggle = vi.fn()
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        preview={(r) => ({
          kind: "preview",
          how: "play",
          label: `Play ${r.id}`,
          showing: r.id === "a",
          busy: false,
          toggle,
        })}
        empty="Nothing yet"
      />
    )
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    expect(toggle).not.toHaveBeenCalled()
  })

  it("draws a long list a part at a time, and selects only what is shown", () => {
    const deleted = vi.fn()
    render(
      <Collection
        kind={{
          ...KIND,
          deletes: { applies: () => true, label: (n) => `Delete ${String(n)}` },
        }}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        onDelete={deleted}
        atOnce={2}
        empty="Nothing yet"
      />
    )
    expect(names()).toHaveLength(2)
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    fireEvent.click(screen.getByText(COLLECTION_WORDS.selectAllShown))
    fireEvent.click(screen.getByText("Delete 2"))
    expect(deleted.mock.lastCall?.[0]).toHaveLength(2)
    fireEvent.click(screen.getByText(COLLECTION_WORDS.more))
    expect(names()).toHaveLength(3)
    expect(screen.queryByText(COLLECTION_WORDS.more)).toBeNull()
    expect(screen.getByText("Delete 2")).toBeTruthy()
  })

  it("offers no filter that keeps nothing", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS.map((r) => ({ ...r, refused: false }))}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        empty="Nothing yet"
      />
    )
    expect(screen.queryByRole("button", { name: /Not taken/ })).toBeNull()
    expect(
      screen.queryByRole("group", { name: COLLECTION_WORDS.filters })
    ).toBeNull()
  })

  it("says the list is empty in the host's words, with no chips or Select over it", () => {
    render(
      <Collection
        kind={KIND}
        records={[]}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        empty="Nothing yet"
      />
    )
    expect(screen.getByText("Nothing yet")).not.toBeNull()
    expect(screen.queryByRole("group")).toBeNull()
    expect(
      screen.queryByRole("button", { name: COLLECTION_WORDS.select })
    ).toBeNull()
  })

  it("selects by a tap on the row, and runs an act on what it applies to, said once", async () => {
    const again = vi.fn((ids: ReadonlyArray<string>) => ids.length)
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again }}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select take a" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Select take b" }))
    expect(
      screen.getByRole("checkbox", { name: "Select take a" }).ariaChecked
    ).toBe("true")
    expect(screen.getByText(COLLECTION_WORDS.selected(2))).not.toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Send again/ }))
      await Promise.resolve()
    })
    expect(again).toHaveBeenCalledWith(["a"], expect.any(Function))
    expect(screen.getByRole("status").textContent).toContain(
      "1 going home again"
    )
    expect(screen.queryByRole("checkbox")).toBeNull()
  })

  it("selects all, then none", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.selectAll })
    )
    expect(screen.getByText(COLLECTION_WORDS.selected(3))).not.toBeNull()
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.selectNone })
    )
    expect(screen.getByText(COLLECTION_WORDS.selected(0))).not.toBeNull()
  })

  it("says the wait while an act runs, and grays its controls", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => new Promise<number>(() => undefined) }}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select take c" }))
    fireEvent.click(screen.getByRole("button", { name: /Send again/ }))
    expect(screen.getByRole("status").textContent).toContain(
      "Sending 1 home again…"
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select take a" }))
    expect(
      screen
        .getByRole("button", { name: /Send again/ })
        .hasAttribute("disabled")
    ).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: W.stop }))
    expect(screen.getByRole("status").textContent).toContain(W.stopping)
    fireEvent.click(screen.getByRole("button", { name: W.letGo }))
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("keeps a row's edges while selecting when it can't be selected, and offers no act that applies to nothing", () => {
    const ACTLESS = declareKind<Rec>()({
      ...KIND,
      deletes: { applies: (r) => r.id !== "b", label: (n) => `Delete ${n}…` },
    })
    render(
      <Collection
        kind={ACTLESS}
        records={[RECS[1]!, RECS[0]!, RECS[2]!].map((r) => ({
          ...r,
          refused: false,
        }))}
        body={(r) => <Body record={r} />}
        preview={(r) => ({
          kind: "preview",
          how: "play",
          label: `Play take ${r.id}`,
          showing: false,
          busy: false,
          toggle: vi.fn(),
        })}
        runs={{ again: () => 0 }}
        onDelete={vi.fn()}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    expect(screen.getByRole("button", { name: "Play take b" })).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Play take a" })).toBeNull()
    expect(screen.queryByRole("button", { name: /Send again/ })).toBeNull()
  })

  it("keeps a selectable row's aside beside its checkbox, and tells the body it is selecting", () => {
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r, selecting) => (
          <span data-testid="body">{selecting ? `${r.id}*` : r.id}</span>
        )}
        aside={(r) => <span data-testid="aside">{r.id}</span>}
        runs={{ again: () => 0 }}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    const box = screen.getByRole("checkbox", { name: "Select take a" })
    expect(box.textContent).toBe("a*")
    expect(screen.getAllByTestId("aside")).toHaveLength(3)
    expect(box.querySelector("[data-testid=aside]")).toBeNull()
  })

  it("keeps room for a preview only in a list that has any", () => {
    const rows = (preview?: () => null): JSX.Element => (
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        preview={preview}
        runs={{ again: () => 0 }}
        empty="Nothing yet"
      />
    )
    const spaces = (): number =>
      document.querySelectorAll("li [aria-hidden]:empty").length
    const { rerender } = render(rows())
    expect(spaces()).toBe(0)
    // One that has none just now keeps its place, so the words don't move.
    rerender(rows(() => null))
    expect(spaces()).toBe(3)
  })

  it("opens the host's delete path on the selection", () => {
    const onDelete = vi.fn()
    render(
      <Collection
        kind={KIND}
        records={RECS}
        body={(r) => <Body record={r} />}
        runs={{ again: () => 0 }}
        onDelete={onDelete}
        empty="Nothing yet"
      />
    )
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select take b" }))
    fireEvent.click(screen.getByRole("button", { name: "Delete 1…" }))
    expect(onDelete).toHaveBeenCalledWith(["b"])
  })

  it("draws each record's edges: preview, its own acts, its page and what it belongs to", () => {
    const toggle = vi.fn()
    const run = vi.fn()
    const PAGED = declareKind<Rec>()({
      ...KIND,
      edges: {
        open: (r) => `rec:${r.id}` as const,
        up: () => [{ label: "In the week", page: "week" as const }],
      },
    })
    const Link = ({
      page,
      className,
      children,
    }: {
      page: string
      className?: string
      children: ReactNode
    }): JSX.Element => (
      <a href={`/${page}`} className={className}>
        {children}
      </a>
    )
    render(
      <Collection
        kind={PAGED}
        records={[RECS[0]!]}
        body={(r) => <Body record={r} />}
        preview={() => ({
          kind: "preview",
          how: "play",
          label: "Play take a",
          showing: false,
          busy: false,
          toggle,
        })}
        actsOf={() => [
          { kind: "act", label: "Try again", named: "Try take a again", run },
        ]}
        runs={{ again: () => 0 }}
        Link={Link}
        empty="Nothing yet"
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Play take a" }))
    expect(toggle).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole("button", { name: "Try take a again" }))
    expect(run).toHaveBeenCalledOnce()
    expect(screen.getByRole("link", { name: "a" }).getAttribute("href")).toBe(
      "/rec:a"
    )
    expect(
      screen.getByRole("link", { name: "In the week" }).getAttribute("href")
    ).toBe("/week")
  })

  describe("read from home", () => {
    type Kept =
      | { shape: "home"; id: string; at: number }
      | { shape: "phone"; id: string; at: number }
      | { shape: "moment"; id: string; at: number }
    const KEPT: CollectionKind<
      Kept,
      never,
      "newest" | "oldest",
      never,
      never,
      { place: string }
    > = {
      id: (r) => r.id,
      name: (r) => r.id,
      orders: {
        newest: { label: "Newest", by: (r) => r.at, desc: true },
        oldest: { label: "Oldest", by: (r) => r.at, desc: false },
      },
      order: "newest",
      filters: {},
      groups: {
        place: {
          of: (r): string => r.shape,
          key: (place) => place,
          label: (place) => `On ${place}`,
        },
      },
      role: (r) => (r.shape === "moment" ? "between" : "record"),
      edges: {},
      acts: {},
      deletes: { applies: () => true, label: (n) => `Delete ${n}…` },
    }
    const ROWS: ReadonlyArray<Kept> = [
      { shape: "home", id: "h", at: 3 },
      { shape: "moment", id: "m", at: 2 },
      { shape: "phone", id: "p", at: 1 },
    ]
    type Home = FromHome<"newest" | "oldest", never, { place: string }>
    const search = {
      label: "Search what you said",
      hint: "A word",
      draft: "brand",
      searched: false,
      refused: null,
      onType: vi.fn(),
      onSearch: vi.fn(),
      onNewest: vi.fn(),
    }
    const more = {
      state: "ready" as const,
      onMore: vi.fn(),
      onReadAgain: vi.fn(),
    }
    const list = (
      over: Partial<Home> = {},
      records = ROWS,
      kind = KEPT
    ): JSX.Element => (
      <Collection
        kind={kind}
        records={records}
        body={(r) => <span data-testid="body">{`${r.shape} ${r.id}`}</span>}
        under={(r) => <span>{`under ${r.id}`}</span>}
        runs={{}}
        onDelete={vi.fn()}
        home={{
          view: { order: "newest", filter: null },
          onView: vi.fn(),
          search,
          said: "The newest 3 of 9",
          more,
          ...over,
        }}
        empty="Nothing yet"
      />
    )

    afterEach(() => vi.clearAllMocks())

    it("asks nothing until a tap: not on showing, typing or a list growing", () => {
      const { rerender } = render(list())
      rerender(list({}, [...ROWS, { shape: "home", id: "h2", at: 0 }]))
      fireEvent.change(screen.getByLabelText(search.label), {
        target: { value: "brands" },
      })
      expect(search.onType).toHaveBeenCalledWith("brands")
      expect(search.onSearch).not.toHaveBeenCalled()
      expect(more.onMore).not.toHaveBeenCalled()
      fireEvent.submit(screen.getByRole("search"))
      expect(search.onSearch).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole("button", { name: W.more }))
      expect(more.onMore).toHaveBeenCalledOnce()
    })

    it("hands each order and pick to the host, which holds the view", () => {
      const onView = vi.fn()
      render(list({ onView }))
      fireEvent.click(screen.getByRole("button", { name: "Oldest" }))
      expect(onView).toHaveBeenLastCalledWith({ order: "oldest", filter: null })
      expect(names()[0]).toBe("home h")
      fireEvent.click(screen.getByRole("button", { name: /^On phone/ }))
      expect(onView).toHaveBeenLastCalledWith({
        order: "newest",
        filter: null,
        picks: { place: "phone" },
      })
    })

    it("offers the newest once searched, and says why a search wasn't asked", () => {
      render(
        list({ search: { ...search, searched: true, refused: "Too long" } })
      )
      expect(screen.getByRole("alert").textContent).toContain("Too long")
      fireEvent.click(screen.getByRole("button", { name: W.newest }))
      expect(search.onNewest).toHaveBeenCalledOnce()
    })

    it.each([
      ["reading", W.moreReading, 0, 0, null],
      ["away", W.more, 1, 0, W.moreAway],
      ["changed", W.readAgain, 0, 1, W.changed],
    ] as const)(
      "ends in one button, asking what helps while it is %s",
      (state, name, asked, read, said) => {
        render(list({ more: { ...more, state } }))
        fireEvent.click(screen.getByRole("button", { name }))
        expect(more.onMore).toHaveBeenCalledTimes(asked)
        expect(more.onReadAgain).toHaveBeenCalledTimes(read)
        if (said !== null) expect(screen.getByText(said)).not.toBeNull()
      }
    )

    it("says none is here though something stands between, in the way that helps", () => {
      const picks = { place: "gone" }
      render(list({ view: { order: "newest", filter: null, picks } }))
      expect(names()).toEqual(["moment m"])
      expect(screen.getByText(W.noneUnder)).not.toBeNull()
    })

    it("offers a lone chip only where some record lacks its value", () => {
      const { rerender } = render(list({}, [ROWS[0]!]))
      expect(screen.queryByRole("group", { name: W.groups })).toBeNull()
      const some: typeof KEPT = {
        ...KEPT,
        groups: {
          place: {
            of: (r) => (r.id === "h" ? r.shape : null),
            key: (place) => place,
            label: (place) => place,
          },
        },
      }
      rerender(list({}, ROWS, some))
      expect(screen.getByRole("button", { name: /^home/ })).not.toBeNull()
    })

    it("starts the selection again when a chip is picked", () => {
      const { rerender } = render(list())
      fireEvent.click(screen.getByRole("button", { name: W.select }))
      fireEvent.click(screen.getByRole("button", { name: W.selectAllShown }))
      fireEvent.click(screen.getByRole("button", { name: /^On phone/ }))
      const picks = { place: "phone" }
      rerender(list({ view: { order: "newest", filter: null, picks } }))
      expect(screen.getByText(W.selected(0))).not.toBeNull()
    })

    it("lists what folds under its heading, after the rest and before Show more", () => {
      const place = {
        ...KEPT.groups!.place,
        folds: (value: string): boolean => value === "home",
      }
      render(list({}, ROWS, { ...KEPT, groups: { place } }))
      expect(names()).toEqual(["moment m", "phone p", "home h"])
      expect(screen.getByRole("heading", { name: /^On home/ })).not.toBeNull()
    })

    it("draws the host's lead and what home's read came to, over the rows", () => {
      render(
        <Collection
          kind={KIND}
          records={RECS}
          body={(r) => <Body record={r} />}
          runs={{ again: () => 0 }}
          lead="A recorder"
          home={{
            view: { order: "newest", filter: null },
            onView: vi.fn(),
            search: null,
            said: "The newest 3 of 9",
            more: null,
          }}
          empty={null}
        />
      )
      expect(screen.getByText(/A recorder/)).not.toBeNull()
      expect(screen.getByText(/The newest 3 of 9/)).not.toBeNull()
    })

    it("says nothing of a pick that shows none until the host can", () => {
      const picks = { place: "gone" }
      const picked = (empty: string | null): JSX.Element => (
        <Collection
          kind={KEPT}
          records={[ROWS[0]!]}
          body={(r) => r.id}
          runs={{}}
          home={{
            view: { order: "newest", filter: null, picks },
            onView: vi.fn(),
            search: null,
            said: null,
            more: null,
          }}
          empty={empty}
        />
      )
      const { rerender } = render(picked(null))
      expect(screen.queryByText(W.noneUnder)).toBeNull()
      rerender(picked("Nothing yet"))
      expect(screen.getByText(W.noneUnder)).not.toBeNull()
    })

    it("offers no act once only what is no record is left", () => {
      const ACTING: CollectionKind<
        Kept,
        never,
        "newest" | "oldest",
        never,
        "again",
        { place: string }
      > = {
        ...KEPT,
        acts: { again: { ...KIND.acts.again, applies: () => true } },
      }
      const acting = (records: ReadonlyArray<Kept>): JSX.Element => (
        <Collection
          kind={ACTING}
          records={records}
          body={(r) => r.id}
          runs={{ again: () => 0 }}
          empty={null}
        />
      )
      const { rerender } = render(acting(ROWS))
      fireEvent.click(screen.getByRole("button", { name: W.select }))
      expect(screen.getByRole("button", { name: "Send again" })).not.toBeNull()
      rerender(acting([ROWS[1]!]))
      expect(screen.queryByRole("button", { name: "Send again" })).toBeNull()
    })

    it("lets a record that left the list go from the selection for good", () => {
      const { rerender } = render(list())
      fireEvent.click(screen.getByRole("button", { name: W.select }))
      fireEvent.click(screen.getByRole("button", { name: W.selectAllShown }))
      rerender(list({}, [ROWS[0]!]))
      rerender(list())
      expect(screen.getByText(W.selected(1))).not.toBeNull()
    })

    it("puts Show more after every row, and nothing once home has no more", () => {
      const { rerender } = render(list())
      const last = screen.getAllByTestId("body").at(-1)!
      expect(
        last.compareDocumentPosition(
          screen.getByRole("button", { name: W.more })
        ) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      rerender(list({ more: null }))
      expect(screen.queryByRole("button", { name: W.more })).toBeNull()
    })

    it("lists both shapes and what is between them, and selects only the records shown", () => {
      const { rerender } = render(list())
      expect(names()).toEqual(["home h", "moment m", "phone p"])
      expect(screen.queryByText("under m")).toBeNull()
      expect(screen.getByText("under p")).not.toBeNull()
      fireEvent.click(screen.getByRole("button", { name: W.select }))
      expect(screen.getAllByRole("checkbox")).toHaveLength(2)
      fireEvent.click(screen.getByRole("button", { name: W.selectAllShown }))
      expect(screen.getByText(W.selected(2))).not.toBeNull()
      // A page read since is not in the selection.
      rerender(list({}, [...ROWS, { shape: "home", id: "h2", at: 0 }]))
      expect(screen.getByText(W.selected(2))).not.toBeNull()
      expect(
        screen.getByRole("button", { name: W.selectAllShown })
      ).not.toBeNull()
    })
  })
})
