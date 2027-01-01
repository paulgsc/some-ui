/**
 * @vitest-environment jsdom
 *
 * My data (MD2, #2476) as the phone draws it: the three figures, the
 * charts, each kind with how many and since when, a kind's list newest
 * first with Play where the audio is on this phone, and what is kept for
 * good with home's count of each (MD2b, #2519). What the numbers are is
 * `lib/my-data`'s, held by its tests.
 *
 * What it names leads to it (EDGES, #4159): each kind kept for good to its
 * page or a plain why not, the figures and charts to the list that answers
 * them, and a receipt to its kind's list and what it was said for.
 *
 * Deleting (MD3, #2477): Delete… only on a recording home marks deletable,
 * the sheet asking once with "Keep it" first, what it says once home
 * answered, and the Deleted page's receipts.
 */
import type { JSX } from "react"
import { COLLECTION_WORDS } from "@some-ui/shared"
import type * as ReactRouterModule from "@tanstack/react-router"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PLACE_WORDS } from "@some-ui/core-utils"
import type { DeleteSheet, MyDataState, Receipt } from "@/lib/my-data"
import { PLACE, read, WORD } from "@/lib/my-data/__tests__/places"
import type { RecordingsView } from "@/lib/my-data/collection"
import { NOT_ARRIVED } from "@/lib/my-data/collection"
import { endOf } from "@/lib/my-data/deleting"
import { KEPT_WAYS } from "@/lib/my-data/kept-ways"
import type {
  HomeReading,
  KindItem,
  KindView,
  PhoneRead,
} from "@/lib/my-data/model"
import { kindOf, overviewOf } from "@/lib/my-data/model"
import type { RecordKind } from "@/lib/my-data/record"
import { RECORD_KINDS } from "@/lib/my-data/record"
import {
  DELETING,
  figureLine,
  homeLine,
  itemName,
  itemWent,
  itemWhere,
  KEPT_FOR_GOOD,
  keptNote,
  MY_DATA,
  onDay,
  receiptParts,
  RECEIPTS,
} from "@/lib/my-data/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { takeAbout } from "@/lib/take-about"
import type { AboutSources } from "@/lib/take-about/model"
import { NO_SOURCES } from "@/lib/take-about/model"
import type { TakeUse } from "@/lib/take-uses"
import { NO_USES, USE_WORDS, whatLoses } from "@/lib/take-uses"
import {
  DeviceMyData,
  MyDataOverview,
} from "@/components/settings/device-my-data"
import { GrowthLine } from "@/components/settings/device-my-data-charts"
import { DeleteSheetView } from "@/components/settings/device-my-data-delete"
import { MyDataReceipts } from "@/components/settings/device-my-data-receipts"
import {
  DeviceRecordings,
  MyDataRecordings,
} from "@/components/settings/device-my-data-recordings"

const runtime = vi.hoisted(
  (): {
    state: MyDataState | null
    open: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    leave: ReturnType<typeof vi.fn>
    play: ReturnType<typeof vi.fn>
    checkAgain: ReturnType<typeof vi.fn<() => Promise<void>>>
  } => ({
    state: null,
    open: vi.fn(),
    stop: vi.fn(),
    leave: vi.fn(),
    play: vi.fn(),
    checkAgain: vi.fn(() => Promise.resolve()),
  })
)

vi.mock("@/lib/my-data", async (importOriginal) => {
  // One runtime a page load, as the module's own is.
  const data = {
    subscribe: (): (() => void) => () => undefined,
    getSnapshot: (): MyDataState | null => runtime.state,
    open: runtime.open,
    stop: runtime.stop,
    leave: runtime.leave,
    play: runtime.play,
    checkAgain: runtime.checkAgain,
  }
  return {
    ...(await importOriginal<object>()),
    phoneMyData: (): unknown => data,
  }
})

// The phone's build, which carries My data's pages (the `apk` audience).
vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withReadableLink } = await import("@/test-support/router-stubs")
    return withReadableLink(await importOriginal<typeof ReactRouterModule>())
  }
)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const NOW = new Date("2026-11-02T12:00:00Z")
/** Studio's earliest, as the page says a day. */
const SINCE = onDay("2026-09-12T10:00:00.000Z")

const HOME: HomeReading = {
  kind: "read",
  kept: {
    kinds: [
      {
        of: "studio",
        notes: 3,
        bytes: 3 * 1024 * 1024,
        setAside: 1,
        since: "2026-09-12T10:00:00.000Z",
      },
    ],
    weeks: [
      {
        week: "2026-10-26",
        notes: 3,
        bytes: 3 * 1024 * 1024,
        leftNotes: 0,
        leftBytes: 0,
      },
    ],
    notes: [
      {
        id: "t1",
        recordedAt: "2026-10-28T10:00:00.000Z",
        storedAt: "2026-10-28T10:01:00.000Z",
        size: 2048,
        setAsideAt: null,
        deletable: false,
        durationMs: null,
        heard: null,
        heardCut: false,
        playsBack: false,
        recordingLetGoAt: null,
      },
    ],
  },
}

/** HOME, with its one take marked deletable, as home will once takes are switched on. */
const DELETABLE = {
  kind: "read",
  kept: {
    kinds: [],
    weeks: [],
    notes: [
      {
        id: "t1",
        recordedAt: "2026-10-28T10:00:00.000Z",
        storedAt: "2026-10-28T10:01:00.000Z",
        size: 2048,
        setAsideAt: null,
        deletable: true,
        durationMs: null,
        heard: null,
        heardCut: false,
        playsBack: false,
        recordingLetGoAt: null,
      },
    ],
  },
} satisfies HomeReading

const RECEIPT: Receipt = {
  id: "t1",
  of: "studio",
  recordedAt: "2026-10-28T10:00:00.000Z",
  storedAt: "2026-10-28T10:01:00.000Z",
  size: 2048,
  deletedAt: "2026-11-03T09:00:00.000Z",
  went: ["recording", "words"],
  stayed: ["drive copy"],
}

