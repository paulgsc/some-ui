/**
 * @vitest-environment jsdom
 *
 * Settings' readout of what this phone keeps on home (LA15): it reads the
 * phone's own pairing and what each record says, sends nothing on its own,
 * says each record's state in its own words, and never says a voice note waits that this phone can't send (LA14). The
 * status page's rows for the same records (#2165) come from here too. Each
 * row's marks move with its record's runs, a pull's included (PULL3).
 */
import type * as ReactRouterModule from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link/model"
import type { SessionRecord } from "@/lib/tenant/types"
import type { Unsendable, VoiceRefusal } from "@/lib/voice-home/model"

const home = vi.hoisted(
  (): {
    sent: Array<{ method: string; url: string; body?: unknown }>
    record: string | null
    /** Whether this build can tell the phone of a morning run or a reply (RUN5). */
    noticeOffered: boolean
    /** The kind of notice an ask is under way for, or null. */
    noticeAsking: "run" | "reply" | null
    /** Each switch turned, as `kind:on`. */
    wanted: Array<string>
    unsent: Unsendable
    /** What home refused, and the notes Try again was pressed on (GWB23). */
    refused: Array<VoiceRefusal>
    retried: Array<string>
    voiceWaiting: number
    /** Runs the voice lane's exchange made. */
    runs: number
    /** Whether the voice lane's runs find home. */
    voiceAnswers: boolean
    /** The shell's watch of the voice lane, once a test mounts the shell. */
    watchVoice: (() => unknown) | null
  } => ({
    sent: [],
    record: JSON.stringify({ base: "https://home.example/api/v1", token: "t" }),
    noticeOffered: false,
    noticeAsking: null,
    wanted: [],
    unsent: { gone: 0 },
    refused: [],
    retried: [],
    voiceWaiting: 0,
    runs: 0,
    voiceAnswers: true,
    watchVoice: null,
  })
)

// The phone's build, which carries the pages these open.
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

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (call: {
    method: string
    url: string
    body?: unknown
  }): Promise<{ status: number; body: string }> => {
    home.sent.push(call)
    return Promise.resolve({ status: 200, body: "{}" })
  },
}))
vi.mock("@/lib/home-link/credential", () => ({
  nativeCredential: {
    read: (): Promise<{ record: string | null; lost: boolean }> =>
      Promise.resolve({ record: home.record, lost: false }),
  },
}))
vi.mock("@/lib/home-link/going", () => ({
  shelfOnPhone: (): Promise<unknown> => Promise.resolve({}),
  readPhone: (): Promise<unknown> =>
    Promise.resolve({ local: [], kept: [], cached: [] }),
  logGoing: (): Promise<Array<never>> => Promise.resolve([]),
  studioGoing: (): Promise<unknown> =>
    Promise.resolve({ sittings: [], reports: [] }),
  reflectionsGoing: (): Array<never> => [],
  letGoHeldReflections: (): void => undefined,
  promptsGoing: (): Array<never> => [],
  letGoHeldPrompts: (): void => undefined,
  notesGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  lensGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  koreanGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  koreanWaiting: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
}))
vi.mock("@/lib/jobs", async () => {
  const { EMPTY } = await import("@/lib/jobs/model")
  const made = (offered: boolean, asking: string | null): unknown => ({
    state: EMPTY,
    notice: { offered, asking, why: null },
  })
  // One snapshot per offer and ask, as `useSyncExternalStore` needs.
  const snapshots = new Map(
    [true, false].flatMap((o) =>
      [null, "run", "reply"].map((a) => [
        `${String(o)}:${String(a)}`,
        made(o, a),
      ])
    )
  )
  return {
    phoneJobs: (): unknown => ({
      getSnapshot: () =>
        snapshots.get(
          `${String(home.noticeOffered)}:${String(home.noticeAsking)}`
        ),
      subscribe: () => () => undefined,
      keeping: { outgoing: () => null },
      wantNotice: (kind: string, on: boolean) =>
        home.wanted.push(`${kind}:${String(on)}`),
    }),
  }
})
vi.mock("@/lib/tenant", () => ({
  useSessions: (): { data: Array<SessionRecord> } => ({ data: [] }),
}))
vi.mock("@/lib/home-link/voice", () => {
  const voiceLane = {
    id: "voice",
    urgency: (): string => "awaited",
    exchange: (): Promise<unknown> => {
      home.runs += 1
      // Home's silence as this test's module registry (renewed by
      // `vi.resetModules`) knows it.
      return home.voiceAnswers
        ? Promise.resolve({ kind: "synced" })
        : import("@/test-support/no-answer").then(({ noAnswer }) =>
            Promise.reject(noAnswer())
          )
    },
    revision: (): number => 0,
    subscribe: (): (() => void) => () => undefined,
    useCounts: (): unknown => ({
      held: { voice: 0 },
      refused: { voice: 0 },
      waiting: home.voiceWaiting,
      hidden: 0,
      pulled: true,
    }),
  } as const
  return {
    useUnsendable: (): Unsendable => home.unsent,
    useRefusals: (): unknown => ({
      refused: home.refused,
      retry: (id: string): void => {
        home.retried.push(id)
      },
    }),
    voiceLane,
    useVoiceHome: (): unknown => home.watchVoice?.() ?? null,
  }
})

