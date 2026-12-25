import { COLLECTION_WORDS } from "@some-ui/shared"
import type { Player } from "@some-ui/voice-capture"
import {
  AttentionWayIn,
  TakeReconcile,
} from "@soundbites/components/take-reconcile"
import { HEAR_AGAIN_WORDS } from "@soundbites/lib/hear-again/words"
import { takeName } from "@soundbites/lib/reconcile/kind"
import type {
  ActAnswer,
  AttentionRead,
  AttentionTake,
} from "@soundbites/lib/reconcile/model"
import type { ReconcileHome } from "@soundbites/lib/reconcile/runtime"
import type { SourcePage } from "@soundbites/lib/reconcile/source"
import { RECONCILE_WORDS } from "@soundbites/lib/reconcile/words"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const W = RECONCILE_WORDS
const H = HEAR_AGAIN_WORDS
const AT = "2026-11-10T09:00:00.000Z"

const GARBLED: AttentionTake = {
  id: "r1",
  of: "rust-round",
  ref: "w46:QM-311",
  recordedAt: AT,
  heard: "the bar oh checker",
  verdict: {
    kind: "garbled",
    reasons: ["sparse", "off_language"],
    rule: "heard-1",
    language: { heard: "pt", expected: "en" },
  },
  hearAgain: null,
}

const FAILED: AttentionTake = {
  id: "s1",
  of: "studio",
  ref: "ep04:s3:2",
  recordedAt: AT,
  heard: null,
  verdict: {
    kind: "failed",
    reasons: ["deadline"],
    rule: "heard-1",
    language: null,
  },
  hearAgain: { open: true, hearing: false, askAgainAt: null },
}

const listed = (takes: ReadonlyArray<AttentionTake>): AttentionRead => ({
  kind: "read",
  page: { takes, total: takes.length },
})

const quietPlayer: Player = {
  play: () => ({ ended: new Promise(() => undefined), stop: () => undefined }),
}

function home(
  read: AttentionRead,
  act: ReconcileHome["act"] = () => Promise.resolve("kept"),
  hearAgain: ReconcileHome["hearAgain"] = () =>
    Promise.resolve({ kind: "notTaken" })
): ReconcileHome {
  return {
    takes: () => Promise.resolve(read),
    audio: () => Promise.resolve(null),
    act,
    hearAgain,
  }
}

const settle = (): Promise<void> => act(() => Promise.resolve())

/** The build's link to a source page, as a plain anchor. */
const Link = ({
  page,
  className,
  children,
}: {
  page: SourcePage
  className?: string
  children: React.ReactNode
}): React.ReactNode => (
  <a href={`#${page}`} className={className}>
    {children}
  </a>
)

/** An act's button, as a screen reader names it on `take`. */
const named = (label: string, take: AttentionTake): string =>
  W.actName(label, takeName(take))