const PHONE = [
  {
    id: "p1",
    of: "lens" as const,
    at: "2026-11-01T09:00:00.000Z",
    bytes: 1024,
    word: WORD.phone,
    keeps: null,
  },
]

describe("My data's overview", () => {
  it("shows the figures, the charts and each kind, and what is kept for good", () => {
    render(<MyDataOverview overview={overviewOf(HOME, read(PHONE), NOW)} />)
    const homeTile = screen.getByText(MY_DATA.tiles.home).parentElement
    expect(homeTile?.textContent).toContain("3.0 MB")
    expect(screen.getByText(MY_DATA.growth.title)).toBeTruthy()
    expect(screen.getByText(MY_DATA.where.title)).toBeTruthy()
    // The kind rows are links (a plain anchor here, holding its `to`).
    const kindRow = (name: string): HTMLElement | null =>
      screen.getByText(name).closest("a")
    const studio = kindRow("Studio takes and idea answers")
    expect(studio?.getAttribute("to")).toBe("/settings/data/$kind")
    expect(studio?.textContent).toContain(`since ${SINCE}`)
    expect(kindRow("Grammar lens takes")?.textContent).toContain(
      "not on home yet"
    )
    expect(screen.getByText(MY_DATA.kept)).toBeTruthy()
    for (const kind of RECORD_KINDS)
      expect(screen.getByText(KEPT_FOR_GOOD[kind])).toBeTruthy()
    // No count of the record until home gave one.
    expect(screen.queryByText(MY_DATA.keptNone)).toBeNull()
  })

  it("says how many home keeps of each kind kept for good, and since when (MD2b)", () => {
    render(
      <MyDataOverview
        overview={overviewOf(HOME, read(PHONE), NOW)}
        record={{
          kind: "read",
          held: {
            sessions: { count: 214, since: "2026-09-12T10:00:00.000Z" },
          },
        }}
      />
    )
    const row = (kind: RecordKind): string | null =>
      screen.getByText(KEPT_FOR_GOOD[kind]).closest("li")?.textContent ?? null
    expect(row("sessions")).toContain(`214 on home · since ${SINCE}`)
    expect(row("jobs")).toContain(MY_DATA.keptNone)
  })

  it("leads from each kind kept for good to its page, or says why it can't, plain (C2776)", () => {
    render(<MyDataOverview overview={overviewOf(HOME, read(PHONE), NOW)} />)
    const row = (kind: RecordKind): HTMLElement | null =>
      screen.getByText(KEPT_FOR_GOOD[kind]).closest("li")
    const to = RECORD_KINDS.map((kind) => [
      kind,
      row(kind)?.querySelector("a")?.getAttribute("to") ?? null,
    ])
    expect(Object.fromEntries(to)).toEqual({
      sessions: "/sessions",
      reflections: "/sessions",
      ideas: "/journal/ideas",
      practice: null,
      korean: "/settings/data/word-sets",
      jobs: "/jobs/record",
      self: "/aph/history",
      leetype: null,
      "rust-rounds": "/rust-rounds",
      "rust-weeks": "/rust-rounds",
      "rust-round-log": null,
      "scene-asks": null,
      "studio-log": "/journal/episodes/making",
    })
    for (const kind of RECORD_KINDS) {
      const way = KEPT_WAYS[kind]
      expect(row(kind)?.textContent).toContain(
        way.kind === "none" ? way.why : way.line
      )
    }
  })

  it("opens each figure, kind, place and the chart on what it counts, and a zero on nothing (C2779)", () => {
    render(<MyDataOverview overview={overviewOf(HOME, read(PHONE), NOW)} />)
    const way = (label: string): unknown => {
      const link = screen.getByText(label).closest("a")
      return link === null
        ? null
        : [link.getAttribute("params"), link.getAttribute("search")]
    }
    const linked = (params: object, search: object): Array<string> => [
      JSON.stringify(params),
      JSON.stringify(search),
    ]
    expect(way(MY_DATA.tiles.home)).toEqual(
      linked({ kind: "all" }, { show: "onHome" })
    )
    expect(way(MY_DATA.tiles.phone)).toEqual(
      linked({ kind: "all" }, { show: "notHome" })
    )
    expect(way(MY_DATA.tiles.recordings)).toEqual(linked({ kind: "all" }, {}))
    expect(way("Grammar lens takes")).toEqual(linked({ kind: "lens" }, {}))
    expect(way(MY_DATA.growth.title)).toEqual(
      linked({ kind: "all" }, { show: "onHome", by: "arrived" })
    )
    expect(way(PLACE_WORDS.home)).toEqual(
      linked({ kind: "all" }, { place: "home" })
    )
    expect(way(MY_DATA.where.aside)).toEqual(
      linked({ kind: "all" }, { show: "aside" })
    )
    expect(way(PLACE_WORDS.both)).toBeNull()
  })

  it("says when home can't count the record yet", () => {
    render(
      <MyDataOverview
        overview={overviewOf(HOME, read(PHONE), NOW)}
        record={{ kind: "older" }}
      />
    )
    const older = keptNote({ kind: "older" })
    expect(older).not.toBeNull()
    expect(screen.getByText(older ?? "")).toBeTruthy()
    expect(screen.queryByText(MY_DATA.keptNone)).toBeNull()
  })

  it("never says there are none while home can't be reached", () => {
    render(
      <MyDataOverview
        overview={overviewOf({ kind: "unreachable" }, read(), NOW)}
      />
    )
    expect(screen.queryByText(MY_DATA.none)).toBeNull()
    cleanup()
    render(
      <MyDataOverview
        overview={overviewOf({ kind: "unreachable" }, read(PHONE), NOW)}
      />
    )
    expect(
      screen.getByText(PLACE_WORDS.home).closest("li")?.textContent
    ).toContain(MY_DATA.unknown)
    cleanup()
    render(
      <MyDataOverview
        overview={overviewOf({ kind: "unpaired" }, read(), NOW)}
      />
    )
    expect(screen.getByText(MY_DATA.none)).toBeTruthy()
  })

  it("gives no number for only on home until both sides are read, and says when this phone's couldn't be (#4348)", () => {
    const onHome = (unread: PhoneRead["unread"] | null): string | null => {
      render(
        <MyDataOverview
          overview={overviewOf(
            HOME,
            unread === null ? null : read([], unread),
            NOW
          )}
          unread={unread}
        />
      )
      const text =
        screen.getByText(PLACE_WORDS.home).closest("li")?.textContent ?? null
      if (unread?.includes("all") === true)
        expect(screen.getByText(MY_DATA.phoneUnread)).toBeTruthy()
      cleanup()
      return text
    }
    expect(onHome(null)).toContain(MY_DATA.unknown)
    expect(onHome(["all"])).toContain(MY_DATA.unknown)
    expect(onHome([])).not.toContain(MY_DATA.unknown)
  })

  it("gives no number for this phone's while a store here is still to be read", () => {
    const tile = (unread: ReadonlyArray<"studio">): string | null => {
      render(
        <MyDataOverview
          overview={overviewOf(HOME, read(), NOW)}
          unread={unread}
        />
      )
      const said = screen.getByText(MY_DATA.tiles.phone).parentElement
      const text = said?.textContent ?? null
      cleanup()
      return text
    }
    expect(tile(["studio"])).toContain(MY_DATA.unknown)
    expect(tile([])).toContain("0 B")
  })

  it("says why home's side is missing, and draws no growth without it", () => {
    render(
      <MyDataOverview
        overview={overviewOf({ kind: "unpaired" }, read(PHONE), NOW)}
      />
    )
    expect(screen.getByRole("status").textContent).toContain("isn't paired")
    expect(screen.queryByText(MY_DATA.growth.title)).toBeNull()
    // Its tile, and the place only home can count.
    expect(screen.getAllByText(MY_DATA.unknown)).toHaveLength(2)
  })
})

