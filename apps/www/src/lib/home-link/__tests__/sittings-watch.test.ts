/**
 * @vitest-environment jsdom
 *
 * The sittings' leaving as the app wires it (LG2, #4277): the Rust Rounds
 * lane's watch has the backlog go in the lane's runs from the app's start,
 * asking home once for what was played when the phone doesn't hold it yet,
 * and not before the pairing is known.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import type { Session } from "@some-ui/rust-rounds"
import { keptRounds } from "@some-ui/rust-rounds"
import { beforeEach, expect, it, vi } from "vitest"
import type { Lane } from "@/lib/home-link/lanes"
import type * as RustRoundsModule from "@/lib/rust-rounds"

const link = vi.hoisted(
  (): {
    pairing: unknown
    listeners: Set<() => void>
    asked: Array<string>
    answers: (path: string) => unknown
  } => ({
    pairing: null,
    listeners: new Set(),
    asked: [],
    answers: () => null,
  })
)
vi.mock("@/lib/home-link/index", async (original) => ({
  ...(await original<object>()),
  pairing: (): unknown => link.pairing,
  homeLink: (): unknown => ({
    subscribe: (listener: () => void) => {
      link.listeners.add(listener)
      return (): void => void link.listeners.delete(listener)
    },
    getSnapshot: () => ({ link: { kind: "unpaired" } }),
    keep: async (
      run: (
        send: (method: string, path: string) => Promise<HomeAnswer>
      ) => Promise<unknown>
    ): Promise<unknown> => ({
      kind: "done",
      value: await run((method, path) => {
        link.asked.push(`${method} ${path}`)
        const body = link.answers(path)
        return Promise.resolve(
          body === null
            ? { status: 503, body: "" }
            : { status: 200, body: JSON.stringify(body) }
        )
      }),
    }),
  }),
}))

const voice = vi.hoisted(
  (): {
    held: ReadonlySet<string>
    onPhone: ReadonlyArray<string>
    /** The ids of the audio here, listed or not. */
    stored: ReadonlyArray<string>
    listeners: Set<() => void>
    /** How the desk answers that it has read its notes: at once, unless a test says. */
    whenRead: (then: (read: boolean) => void) => void
  } => ({
    held: new Set(),
    onPhone: [],
    stored: [],
    listeners: new Set(),
    whenRead: (then) => then(true),
  })
)
vi.mock("@/lib/home-link/voice-held", async (original) => ({
  ...(await original<object>()),
  heldIds: (): ReadonlySet<string> => voice.held,
  onVoiceHeld: (listener: () => void) => {
    voice.listeners.add(listener)
    return (): void => void voice.listeners.delete(listener)
  },
}))
vi.mock("@/lib/rust-rounds", async (original) => {
  const actual = await original<typeof RustRoundsModule>()
  return {
    ...actual,
    rustRoundsDesk: {
      ...actual.rustRoundsDesk,
      kept: (): unknown => voice.onPhone.map((id) => ({ id })),
      stored: (): Promise<unknown> => Promise.resolve(voice.stored),
      whenRead: (then: (read: boolean) => void): void => voice.whenRead(then),
    },
  }
})
const run = vi.hoisted((): { does: () => void } => ({ does: () => undefined }))
vi.mock("@/lib/home-link/rust-kept", async (original) => ({
  ...(await original<object>()),
  exchangeRustRoundsLane: (): Promise<unknown> => {
    run.does()
    return Promise.resolve({ kind: "synced" })
  },
}))

const LOG = "some-ui:rust-rounds.log"
const PLAYED = "GET /rust-round-log/played"
const CARD = { round: "indexing-01", card: "a", at: "2026-12-20T09:00:00.000Z" }
const SITTING: Session = {
  id: "s1",
  startedAt: CARD.at,
  cards: [
    {
      ...CARD,
      picked: null,
      note: null,
      refines: null,
      skipped: false,
      rustc: null,
    },
  ],
  pinned: [],
  fromMyDesk: [],
  tutorGuessedWrong: [],
}
const logged = (): number => keptRounds(localStorage).open().log.sessions.length

/** Home remembered to hold `sessions`, as `pairing` heard it. */
async function homeHolds(
  sessions: ReadonlyArray<Session>,
  under = "p1"
): Promise<void> {
  const { rememberSent, readSent } = await import("@/lib/home-link/sent")
  const { fingerprintOf } = await import("@some-ui/core-utils")
  const { sittingItem } = await import("@some-ui/rust-rounds")
  rememberSent(localStorage, readSent(localStorage, under), {
    roundLog: Object.fromEntries(
      sessions.map((each) => [each.id, fingerprintOf(sittingItem(each).wire)])
    ),
  })
}

