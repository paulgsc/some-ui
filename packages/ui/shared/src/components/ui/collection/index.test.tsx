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

import { declareKind } from "../../../lib/collection"
import { COLLECTION_WORDS } from "../../../lib/collection/words"

import { Collection } from "."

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
    expect(again).toHaveBeenCalledWith(["a"])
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
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.letGo })
    )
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
})