describe("a kind's list", () => {
  it("lists newest first, with Play where the audio is on this phone or home gives it back", () => {
    const onPlay = vi.fn()
    const view = kindOf("studio", "studio", HOME, read(), NOW)
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={view}
        playing={null}
        unread={[]}
        onPlay={onPlay}
        onStop={vi.fn()}
      />
    )
    expect(screen.getByText(`${PLACE_WORDS.home} · 2.0 KB`)).toBeTruthy()
    expect(screen.getByText(MY_DATA.kind.noPlay)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Play/ })).toBeNull()
    // Home's whole list didn't come, so nothing is added up from part of it.
    expect(screen.getByText(MY_DATA.figure.partly(1, 3))).toBeTruthy()
    expect(screen.queryByText(MY_DATA.figure.madeOf)).toBeNull()

    cleanup()
    const lens = kindOf("lens", "lens", HOME, read(PHONE), NOW)
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={lens}
        playing={null}
        unread={[]}
        onPlay={onPlay}
        onStop={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /^Play/ }))
    expect(onPlay).toHaveBeenCalledWith("p1")
  })

  it("says what a recording home holds is, plays it from home, and says a miss in an alert (MD8, MDL1)", () => {
    const onPlay = vi.fn()
    const notes = HOME.kept.notes ?? []
    const heard: HomeReading = {
      kind: "read",
      kept: {
        kinds: [],
        weeks: [],
        notes: notes.map((note) => ({
          ...note,
          durationMs: 42_000,
          heard: "I was thinking about the scene",
          playsBack: true,
          recordingLetGoAt: null,
        })),
      },
    }
    const view = kindOf("studio", "studio", heard, read(), NOW)
    const { rerender } = render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={view}
        playing={null}
        unread={[]}
        onPlay={onPlay}
        onStop={vi.fn()}
      />
    )
    expect(screen.getByText("“I was thinking about the scene”")).toBeTruthy()
    expect(screen.getByText(/^Recorded .* · 42 s long$/)).toBeTruthy()
    expect(screen.queryByText(MY_DATA.kind.noPlay)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /^Play/ }))
    expect(onPlay).toHaveBeenCalledWith("t1")

    rerender(
      <MyDataRecordings
        onBy={vi.fn()}
        view={view}
        playing="t1"
        unread={[]}
        fetching
        onPlay={onPlay}
        onStop={vi.fn()}
      />
    )
    expect(
      screen.getByRole("button", { name: /^Getting the recording/ })
    ).toBeTruthy()

    rerender(
      <MyDataRecordings
        onBy={vi.fn()}
        view={view}
        playing={null}
        unread={[]}
        missed="t1"
        onPlay={onPlay}
        onStop={vi.fn()}
      />
    )
    expect(screen.getByRole("alert").textContent).toContain(MY_DATA.kind.missed)
  })
})

describe("what a take was said for (EDGES, C2701)", () => {
  const drawn = (about: AboutSources): void => {
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("studio", "studio", HOME, read(), NOW, about)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
      />
    )
  }

  it("leads a take home holds to its video, though home doesn't say which", () => {
    drawn({
      ...NO_SOURCES,
      videos: new Map([
        ["v1", { title: "The essay", scenes: [], takes: ["t1"] }],
      ]),
    })
    expect(screen.getByText("The essay").getAttribute("to")).toBe(
      "/journal/episodes/making"
    )
  })

  it("draws no way where this phone doesn't know", () => {
    drawn(NO_SOURCES)
    expect(screen.queryByText("The essay")).toBeNull()
  })
})