describe("Takes › Needs your attention (HEARD3)", () => {
  it("lists every take under a chip for each code it carries, each saying every code", async () => {
    render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED, GARBLED])), player: quietPlayer }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    const chips = screen.getByRole("group", { name: COLLECTION_WORDS.filters })
    // Each code a listed take carries has its chip (owner, #3070).
    for (const code of ["sparse", "off_language", "deadline"] as const) {
      expect(within(chips).getByText(W.codes[code].name)).toBeTruthy()
    }
    expect(screen.getAllByText(W.codes.sparse.name).length).toBeGreaterThan(1)
    expect(screen.getByText(W.heardAs("pt", "en"))).toBeTruthy()
    expect(screen.getByText(W.neverHeard)).toBeTruthy()
  })

  it("shows only the takes carrying a code once its chip is picked", async () => {
    render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED, GARBLED])), player: quietPlayer }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    const chips = screen.getByRole("group", { name: COLLECTION_WORDS.filters })
    fireEvent.click(within(chips).getByText(W.codes.deadline.name))
    expect(screen.queryByText("“the bar oh checker”")).toBeNull()
    expect(screen.getByText(W.neverHeard)).toBeTruthy()
  })

  it("shows only the takes asked for, under its line, and what it says once none is left (RETRY)", async () => {
    const view = render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED, GARBLED])), player: quietPlayer }}
        pair={null}
        Link={Link}
        only={{
          ids: new Set(["r1"]),
          banner: <p>The take an essay waits on</p>,
          empty: <p>None of them waits on you now.</p>,
        }}
      />
    )
    await settle()
    expect(screen.getByText("The take an essay waits on")).toBeTruthy()
    expect(screen.getByText("“the bar oh checker”")).toBeTruthy()
    expect(screen.queryByText(W.neverHeard)).toBeNull()
    expect(screen.queryByText("None of them waits on you now.")).toBeNull()
    view.unmount()
    render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED])), player: quietPlayer }}
        pair={null}
        Link={Link}
        only={{
          ids: new Set(["r1"]),
          banner: <p>The take an essay waits on</p>,
          empty: <p>None of them waits on you now.</p>,
        }}
      />
    )
    await settle()
    expect(screen.getByText("None of them waits on you now.")).toBeTruthy()
    expect(screen.queryByText(W.neverHeard)).toBeNull()
    expect(screen.queryByText(W.none)).toBeNull()
  })

  it("never says none of the takes asked for waits while home listed only some (RETRY)", async () => {
    render(
      <TakeReconcile
        ports={{
          home: home({ kind: "read", page: { takes: [FAILED], total: 101 } }),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
        only={{
          ids: new Set(["r1"]),
          banner: <p>The take an essay waits on</p>,
          empty: <p>None of them waits on you now.</p>,
        }}
      />
    )
    await settle()
    expect(screen.queryByText("None of them waits on you now.")).toBeNull()
    expect(screen.getByText(W.noneShown(101))).toBeTruthy()
  })

  it("offers Delete… only on a kind the build deletes, and says the rest are kept for good", async () => {
    const onDelete = vi.fn()
    render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED, GARBLED])), player: quietPlayer }}
        pair={null}
        Link={Link}
        deletable={(take) => take.of === "studio"}
        onDelete={onDelete}
      />
    )
    await settle()
    expect(
      screen.queryByRole("button", { name: named(W.acts.delete, GARBLED) })
    ).toBeNull()
    fireEvent.click(
      screen.getByRole("button", { name: named(W.acts.delete, FAILED) })
    )
    expect(onDelete).toHaveBeenCalledWith(FAILED)
    expect(screen.getAllByText(W.keptForGood)).toHaveLength(1)
  })

  it("drops a take once home kept the act, and leaves it when home didn't", async () => {
    let answer: ActAnswer = "notTaken"
    const sent: Array<[string, string]> = []
    render(
      <TakeReconcile
        ports={{
          home: home(listed([GARBLED]), (id, act) => {
            sent.push([id, act])
            return Promise.resolve(answer)
          }),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: named(W.acts.again, GARBLED) })
    )
    await settle()
    expect(sent).toEqual([["r1", "again"]])
    expect(screen.getByText(W.notTaken)).toBeTruthy()
    expect(screen.getByText("“the bar oh checker”")).toBeTruthy()
    answer = "kept"
    fireEvent.click(
      screen.getByRole("button", { name: named(W.acts.keep, GARBLED) })
    )
    await settle()
    expect(screen.queryByText("“the bar oh checker”")).toBeNull()
    expect(screen.getByText(W.done.keep)).toBeTruthy()
    expect(screen.getByText(W.none)).toBeTruthy()
  })

  it("asks home to try a take again where home will, keeps it listed, and says when it can be asked again (#3339)", async () => {
    const LATER = "2026-11-21T15:00:00.000Z"
    const sent: Array<string> = []
    render(
      <TakeReconcile
        ports={{
          home: home(listed([FAILED, GARBLED]), undefined, (id) => {
            sent.push(id)
            return Promise.resolve({ kind: "snoozed", askAgainAt: LATER })
          }),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    // Only the take home will hear again offers it.
    expect(
      screen.queryByRole("button", { name: named(H.ask, GARBLED) })
    ).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: named(H.ask, FAILED) }))
    await settle()
    expect(sent).toEqual(["s1"])
    expect(screen.getByText(H.said.snoozed)).toBeTruthy()
    expect(screen.getByText(H.askAgainAt(LATER))).toBeTruthy()
    // Asked too soon, it is withdrawn, and the line says when it comes back.
    expect(
      screen.queryByRole("button", { name: named(H.ask, FAILED) })
    ).toBeNull()
    expect(screen.getByText(W.neverHeard)).toBeTruthy()
  })

  it("says why a take home no longer holds left the list when it was asked of again (#3339)", async () => {
    render(
      <TakeReconcile
        ports={{
          home: home(listed([FAILED, GARBLED]), undefined, () =>
            Promise.resolve({ kind: "settled" })
          ),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(screen.getByRole("button", { name: named(H.ask, FAILED) }))
    await settle()
    expect(screen.queryByText(W.neverHeard)).toBeNull()
    expect(screen.getByText(H.said.settled)).toBeTruthy()
  })

  it("relates a take across to the page it can be said again from (#3339)", async () => {
    const asked: AttentionTake = {
      ...GARBLED,
      id: "i1",
      of: "interview",
      ref: "2026-w46:a-time-you",
    }
    render(
      <TakeReconcile
        ports={{ home: home(listed([asked, FAILED])), player: quietPlayer }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    const back = screen.getAllByRole("link", { name: W.source.question })
    expect(back).toHaveLength(1)
    expect(back[0]?.getAttribute("href")).toBe("#question:a-time-you:2026-w46")
  })

  it("keeps a selection at once, each through Keep, and says how many (C2654)", async () => {
    const sent: Array<[string, string]> = []
    render(
      <TakeReconcile
        ports={{
          // Home lists 2 of the 4 waiting: once both are kept, the list is
          // gone, and the page says how many.
          home: home(
            { kind: "read", page: { takes: [FAILED, GARBLED], total: 4 } },
            (id, act) => {
              sent.push([id, act])
              return Promise.resolve("kept")
            }
          ),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    for (const take of [FAILED, GARBLED]) {
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: COLLECTION_WORDS.selectName(takeName(take)),
        })
      )
    }
    fireEvent.click(screen.getByRole("button", { name: /Keep as they are/ }))
    for (let n = 0; n < 6; n += 1) await settle()
    expect([...sent].sort()).toEqual([
      ["r1", "keep"],
      ["s1", "keep"],
    ])
    expect(screen.getByText(W.many.kept(2))).toBeTruthy()
    expect(screen.getByText(W.noneShown(2))).toBeTruthy()
    // One notice says it: the take's own "kept" was closed.
    expect(screen.queryByText(W.done.keep)).toBeNull()
  })

  it("says once what a Keep on many did while the list still shows (C2654)", async () => {
    render(
      <TakeReconcile
        ports={{ home: home(listed([FAILED, GARBLED])), player: quietPlayer }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: COLLECTION_WORDS.selectName(takeName(GARBLED)),
      })
    )
    fireEvent.click(screen.getByRole("button", { name: /Keep as they are/ }))
    for (let n = 0; n < 6; n += 1) await settle()
    expect(screen.getAllByText(W.many.kept(1))).toHaveLength(1)
    expect(screen.queryByText(W.done.keep)).toBeNull()
    expect(screen.getByText(W.neverHeard)).toBeTruthy()
  })

  it("says a Keep on many's wait once, by the collection (C2654)", async () => {
    render(
      <TakeReconcile
        ports={{
          home: home(
            listed([FAILED, GARBLED]),
            () => new Promise<ActAnswer>(() => undefined)
          ),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: COLLECTION_WORDS.select })
    )
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: COLLECTION_WORDS.selectName(takeName(GARBLED)),
      })
    )
    fireEvent.click(screen.getByRole("button", { name: /Keep as they are/ }))
    await settle()
    expect(screen.getByText(W.many.keeping(1))).toBeTruthy()
    expect(screen.queryByText(W.acting)).toBeNull()
  })

  it("does nothing on a tap while home is told of another act", async () => {
    const onDelete = vi.fn()
    render(
      <TakeReconcile
        ports={{
          home: home(
            listed([FAILED, GARBLED]),
            () => new Promise<ActAnswer>(() => undefined)
          ),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
        deletable={(take) => take.of === "studio"}
        onDelete={onDelete}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: named(W.acts.keep, GARBLED) })
    )
    await settle()
    expect(screen.getByText(W.acting)).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: named(W.acts.delete, FAILED) })
    )
    expect(onDelete).not.toHaveBeenCalled()
  })

  it("stops what plays once a chip hides its take", async () => {
    const stop = vi.fn()
    render(
      <TakeReconcile
        ports={{
          home: {
            ...home(listed([FAILED, GARBLED])),
            audio: () => Promise.resolve(new Blob(["a"])),
          },
          player: {
            play: () => ({ ended: new Promise(() => undefined), stop }),
          },
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    fireEvent.click(
      screen.getByRole("button", { name: W.play(takeName(FAILED)) })
    )
    await settle()
    await settle()
    expect(
      screen.getByRole("button", { name: W.stop(takeName(FAILED)) })
    ).toBeTruthy()
    const chips = screen.getByRole("group", { name: COLLECTION_WORDS.filters })
    fireEvent.click(within(chips).getByText(W.codes.sparse.name))
    await settle()
    expect(stop).toHaveBeenCalled()
  })

  it("drops a take the build's delete path deleted", async () => {
    let tell: (ids: ReadonlyArray<string>) => void = () => undefined
    render(
      <TakeReconcile
        ports={{
          home: home(listed([FAILED, GARBLED])),
          player: quietPlayer,
          deletes: (listener) => {
            tell = listener
            return (): void => undefined
          },
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    act(() => tell(["s1"]))
    expect(screen.queryByText(W.neverHeard)).toBeNull()
    expect(screen.getByText(W.shown(1, 1))).toBeTruthy()
  })

  it("never says nothing waits while home counts takes this phone can't show", async () => {
    render(
      <TakeReconcile
        ports={{
          home: home({ kind: "read", page: { takes: [], total: 3 } }),
          player: quietPlayer,
        }}
        pair={null}
        Link={Link}
      />
    )
    await settle()
    expect(screen.queryByText(W.none)).toBeNull()
    expect(screen.getByText(W.noneShown(3))).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })

  it("shows the way in only while a take waits, with how many", async () => {
    const wayIn = (body: React.ReactNode): React.ReactNode => (
      <a href="#attention">{body}</a>
    )
    const { unmount } = render(
      <AttentionWayIn
        ports={{ home: home(listed([GARBLED])), player: quietPlayer }}
        wayIn={wayIn}
      />
    )
    await settle()
    expect(screen.getByText(W.wayIn(1))).toBeTruthy()
    unmount()
    render(
      <AttentionWayIn
        ports={{ home: home(listed([])), player: quietPlayer }}
        wayIn={wayIn}
      />
    )
    await settle()
    expect(screen.queryByRole("link")).toBeNull()
  })
})