afterEach(() => {
  cleanup()
  vi.resetModules()
  localStorage.clear()
  home.sent = []
  home.record = JSON.stringify({
    base: "https://home.example/api/v1",
    token: "t",
  })
  home.noticeOffered = false
  home.noticeAsking = null
  home.wanted = []
  home.unsent = { gone: 0 }
  home.refused = []
  home.retried = []
  home.voiceWaiting = 0
  home.runs = 0
  home.voiceAnswers = true
  home.watchVoice = null
})

async function mount(): Promise<void> {
  const { KeptOnHome } =
    await import("@/components/settings/device-kept-on-home")
  render(<KeptOnHome />)
  await act(() => Promise.resolve())
}

/** The Send now buttons that can be pressed now; every row keeps one. */
const sendable = (): Array<HTMLButtonElement> =>
  screen
    .getAllByRole<HTMLButtonElement>("button", { name: "Send now" })
    .filter((button) => !button.disabled)

describe("what this phone keeps on home", () => {
  it("says each record is kept on home once paired, and sends nothing", async () => {
    await mount()
    // Practice's six kinds, aph, the Jobs record, its files and its
    // interview weeks, voice notes, Studio's ideas, notes on episodes and videos, Rust Rounds' six
    // (weeks sent, pastes, rounds, the card log, what you asked the
    // routine for, the work you timed), how the app was used,
    // Clock's record and Quickfire's picks.
    expect(
      screen.getAllByText(/^Kept on home$|^None on home yet$/)
    ).toHaveLength(23)
    expect(home.sent).toEqual([])
  })

  it("says everything is only on this phone while it isn't paired", async () => {
    home.record = null
    await mount()
    // Quickfire's picks may be on home still, so its row doesn't say "only".
    expect(screen.getAllByText(/^Only on this phone$/)).toHaveLength(22)
    expect(screen.getAllByText("New ones stay here")).toHaveLength(1)
    expect(sendable()).toEqual([])
    expect(home.sent).toEqual([])
  })

  it("offers Send now for what waits, which asks for a run", async () => {
    home.voiceWaiting = 2
    await mount()
    expect(
      screen.getByText(
        /2 voice notes, ideas, episode notes and videos wait on this phone/
      )
    ).toBeTruthy()
    expect(home.runs).toBe(0)
    expect(sendable()).toHaveLength(1)
    const [send] = sendable()
    fireEvent.click(send)
    await waitFor(() => expect(home.runs).toBe(1))
  })

  it("names voice notes it can't send, and says nothing waits for them (LA14)", async () => {
    home.unsent = { gone: 1 }
    await mount()
    expect(
      screen.getByText(
        "1 voice note isn't on this phone any more, so it can't go to home."
      )
    ).toBeTruthy()
    expect(screen.queryByText(/wait/)).toBeNull()
    expect(sendable()).toEqual([])
  })

  it("lists each voice note home didn't take, says why, and offers Try again where it can help (GWB23)", async () => {
    const note = {
      id: "n1",
      of: "game" as const,
      ref: "401772981",
      at: "2026-12-07T21:04:00.000Z",
      contentType: "audio/webm",
    }
    home.refused = [
      { id: "n1", why: "x", because: "fields", note },
      { id: "n2", why: "x", because: "too-long", note: { ...note, id: "n2" } },
      {
        id: "n3",
        why: "x",
        because: "gone",
        note: { ...note, id: "n3" },
        retrying: true,
      },
    ]
    await mount()
    expect(screen.getByText("Voice notes home didn't take")).toBeTruthy()
    expect(
      screen.getByText(/home couldn't read what it's about\.$/)
    ).toBeTruthy()
    // Each opens its kind in My data: those home didn't take, or, tried
    // again, all of them, since it isn't among those any more.
    const ways = screen
      .getAllByText(/^A game bite recorded/)
      .map((line) => [line.getAttribute("params"), line.getAttribute("search")])
    expect(ways).toEqual([
      ['{"kind":"game"}', '{"show":"refused"}'],
      ['{"kind":"game"}', '{"show":"refused"}'],
      ['{"kind":"game"}', "{}"],
    ])
    const tryAgain = screen.getAllByRole("button", { name: "Try again" })
    // A note longer than home keeps would be refused again, and one tried
    // again already says it goes with the next send.
    expect(tryAgain).toHaveLength(1)
    expect(screen.getByText("Goes again with the next send.")).toBeTruthy()
    act(() => {
      tryAgain[0]?.click()
    })
    expect(home.retried).toEqual(["n1"])
    expect(
      screen.getByText(
        "Each stays listed here. To remove a recording for good, delete it where you recorded it."
      )
    ).toBeTruthy()
    // Nothing here deletes.
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull()
  })

  it("offers each notice under the Jobs record, where this build can be told", async () => {
    await mount()
    expect(screen.queryByRole("switch")).toBeNull()
    cleanup()
    home.noticeOffered = true
    await mount()
    const run = screen.getByRole("switch", {
      name: "Tell me when the morning run is in",
    })
    const reply = screen.getByRole("switch", {
      name: "Tell me when a reply waits on me",
    })
    expect(
      screen.getByText(/Google carries it, so it says only that\./)
    ).toBeTruthy()
    expect(screen.getByText(/says only that a reply waits/)).toBeTruthy()
    fireEvent.click(reply)
    fireEvent.click(run)
    expect(home.wanted).toEqual(["reply:true", "run:true"])
    expect(home.sent).toEqual([])
  })

  it("says it is asking Android, with Not now, which turns the switch back off (WT1)", async () => {
    home.noticeOffered = true
    home.noticeAsking = "run"
    await mount()
    expect(screen.getByText("Asking Android…")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(home.wanted).toEqual(["run:false"])
  })
})

/** The status page's rows, as `useLaneRows` gives them now. */
async function rows(): Promise<{
  rows: ReadonlyArray<{ id: string; line: string; mark: unknown }>
  pairing: Pairing
}> {
  const { useLaneRows } =
    await import("@/components/settings/device-kept-on-home")
  const seen: Array<ReturnType<typeof useLaneRows>> = []
  const Probe = (): null => {
    seen.push(useLaneRows())
    return null
  }
  render(<Probe />)
  await act(() => Promise.resolve())
  const last = seen.at(-1)
  if (last === undefined) throw new Error("no rows")
  return last
}

describe("the status page's rows", () => {
  it("says aph shows how it went once its screen opens, never up to date", async () => {
    const board = await rows()
    expect(board.rows.find((r) => r.id === "aph")).toMatchObject({
      line: "How its last send went shows once aph opens.",
      mark: { kind: "lane", where: "kept", how: null },
    })
    expect(board.pairing.kind).toBe("paired")
  })
})

describe("a pull on Settings (PULL3)", () => {
  /** How voice notes' last exchange went, as their row's mark draws it. */
  const voiceHow = (): string | null =>
    screen
      .getByText("Voice notes")
      .closest("li")
      ?.querySelector("[data-how]")
      ?.getAttribute("data-how") ?? null

  it("moves a record's marks once home answers it again", async () => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    })
    home.voiceAnswers = false
    // The shell watches the voice lane as `useVoiceHome` does.
    const { useLaneHome } = await import("@/lib/home-link/lanes")
    const { voiceLane } = await import("@/lib/home-link/voice")
    home.watchVoice = function useShellVoice(): unknown {
      return useLaneHome(voiceLane)
    }
    const { HomeLanes } = await import("@/components/device-home-glyph")
    const { KeptOnHome } =
      await import("@/components/settings/device-kept-on-home")
    render(
      <>
        <HomeLanes />
        <KeptOnHome />
      </>
    )
    await waitFor(() => expect(voiceHow()).toBe("no-answer"))
    const runs = home.runs

    home.voiceAnswers = true
    const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
    await act(() => screenRefreshers.checkAll())
    expect(home.runs).toBe(runs + 1)
    expect(voiceHow()).toBe("current")
  })
})