describe("a kind's list as a collection (EDGES, C2642)", () => {
  const refused = (id: string, at: string): KindItem => ({
    id,
    of: "lens",
    at,
    arrivedAt: null,
    bytes: 1000,
    place: PLACE.refused,
    aside: false,
    plays: "here",
    durationMs: null,
    heard: { kind: "notYet" },
    deletable: false,
    wentAt: null,
    refused: { why: null, retry: true },
    saidFor: null,
  })
  const VIEW: KindView = {
    of: "lens",
    home: "read",
    notes: 3,
    whole: true,
    copies: [],
    items: [
      refused("r1", "2026-11-01T10:00:00.000Z"),
      refused("r2", "2026-11-01T11:00:00.000Z"),
      {
        ...refused("h1", "2026-11-01T12:00:00.000Z"),
        place: PLACE.both,
        refused: null,
      },
    ],
  }

  it("tries one again from its row, and sends many again at once, said in one notice", async () => {
    const onRetry = vi.fn()
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={VIEW}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onRetry={onRetry}
      />
    )
    fireEvent.click(
      screen.getByRole("button", {
        name: MY_DATA.kind.tryAgainName(itemName("2026-11-01T10:00:00.000Z")),
      })
    )
    expect(onRetry).toHaveBeenCalledWith(["r1"])
    onRetry.mockClear()
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    fireEvent.click(screen.getByText(COLLECTION_WORDS.selectAll))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Send again/ }))
      await Promise.resolve()
    })
    expect(onRetry).toHaveBeenCalledOnce()
    expect(onRetry.mock.lastCall?.[0]).toEqual(["r2", "r1"])
    expect(screen.getByText(MY_DATA.collection.sent(2))).toBeTruthy()
  })

  it("says its audio stays on home, but not on a row being selected", () => {
    const onDelete = vi.fn()
    const homeOnly: KindView = {
      ...VIEW,
      of: "studio",
      items: ["d1", "d2"].map((id) => ({
        ...refused(id, "2026-11-01T10:00:00.000Z"),
        place: PLACE.both,
        plays: "none" as const,
        refused: null,
        deletable: true,
      })),
    }
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={homeOnly}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onDelete={onDelete}
      />
    )
    expect(screen.getAllByText(MY_DATA.kind.noPlay)).toHaveLength(2)
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    expect(screen.queryByText(MY_DATA.kind.noPlay)).toBeNull()
  })

  it("gives the number, what it's made of, and just its recordings under that (C2779)", () => {
    const onBy = vi.fn()
    render(
      <MyDataRecordings
        onBy={onBy}
        view={VIEW}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
      />
    )
    expect(screen.getByText(figureLine(3, VIEW.items[0].at))).toBeTruthy()
    const part = screen.getByText(PLACE_WORDS.phone).closest("a")
    expect(part?.getAttribute("search")).toBe('{"place":"phone"}')
    expect(part?.textContent).toContain("2 recordings")
    cleanup()
    render(
      <MyDataRecordings
        onBy={onBy}
        view={VIEW}
        shows={{ filter: "refused" }}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
      />
    )
    expect(screen.getAllByRole("button", { name: /^Play/ })).toHaveLength(2)
    expect(screen.getByText(figureLine(2, VIEW.items[0].at))).toBeTruthy()
    // Nothing more to take it apart by.
    expect(screen.queryByText(MY_DATA.figure.madeOf)).toBeNull()
  })

  it("gives what home kept by the end of each week on the growth chart's page, and nowhere else (C2779)", () => {
    const growth = [
      { week: "2026-10-26", bytes: 3 * 1024 * 1024 },
      { week: "2026-11-02", bytes: 5 * 1024 * 1024 },
    ]
    const items = VIEW.items.map((item, i) => ({
      ...item,
      place: PLACE.both,
      arrivedAt: `2026-1${String(i % 2)}-29T10:00:00.000Z`,
    }))
    const drawn = (shows: RecordingsView): void => {
      cleanup()
      render(
        <MyDataRecordings
          view={{ ...VIEW, items }}
          shows={shows}
          by="arrived"
          growth={growth}
          onBy={vi.fn()}
          playing={null}
          unread={[]}
          onPlay={vi.fn()}
          onStop={vi.fn()}
        />
      )
    }
    drawn({ filter: "onHome" })
    const totals = screen.getByText(MY_DATA.figure.totals).closest("details")
    expect(
      [...(totals?.querySelectorAll("li") ?? [])].map((li) => li.textContent)
    ).toEqual(["Week of 2 Nov5.0 MB", "Week of 26 Oct3.0 MB"])
    drawn({ filter: null })
    expect(screen.queryByText(MY_DATA.figure.totals)).toBeNull()
    // With its list still to come, they are there all the same.
    cleanup()
    render(
      <MyDataRecordings
        view={{ ...VIEW, items: [], notes: 60, whole: false }}
        shows={{ filter: "onHome" }}
        growth={growth}
        onBy={vi.fn()}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
      />
    )
    expect(screen.getByText(MY_DATA.figure.totals)).toBeTruthy()
  })

  it("opens the growth chart while any week kept something, though home keeps nothing now", () => {
    const way = (bytes: number): Element | null => {
      cleanup()
      render(
        <GrowthLine
          growth={[
            { week: "2026-10-26", bytes },
            { week: "2026-11-02", bytes: 0 },
          ]}
        />
      )
      return screen.getByText(MY_DATA.growth.title).closest("a")
    }
    expect(way(3 * 1024 * 1024)).toBeTruthy()
    expect(way(0)).toBeNull()
  })

  it("offers no split by a copy here, which the place says already (C2981)", () => {
    const items = VIEW.items.map((item, i) => ({
      ...item,
      place: PLACE.both,
      plays: i === 0 ? ("here" as const) : ("home" as const),
    }))
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={{ ...VIEW, items }}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
      />
    )
    expect(screen.queryByText(MY_DATA.figure.copy)).toBeNull()
  })

  it("adds up the copies here with home silent, saying nothing of a week they reached it (C2790)", () => {
    const [copy] = VIEW.items
    const copies = [1, 2].map((i) => ({
      ...copy,
      id: `copy-${String(i)}`,
      at: `2026-10-0${String(i * 4)}T10:00:00.000Z`,
      place: PLACE.both,
      plays: "here" as const,
      arrivedAt: null,
      refused: null,
    }))
    // Two home did list, which come apart by week reached and by place.
    const listed = copies.map((item, i) => ({
      ...item,
      id: `listed-${String(i)}`,
      place: i === 0 ? PLACE.both : PLACE.checking,
      aside: i === 1,
      arrivedAt: `2026-10-0${String((i + 1) * 4)}T12:00:00.000Z`,
    }))
    const drawn = (
      picks: RecordingsView["picks"],
      over: Partial<KindView> = {}
    ): void => {
      cleanup()
      render(
        <MyDataRecordings
          onBy={vi.fn()}
          view={{
            ...VIEW,
            home: "unreachable",
            whole: false,
            items: [],
            copies,
            ...over,
          }}
          shows={{ filter: "onHome", picks: { copy: "here", ...picks } }}
          playing={null}
          unread={[]}
          onPlay={vi.fn()}
          onStop={vi.fn()}
        />
      )
    }
    drawn({})
    const here = homeLine("unreachable", "what's on this phone")
    expect(screen.getByText(here ?? "")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /^Play/ })).toHaveLength(2)
    expect(screen.getByText(figureLine(2, copies[0].at))).toBeTruthy()
    expect(screen.queryByText(MY_DATA.figure.phoneOnly)).toBeNull()
    const { arrived, place } = MY_DATA.figure.by
    const partly = { home: "read", items: listed } as const
    drawn({}, partly)
    // Where each is, this phone can say of them all.
    expect(screen.queryByText(arrived)).toBeNull()
    // Home having listed them all, it can say when each reached it too.
    drawn({}, { ...partly, copies: [] })
    expect(screen.getByText(arrived)).toBeTruthy()
    expect(screen.getByText(place)).toBeTruthy()
    // Nor of one its whole list doesn't name, which this phone was told it has:
    // that would be said to be not on home yet (#4370).
    drawn({}, { ...partly, items: [...listed, copies[0]], copies: [] })
    expect(screen.queryByText(arrived)).toBeNull()
    // What only home's list says is never a none of this phone's.
    for (const picks of [
      { place: "home" },
      { arrived: "2026-10-26" },
    ] as const) {
      drawn(picks)
      expect(screen.getByText(MY_DATA.figure.notCounted)).toBeTruthy()
      expect(screen.queryByText(here ?? "")).toBeNull()
    }
  })

  it("stops a recording once Select takes its Stop off the screen", () => {
    const onStop = vi.fn()
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={{
          ...VIEW,
          items: VIEW.items.map((item) => ({
            ...item,
            place: PLACE.both,
            refused: null,
            deletable: true,
          })),
        }}
        playing={VIEW.items[0].id}
        unread={[]}
        onPlay={vi.fn()}
        onStop={onStop}
        onDelete={vi.fn()}
      />
    )
    expect(onStop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    expect(onStop).toHaveBeenCalled()
  })

  it("takes a figure apart another way on a tap, and says it while home's list is read", () => {
    const onBy = vi.fn()
    const items = VIEW.items.map((item, i) => ({
      ...item,
      of: i === 0 ? ("studio" as const) : item.of,
    }))
    const shown = {
      playing: null,
      unread: [],
      onPlay: vi.fn(),
      onStop: vi.fn(),
      onBy,
    }
    render(<MyDataRecordings view={{ ...VIEW, of: null, items }} {...shown} />)
    fireEvent.click(
      screen.getByRole("button", { name: MY_DATA.figure.by.place })
    )
    expect(onBy).toHaveBeenCalledWith("place")
    // Each leads to its own kind's page, where it can be deleted.
    expect(screen.getAllByText("Grammar lens takes").length).toBeGreaterThan(1)
    cleanup()
    const partly = { ...VIEW, notes: 300, whole: false }
    render(<MyDataRecordings view={partly} reading {...shown} />)
    expect(screen.getByText(MY_DATA.figure.reading)).toBeTruthy()
    // Home's newest are in hand, and show at once, with nothing added up.
    expect(screen.getAllByRole("button", { name: /^Play/ })).toHaveLength(3)
    expect(screen.queryByText(MY_DATA.figure.madeOf)).toBeNull()
    cleanup()
    // With none in hand, the list waits rather than say there are none.
    render(
      <MyDataRecordings view={{ ...partly, items: [] }} reading {...shown} />
    )
    expect(screen.queryByText(MY_DATA.figure.list)).toBeNull()
    cleanup()
    // Home's side not known: no number, and never that there are none.
    render(
      <MyDataRecordings
        view={{ ...partly, home: "unreachable", items: [] }}
        shows={{ filter: "onHome" }}
        {...shown}
      />
    )
    expect(screen.getByText(MY_DATA.figure.notCounted)).toBeTruthy()
    expect(screen.queryByText(/^0/)).toBeNull()
    expect(screen.queryByText(MY_DATA.kind.empty)).toBeNull()
    cleanup()
    // A phone never paired still counts its own, and says it's only those.
    render(
      <MyDataRecordings
        view={{ ...VIEW, whole: false, home: "unpaired" }}
        {...shown}
      />
    )
    expect(screen.getByText(figureLine(3, VIEW.items[0].at))).toBeTruthy()
    expect(screen.getByText(MY_DATA.figure.phoneOnly)).toBeTruthy()
    cleanup()
    // What plays stops once its row isn't listed, and not while it is.
    render(<MyDataRecordings view={VIEW} {...shown} playing="r1" />)
    expect(shown.onStop).not.toHaveBeenCalled()
    cleanup()
    const others = VIEW.items.filter(({ id }) => id !== "r1")
    render(
      <MyDataRecordings
        view={{ ...VIEW, items: others }}
        {...shown}
        playing="r1"
      />
    )
    expect(shown.onStop).toHaveBeenCalledTimes(1)
    cleanup()
    render(<MyDataRecordings view={partly} reading {...shown} playing="r1" />)
    expect(shown.onStop).toHaveBeenCalledTimes(1)
    cleanup()
    // A store here still to be read may hold some: no 0, and never "none".
    render(
      <MyDataRecordings
        view={{ ...VIEW, items: [] }}
        {...shown}
        unread={["studio"]}
      />
    )
    expect(screen.queryByText(/^0/)).toBeNull()
    expect(screen.queryByText(MY_DATA.kind.empty)).toBeNull()
    cleanup()
    // Home's list not all here is still said, and what is only home's still counted.
    render(
      <MyDataRecordings
        view={{ ...partly, items: [], notes: 5 }}
        {...shown}
        unread={["studio"]}
      />
    )
    expect(screen.getByText(MY_DATA.figure.partly(0, 5))).toBeTruthy()
    cleanup()
    render(
      <MyDataRecordings
        view={{ ...VIEW, items: [] }}
        shows={{ filter: "onHome" }}
        {...shown}
        unread={["studio"]}
      />
    )
    expect(screen.getByText(MY_DATA.kind.empty)).toBeTruthy()
    cleanup()
    // What isn't on home is all in hand, whatever home answers.
    render(
      <MyDataRecordings
        view={partly}
        shows={{ filter: "notHome" }}
        reading
        {...shown}
      />
    )
    expect(screen.getByText(figureLine(2, VIEW.items[0].at))).toBeTruthy()
  })
})