/** What the lane sends reaches: it keeps each, and gives it back. */
const atHome = new Map<string, string>()
/** Each call the lane made. */
let sent: Array<string> = []
const answering: HomeCall = (method, path, body) => {
  sent.push(`${method} ${path}`)
  if (method === "PUT") {
    atHome.set(path, String(body))
    return Promise.resolve({ status: 201, body: "{}" })
  }
  const text = atHome.get(path)
  return Promise.resolve(
    text === undefined ? { status: 404, body: "" } : { status: 200, body: text }
  )
}

const under = (): string | null => {
  const { pairing } = link
  return typeof pairing === "object" &&
    pairing !== null &&
    "id" in pairing &&
    typeof pairing.id === "string"
    ? pairing.id
    : null
}

/** `lane` watched and run as `./lanes` does: whenever its record has moved. */
function running(lane: Lane): () => void {
  let ran = lane.revision()
  let isBusy = false
  let runs = 0
  const go = async (): Promise<void> => {
    if (isBusy) return
    isBusy = true
    for (
      let id = under();
      id !== null && lane.revision() !== ran;
      id = under()
    ) {
      ran = lane.revision()
      runs += 1
      if (runs > 20) throw new Error("the lane never settles")
      await lane.exchange(answering, { pairing: id, stands: () => true })
    }
    isBusy = false
  }
  return lane.subscribe(() => void go())
}

/** The app starting, on what `localStorage` holds; returns its stop. */
async function launch(
  held: ReadonlyArray<Session> = [SITTING]
): Promise<() => void> {
  vi.resetModules()
  if (held.length > 0) await homeHolds(held)
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  return running(rustRoundsLane)
}
const later = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))
const keep = (session: Session): void =>
  localStorage.setItem(
    LOG,
    JSON.stringify({ schema: "some-ui.rust-round-log/1", sessions: [session] })
  )

beforeEach(() => {
  localStorage.clear()
  atHome.clear()
  sent = []
  link.listeners.clear()
  link.asked = []
  link.answers = (): null => null
  link.pairing = { kind: "paired", id: "p1" }
  voice.held = new Set()
  voice.onPhone = []
  voice.stored = []
  voice.whenRead = (then): void => then(true)
  voice.listeners.clear()
  run.does = (): void => undefined
  keep(SITTING)
})

const played = {
  cards: [{ round: CARD.round, card: CARD.card, lastAt: CARD.at }],
  notes: [],
  pastes: [],
}