describe("deleting from a kind's list (MD3)", () => {
  it("offers nothing to delete when home doesn't mark a recording deletable", () => {
    const onDelete = vi.fn()
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("studio", "studio", HOME, read(), NOW)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onDelete={onDelete}
      />
    )
    expect(screen.queryByText(DELETING.row)).toBeNull()
    expect(screen.queryByText(COLLECTION_WORDS.select)).toBeNull()
  })

  it("keeps the row of a week's middle take home let go, with no Play or Delete, saying what stayed (IW14)", () => {
    const at = "2026-11-23T08:00:00.000Z"
    const home: HomeReading = {
      kind: "read",
      kept: {
        kinds: [],
        weeks: [],
        notes: [
          {
            id: "middle",
            recordedAt: "2026-11-18T09:00:00.000Z",
            storedAt: "2026-11-18T09:01:00.000Z",
            size: 2048,
            setAsideAt: null,
            deletable: false,
            durationMs: 3_000,
            heard: "the options",
            heardCut: false,
            playsBack: false,
            recordingLetGoAt: at,
          },
        ],
      },
    }
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("interview", "interview", home, read(), NOW)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onDelete={vi.fn()}
      />
    )
    screen.getByText(itemWent(at, false, false))
    expect(screen.queryByRole("button", { name: /^Play/ })).toBeNull()
    expect(screen.queryByText(DELETING.row)).toBeNull()
    expect(
      screen.queryByText(
        itemWhere({ place: PLACE.home, aside: false, bytes: 2048 })
      )
    ).toBeNull()
  })

  it("offers Delete… on what home marks deletable, opening the sheet on it, and Select on several until it is cancelled", () => {
    const onDelete = vi.fn()
    const kind = (home: HomeReading): JSX.Element => (
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("studio", "studio", home, read(), NOW)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onDelete={onDelete}
      />
    )
    const { rerender } = render(kind(DELETABLE))
    fireEvent.click(screen.getByText(DELETING.row))
    expect(onDelete).toHaveBeenCalledWith("studio", ["t1"])
    const notes = DELETABLE.kept.notes
    const two: HomeReading = {
      kind: "read",
      kept: {
        kinds: [],
        weeks: [],
        notes: [...notes, ...notes.map((note) => ({ ...note, id: "t2" }))],
      },
    }
    rerender(kind(two))
    fireEvent.click(screen.getByText(COLLECTION_WORDS.select))
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box)
    fireEvent.click(screen.getByText(DELETING.deleteSelected(2)))
    expect(onDelete).toHaveBeenLastCalledWith("studio", ["t1", "t2"])
    // One went: still selecting, so Done stays to leave it.
    rerender(kind(DELETABLE))
    fireEvent.click(screen.getByText(COLLECTION_WORDS.done))
    expect(screen.getByText(DELETING.row)).toBeTruthy()
  })

  it("offers nothing while Studio's store isn't handed in, and says why", () => {
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("studio", "studio", DELETABLE, read(), NOW)}
        playing={null}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        unread={["studio"]}
        onDelete={vi.fn()}
      />
    )
    expect(screen.queryByText(DELETING.row)).toBeNull()
    expect(screen.getByText(DELETING.waitsOn("studio"))).toBeTruthy()
  })

  it("offers no Studio row while this phone's read isn't in, and says it is reading", () => {
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("studio", "studio", DELETABLE, read(), NOW)}
        playing={null}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        unread={null}
        onDelete={vi.fn()}
      />
    )
    expect(screen.queryByText(DELETING.row)).toBeNull()
    expect(screen.getByText(MY_DATA.phoneReading)).toBeTruthy()
  })

  it("offers a kind that waits on no store while this phone's read isn't in", () => {
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("reflection", "reflection", DELETABLE, read(), NOW)}
        playing={null}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        unread={null}
        onDelete={vi.fn()}
      />
    )
    expect(screen.getAllByText(DELETING.row).length).toBeGreaterThan(0)
  })

  it("badges each row something on the phone uses, and only those (INUSE)", () => {
    const [note] = DELETABLE.kept.notes
    const home: HomeReading = {
      kind: "read",
      kept: {
        kinds: [],
        weeks: [],
        notes: [
          note,
          { ...note, id: "t2", recordedAt: "2026-10-27T10:00:00.000Z" },
        ],
      },
    }
    const view = kindOf("reflection", "reflection", home, read(), NOW)
    const first = view.items.find((item) => item.id === "t1")
    if (first === undefined) throw new Error("t1's row")
    const use: TakeUse = {
      kind: "interview",
      week: "2026-w47",
      as: "answer",
    }
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={view}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        uses={{
          of: new Map([[first.id, [use, { ...use, as: "read" }]]]),
          unread: [],
          doubts: [],
        }}
      />
    )
    // One mark, the same for every kind of use, on the row in use alone.
    // An answer and a read of the one week are one thing using it.
    const marks = screen.getAllByRole("button", {
      name: new RegExp(`^${USE_WORDS.markName(1)}, the recording of `, "u"),
    })
    expect(marks).toHaveLength(1)
    // Tapped, it says what the sheet would: each use and what it loses.
    fireEvent.click(marks[0])
    expect(screen.getByText(whatLoses(use))).toBeTruthy()
    expect(screen.getByText(whatLoses({ ...use, as: "read" }))).toBeTruthy()
  })

  it("marks every row distinctly when a store couldn't be read, and never as unused (TU1)", () => {
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("reflection", "reflection", DELETABLE, read(), NOW)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        uses={{ of: new Map(), unread: ["videos"], doubts: [] }}
      />
    )
    fireEvent.click(
      screen.getAllByRole("button", {
        name: new RegExp(`^${USE_WORDS.uncheckedName}`, "u"),
      })[0]
    )
    expect(screen.getByText(USE_WORDS.unread(["videos"]))).toBeTruthy()
  })

  it("offers Delete… on a take of another kind home marks deletable (HEARD5)", () => {
    const onDelete = vi.fn()
    render(
      <MyDataRecordings
        onBy={vi.fn()}
        view={kindOf("reflection", "reflection", DELETABLE, read(), NOW)}
        playing={null}
        unread={[]}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onDelete={onDelete}
      />
    )
    fireEvent.click(screen.getAllByText(DELETING.row)[0])
    expect(onDelete).toHaveBeenCalledWith("reflection", [expect.any(String)])
  })
})

describe("the delete sheet (MD3)", () => {
  const asking: DeleteSheet = {
    kind: "asking",
    of: "studio",
    ids: ["t1"],
    uses: NO_USES,
    changed: false,
  }
  const spoken: TakeUse = {
    kind: "spoken",
    card: "c1",
    title: "Who I am",
    part: 1,
  }

  it("says plainly when nothing picks it, and stays light", () => {
    render(
      <DeleteSheetView sheet={asking} onConfirm={vi.fn()} onClose={vi.fn()} />
    )
    expect(screen.getByText(USE_WORDS.unused(1))).toBeTruthy()
    expect(screen.queryByText(USE_WORDS.inUseTitle)).toBeNull()
  })

  it("asks harder of a take in use: what uses it and what that loses, first (INUSE)", () => {
    const onConfirm = vi.fn()
    render(
      <DeleteSheetView
        sheet={{
          ...asking,
          ids: ["t1", "t2"],
          uses: { of: new Map([["t1", [spoken]]]), unread: [], doubts: [] },
        }}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(USE_WORDS.title(2, 1))).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toContain(whatLoses(spoken))
    expect(screen.queryByText(USE_WORDS.unused(2))).toBeNull()
    const buttons = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
    expect(buttons.indexOf(DELETING.keep(2))).toBeLessThan(
      buttons.indexOf(USE_WORDS.confirm(2))
    )
    fireEvent.click(screen.getByText(USE_WORDS.confirm(2)))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it("never says nothing picks it while checking, or with a store unread (TU1)", () => {
    const { unmount } = render(
      <DeleteSheetView
        sheet={{ ...asking, uses: null }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(USE_WORDS.checking)).toBeTruthy()
    expect(screen.queryByText(USE_WORDS.unused(1))).toBeNull()
    unmount()
    render(
      <DeleteSheetView
        sheet={{
          ...asking,
          uses: { of: new Map(), unread: ["videos"], doubts: [] },
        }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(USE_WORDS.unread(["videos"]))).toBeTruthy()
    expect(screen.getByText(USE_WORDS.uncheckedTitle)).toBeTruthy()
    expect(screen.queryByText(USE_WORDS.unused(1))).toBeNull()
  })

  it("says something started using it when it asks again", () => {
    render(
      <DeleteSheetView
        sheet={{
          ...asking,
          changed: "use",
          uses: { of: new Map([["t1", [spoken]]]), unread: [], doubts: [] },
        }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(USE_WORDS.changed)).toBeTruthy()
  })

  it("says what goes and what stays, and asks once with Keep it first", () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(
      <DeleteSheetView sheet={asking} onConfirm={onConfirm} onClose={onClose} />
    )
    expect(screen.getByText(DELETING.title("studio", 1))).toBeTruthy()
    for (const line of [...DELETING.goes(1), ...DELETING.stays("studio", 1)])
      expect(screen.getByText(line)).toBeTruthy()
    const buttons = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
    expect(buttons.indexOf(DELETING.keep(1))).toBeLessThan(
      buttons.indexOf(DELETING.confirm(1))
    )
    fireEvent.click(screen.getByText(DELETING.confirm(1)))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it("shows the receipt once home deleted it", () => {
    const sheet: DeleteSheet = {
      kind: "ended",
      of: "studio",
      ids: ["t1"],
      uses: NO_USES,
      end: endOf({
        kind: "answered",
        answers: [
          {
            id: "t1",
            answer: { status: 200, body: JSON.stringify({ receipt: RECEIPT }) },
          },
        ],
      }),
    }
    render(
      <DeleteSheetView sheet={sheet} onConfirm={vi.fn()} onClose={vi.fn()} />
    )
    expect(screen.getByText(DELETING.gone(1))).toBeTruthy()
    expect(
      screen.getByText("The recording and home's words for it")
    ).toBeTruthy()
    expect(screen.getByText("Its copy in Drive")).toBeTruthy()
    expect(screen.queryByText(DELETING.tryAgain)).toBeNull()
  })

  it("says nothing was deleted, with Try again only where home didn't answer", () => {
    const ended = (end: Parameters<typeof endOf>[0]): DeleteSheet => ({
      kind: "ended",
      of: "studio",
      ids: ["t1"],
      uses: NO_USES,
      end: endOf(end),
    })
    render(
      <DeleteSheetView
        sheet={ended({ kind: "unreachable" })}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(DELETING.nothing)).toBeTruthy()
    expect(screen.getByText(DELETING.tryAgain)).toBeTruthy()
    cleanup()
    render(
      <DeleteSheetView
        sheet={ended({
          kind: "answered",
          answers: [{ id: "t1", answer: { status: 409, body: "{}" } }],
        })}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(DELETING.nothing)).toBeTruthy()
    expect(screen.getByText(DELETING.kept(1, 1))).toBeTruthy()
    expect(screen.queryByText(DELETING.tryAgain)).toBeNull()
  })
})

describe("the Deleted page (MD3)", () => {
  it("says a week's middle take went when the week closed, and what stayed, on the Deleted page (IW14)", () => {
    const at = "2026-11-23T08:00:00.000Z"
    render(
      <MyDataReceipts
        state={{
          seq: 1,
          reading: {
            kind: "read",
            total: 1,
            receipts: [
              {
                ...RECEIPT,
                of: "interview",
                deletedAt: at,
                went: ["recording"],
                stayed: ["note", "words"],
              },
            ],
          },
        }}
      />
    )
    screen.getByText(RECEIPTS.closedLine(itemName(at)))
    screen.getByText(RECEIPTS.stayedLine(receiptParts(["note", "words"])))
    expect(screen.queryByText(RECEIPTS.deletedLine(itemName(at)))).toBeNull()
  })

  it("lists each receipt, and says when home can't list them yet", () => {
    render(
      <MyDataReceipts
        state={{
          seq: 1,
          reading: { kind: "read", receipts: [RECEIPT], total: 1 },
        }}
      />
    )
    expect(screen.getByText(/^Studio recording, recorded/)).toBeTruthy()
    expect(
      screen.getByText("Went: The recording and home's words for it")
    ).toBeTruthy()
    // The owner's own delete reads as one, with no line for what stayed.
    screen.getByText(RECEIPTS.deletedLine(itemName(RECEIPT.deletedAt)))
    expect(screen.queryByText(/^Stayed:/)).toBeNull()
    cleanup()
    render(<MyDataReceipts state={{ seq: 1, reading: { kind: "older" } }} />)
    expect(screen.getByRole("status").textContent).toContain("newer version")
    expect(screen.queryByText(RECEIPTS.empty)).toBeNull()
  })
})

describe("a receipt's edges (C2778)", () => {
  const show = (receipts: ReadonlyArray<Receipt>): void => {
    render(
      <MyDataReceipts
        about={{
          ...NO_SOURCES,
          videos: new Map([
            ["v1", { title: "The turn", scenes: [], takes: ["t1"] }],
          ]),
        }}
        state={{
          seq: 1,
          reading: { kind: "read", receipts, total: receipts.length },
        }}
      />
    )
  }

  it("lead to what it was said for, where this phone knows it, and to its kind's list", () => {
    show([RECEIPT])
    expect(screen.getByText("The turn").getAttribute("to")).toBe(
      "/journal/episodes/making"
    )
    expect(
      screen.getByText("Studio takes and idea answers").getAttribute("to")
    ).toBe("/settings/data/$kind")
  })

  it("are none for a kind this phone doesn't know, and nothing on the page deletes or selects", () => {
    show([{ ...RECEIPT, id: "t2", of: "hologram" }])
    expect(screen.queryByRole("link")).toBeNull()
    expect(document.querySelector("li a")).toBeNull()
    expect(
      screen.queryByRole("button", { name: COLLECTION_WORDS.select })
    ).toBeNull()
    expect(screen.queryByText(DELETING.row)).toBeNull()
  })
})

describe("on the phone", () => {
  it("reads the page on opening, is read again by a drag down, and stops playing on leaving", async () => {
    runtime.state = {
      seq: 1,
      phoneSeq: 1,
      page: { at: "overview" },
      every: null,
      list: "idle",
      home: HOME,
      phone: read(PHONE, ["studio"]),
      playing: null,
      fetching: false,
      missed: null,
    }
    const { unmount } = render(<DeviceMyData />)
    expect(runtime.open).toHaveBeenCalledWith({ at: "overview" }, null)
    // Studio's recordings on this phone aren't counted until they are handed in.
    expect(
      screen.getByText(/The Studio recordings on this phone aren't counted/)
    ).toBeTruthy()
    await expect(screenRefreshers.checkAll()).resolves.toEqual([])
    expect(runtime.checkAgain).toHaveBeenCalledTimes(1)
    unmount()
    expect(runtime.leave).toHaveBeenCalled()
    await screenRefreshers.checkAll()
    expect(runtime.checkAgain).toHaveBeenCalledTimes(1)
  })

  it("says it is reading until the runtime has its page, and asks nothing more as the view narrows", () => {
    runtime.state = {
      seq: 1,
      phoneSeq: 1,
      page: { at: "overview" },
      every: null,
      list: "idle",
      home: HOME,
      phone: read(PHONE),
      playing: null,
      fetching: false,
      missed: null,
    }
    const about = takeAbout({
      ideas: () => [],
      videos: () => Promise.resolve([]),
    })
    const at = (search: object): JSX.Element => (
      <DeviceRecordings
        kind="studio"
        search={{ ...search }}
        onBy={vi.fn()}
        about={about}
      />
    )
    const { rerender } = render(at({}))
    expect(screen.getByText(MY_DATA.figure.reading)).toBeTruthy()
    rerender(at({ week: "2026-10-26" }))
    // Narrower, it is the same page to home: nothing more is asked.
    expect(runtime.open).toHaveBeenCalledTimes(1)
    // What hasn't reached home is this phone's alone: home's list isn't read.
    rerender(at({ arrived: NOT_ARRIVED }))
    expect(runtime.open).toHaveBeenLastCalledWith(
      { at: "recordings", of: "studio", phoneOnly: true },
      null
    )
  })

  it("names a kind that doesn't exist, and reads nothing for it", () => {
    render(
      <DeviceRecordings
        kind="probe"
        search={{}}
        onBy={vi.fn()}
        about={takeAbout({
          ideas: () => [],
          videos: () => Promise.resolve([]),
        })}
      />
    )
    expect(screen.getByText(MY_DATA.kind.unknown)).toBeTruthy()
    expect(runtime.open).not.toHaveBeenCalled()
  })
})