it("lets go what a run came to hold, as the lane's run ends", async () => {
  link.answers = (): unknown => played
  const stop = await launch([])
  await later()
  expect(logged()).toBe(1)
  await homeHolds([SITTING])
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  await rustRoundsLane.exchange(answering, {
    pairing: "p1",
    stands: () => true,
  })
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("keeps one home holds an earlier version of", async () => {
  link.answers = (): unknown => played
  const stop = await launch([{ ...SITTING, cards: [] }])
  await later()
  expect(logged()).toBe(1)
  stop()
})

it("keeps one whose recording is still here, until home has it", async () => {
  const said = {
    ...SITTING,
    cards: SITTING.cards.map((card) => ({ ...card, note: "n1" })),
  }
  keep(said)
  voice.onPhone = ["n1"]
  link.answers = (): unknown => ({ ...played, notes: ["n1"] })
  const stop = await launch([said])
  // Home's answer is read, for its next start.
  const { refreshRoundsPlayed } =
    await import("@/lib/home-link/round-played-copy")
  await refreshRoundsPlayed()
  expect(logged()).toBe(1)
  voice.held = new Set(["n1"])
  for (const listener of voice.listeners) listener()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("keeps one that names a recording until the phone has read which it has, asking again where it couldn't, and lets the rest go (LG2)", async () => {
  const said = {
    ...SITTING,
    cards: SITTING.cards.map((card) => ({ ...card, note: "n1" })),
  }
  localStorage.setItem(
    LOG,
    JSON.stringify({
      schema: "some-ui.rust-round-log/1",
      sessions: [said, { ...SITTING, id: "s2" }],
    })
  )
  link.answers = (): unknown => ({ ...played, notes: ["n1"] })
  const asked: Array<(read: boolean) => void> = []
  voice.whenRead = (then): void => void asked.push(then)
  const stop = await launch([said, { ...SITTING, id: "s2" }])
  // The desk's list lacks the note, and may only not have read it yet.
  await vi.waitFor(() => expect(logged()).toBe(1))
  expect([...atHome.keys()]).toEqual(["/rust-round-log/sessions/s2"])
  expect(asked).toHaveLength(1)
  for (const then of asked.splice(0)) then(false)
  await later()
  expect(logged()).toBe(1)
  // Looked again, it is asked again; then read, the note is here and waits.
  for (const listener of voice.listeners) listener()
  expect(asked.length).toBeGreaterThan(0)
  voice.onPhone = ["n1"]
  for (const then of asked.splice(0)) then(true)
  await later()
  expect(logged()).toBe(1)
  voice.held = new Set(["n1"])
  for (const listener of voice.listeners) listener()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("keeps one whose recording is here with no row this build can read, until home has it (LG2)", async () => {
  const said = {
    ...SITTING,
    cards: SITTING.cards.map((card) => ({ ...card, note: "n1" })),
  }
  keep(said)
  voice.stored = ["n1"]
  link.answers = (): unknown => ({ ...played, notes: ["n1"] })
  const stop = await launch([said])
  await later()
  await later()
  expect(logged()).toBe(1)
  voice.held = new Set(["n1"])
  const { refreshRoundsPlayed } =
    await import("@/lib/home-link/round-played-copy")
  await refreshRoundsPlayed()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("lets one go as soon as the phone has read that its recording isn't here", async () => {
  const said = {
    ...SITTING,
    cards: SITTING.cards.map((card) => ({ ...card, note: "n1" })),
  }
  keep(said)
  link.answers = (): unknown => ({ ...played, notes: ["n1"] })
  const asked: Array<(read: boolean) => void> = []
  voice.whenRead = (then): void => void asked.push(then)
  const stop = await launch([said])
  await later()
  await later()
  expect(logged()).toBe(1)
  for (const then of asked.splice(0)) then(true)
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("keeps it readable here, and says some is elsewhere once unpaired or paired with another home, not the same one", async () => {
  link.answers = (): unknown => played
  const stop = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  const [{ roundLogFromHome }, { roundsPlayedAtHome }] = await Promise.all([
    import("@/lib/home-link/round-log-copy"),
    import("@/lib/home-link/round-played-copy"),
  ])
  const missing = (): unknown => roundsPlayedAtHome.getSnapshot().missing.cards
  expect(roundLogFromHome()).toMatchObject([{ id: "s1" }])
  expect(missing()).toBeNull()
  // What is remembered of this home, lost: they still left for it.
  const sent = localStorage.getItem("some-ui.home.sent.v1") ?? ""
  localStorage.removeItem("some-ui.home.sent.v1")
  expect(missing()).toBeNull()
  localStorage.setItem("some-ui.home.sent.v1", sent)
  link.pairing = { kind: "unpaired" }
  expect(missing()).toBe("elsewhere")
  link.pairing = { kind: "paired", id: "p2" }
  expect(missing()).toBe("unheard")
  const { refreshRoundsPlayed } =
    await import("@/lib/home-link/round-played-copy")
  await refreshRoundsPlayed()
  expect(missing()).toBe("elsewhere")
  stop()
})

it("knows the home they left for again, by what is remembered at the start or by its list as Rust Rounds opens", async () => {
  link.answers = (): unknown => played
  const first = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  first()
  const missing = async (): Promise<unknown> => {
    const { roundsPlayedAtHome, refreshRoundsPlayed } =
      await import("@/lib/home-link/round-played-copy")
    await refreshRoundsPlayed()
    return roundsPlayedAtHome.getSnapshot().missing.cards
  }
  // The same home and account, paired anew: its memory was carried over.
  link.pairing = { kind: "paired", id: "p2" }
  await homeHolds([SITTING], "p2")
  const second = await launch([])
  expect(await missing()).toBeNull()
  second()

  // Another home between, so nothing is remembered of the first.
  localStorage.removeItem("some-ui.home.sent.v1")
  link.pairing = { kind: "paired", id: "p3" }
  const third = await launch([])
  expect(await missing()).toBe("elsewhere")
  const { watchRoundLog } = await import("@/lib/home-link/round-log-copy")
  link.answers = (path): unknown =>
    path === "/rust-round-log/sessions"
      ? { sessions: [{ id: "other", sha256: "x", startedAt: CARD.at }] }
      : played
  watchRoundLog()()
  await vi.waitFor(() =>
    expect(link.asked).toContain("GET /rust-round-log/sessions/other")
  )
  expect(await missing()).toBe("elsewhere")
  link.answers = (path): unknown =>
    path === "/rust-round-log/sessions"
      ? { sessions: [{ id: "s1", sha256: "x", startedAt: CARD.at }] }
      : played
  watchRoundLog()()
  await vi.waitFor(async () => expect(await missing()).toBeNull())
  third()
})

it("sends one again that home's list lacks, as Rust Rounds opens, and not on a list that fails", async () => {
  link.answers = (): unknown => played
  vi.resetModules()
  await homeHolds([SITTING])
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  const wanted = vi.fn()
  const stops = [running(rustRoundsLane), rustRoundsLane.subscribe(wanted)]
  await vi.waitFor(() => expect(logged()).toBe(0))
  const { watchRoundLog } = await import("@/lib/home-link/round-log-copy")
  link.answers = (): null => null
  watchRoundLog()()
  await later()
  await later()
  expect(logged()).toBe(0)
  wanted.mockClear()
  link.answers = (path): unknown =>
    path === "/rust-round-log/sessions" ? { sessions: [] } : null
  watchRoundLog()()
  await vi.waitFor(() => expect(logged()).toBe(1))
  await vi.waitFor(() => expect(wanted).toHaveBeenCalled())
  for (const stop of stops) stop()
})

it("moves the lane's revision for one it offers though the log is as it was", async () => {
  // Never heard what was played, so the sitting is still in the log.
  const stop = await launch()
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  const { watchRoundLog } = await import("@/lib/home-link/round-log-copy")
  await vi.waitFor(() => expect(link.asked).toContain(PLAYED))
  const before = rustRoundsLane.revision()
  link.answers = (path): unknown =>
    path === "/rust-round-log/sessions" ? { sessions: [] } : null
  watchRoundLog()()
  await vi.waitFor(() => expect(rustRoundsLane.revision()).not.toBe(before))
  expect(logged()).toBe(1)
  stop()
})

it("offers nothing once the phone is paired anew as home answers", async () => {
  link.answers = (path): unknown => {
    if (path === "/rust-round-log/sessions")
      return {
        sessions: [{ id: "s1", sha256: "earlier", startedAt: CARD.at }],
      }
    if (path === "/rust-round-log/played") return null
    link.pairing = { kind: "paired", id: "p2" }
    return { schema: "some-ui.rust-round-log/1", ...SITTING, cards: [] }
  }
  const stop = await launch()
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  const { watchRoundLog } = await import("@/lib/home-link/round-log-copy")
  const before = rustRoundsLane.revision()
  watchRoundLog()()
  await vi.waitFor(() =>
    expect(link.asked).toContain("GET /rust-round-log/sessions/s1")
  )
  await later()
  await later()
  expect(rustRoundsLane.revision()).toBe(before)
  stop()
})

it("never takes another phone's sitting on home's list for one that left this phone", async () => {
  link.answers = (path): unknown =>
    path === "/rust-round-log/sessions"
      ? { sessions: [{ id: "other", sha256: "x", startedAt: CARD.at }] }
      : played
  const stop = await launch([])
  const { watchRoundLog } = await import("@/lib/home-link/round-log-copy")
  watchRoundLog()()
  await vi.waitFor(() =>
    expect(link.asked).toContain("GET /rust-round-log/sessions/other")
  )
  link.pairing = { kind: "unpaired" }
  const { roundsPlayedAtHome } =
    await import("@/lib/home-link/round-played-copy")
  // Nothing left: its own log is all it played.
  expect(roundsPlayedAtHome.getSnapshot().missing.cards).toBeNull()
  stop()
})

it("lets go for the home paired with now, though others left for another", async () => {
  localStorage.setItem("some-ui:rust-rounds.let-go", '{"p0":"s0"}')
  link.answers = (): unknown => played
  const stop = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("lets go past the room home's answer has, as a recording lands", async () => {
  const said = {
    ...SITTING,
    cards: SITTING.cards.map((card) => ({ ...card, note: "n1" })),
  }
  keep(said)
  voice.onPhone = ["n1"]
  const none = { cards: [], notes: [], pastes: [] }
  const missing = { cards: "no-room", names: "no-room" }
  localStorage.setItem(
    "some-ui:rust-rounds.home-played",
    JSON.stringify({
      held: [{ id: "played", ...none, missing }],
      over: {},
      through: null,
      pairing: "p1",
    })
  )
  const stop = await launch([said])
  expect(logged()).toBe(1)
  voice.held = new Set(["n1"])
  for (const listener of voice.listeners) listener()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("reads the log only when home's word may have moved, not as the link does", async () => {
  link.answers = (): unknown => played
  const stop = await launch([])
  const { refreshRoundsPlayed } =
    await import("@/lib/home-link/round-played-copy")
  await refreshRoundsPlayed()
  expect(logged()).toBe(1)
  const read = vi.spyOn(Storage.prototype, "getItem")
  for (const listener of [...link.listeners]) listener()
  const logReads = read.mock.calls.filter(([key]) => key === LOG)
  read.mockRestore()
  expect(logReads).toEqual([])
  stop()
})

it("notes at the next start what left just before the app closed", async () => {
  link.answers = (): unknown => played
  const first = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  first()
  localStorage.removeItem("some-ui:rust-rounds.let-go")
  const stop = await launch()
  link.pairing = { kind: "unpaired" }
  const { roundsPlayedAtHome } =
    await import("@/lib/home-link/round-played-copy")
  expect(roundsPlayedAtHome.getSnapshot().missing.cards).toBe("elsewhere")
  stop()
})

it("lets the backlog go at the app's start, once home says what was played", async () => {
  link.answers = (path): unknown =>
    path === "/rust-round-log/played" ? played : null
  const stop = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  expect(link.asked).toEqual([PLAYED])
  stop()
  expect(link.listeners.size).toBe(0)
  // Held on the phone, home isn't asked again: nothing waits.
  link.asked = []
  const again = await launch()
  await Promise.resolve()
  expect(link.asked).toEqual([])
  again()
})

it("keeps it while home doesn't answer", async () => {
  const stop = await launch()
  await vi.waitFor(() => expect(link.asked.length).toBeGreaterThan(0))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(logged()).toBe(1)
  stop()
})

it("waits for the pairing, and goes as it is read", async () => {
  link.answers = (): unknown => played
  link.pairing = { kind: "reading" }
  const stop = await launch()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect([logged(), link.asked]).toEqual([1, []])
  link.pairing = { kind: "paired", id: "p1" }
  for (const listener of [...link.listeners]) listener()
  await vi.waitFor(() => expect(logged()).toBe(0))
  stop()
})

it("sends what home lacks first, then the backlog a few a run until none is left", async () => {
  const all = Array.from({ length: 45 }, (_, n) => ({
    ...SITTING,
    id: `s${String(n)}`,
  }))
  localStorage.setItem(
    LOG,
    JSON.stringify({ schema: "some-ui.rust-round-log/1", sessions: all })
  )
  link.answers = (): unknown => played
  const perRun: Array<number> = []
  run.does = (): void => {
    perRun.push(sent.length)
    sent = []
  }
  const stop = await launch(all)
  await vi.waitFor(() => expect(logged()).toBe(0))
  // Each run's own sending comes before the backlog's: a PUT and a GET each.
  await vi.waitFor(() => expect(perRun).toEqual([0, 40, 40, 10]))
  expect(atHome.size).toBe(45)
  stop()
})

it("has a home put back from an older copy hold it again before it leaves", async () => {
  link.answers = (): unknown => played
  // Remembered as held, and home has none: launch() starts it empty.
  const stop = await launch()
  await vi.waitFor(() => expect(logged()).toBe(0))
  expect([...atHome.keys()]).toEqual(["/rust-round-log/sessions/s1"])
  stop()
})

it("stays when the phone is paired with another home while it is asked for", async () => {
  link.answers = (): unknown => played
  const stop = await launch([])
  const { refreshRoundsPlayed } =
    await import("@/lib/home-link/round-played-copy")
  await refreshRoundsPlayed()
  await homeHolds([SITTING])
  const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
  await rustRoundsLane.exchange(
    (...asked) => {
      link.pairing = { kind: "paired", id: "p2" }
      return answering(...asked)
    },
    { pairing: "p1", stands: () => true }
  )
  expect(sent).toHaveLength(2)
  expect(logged()).toBe(1)
  stop()
})
