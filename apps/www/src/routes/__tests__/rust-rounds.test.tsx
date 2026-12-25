/**
 * @vitest-environment jsdom
 *
 * Rust Rounds' page opens on the week this phone holds, and on the cards
 * when a link asks for them (`?view=cards`, My data's Rust Rounds, C2776).
 */
import { routeComponent } from "@/test-support/router-stubs"
import { keptWeeks, QUILLMOSS_WEEK, WEEK_WORDS } from "@some-ui/rust-rounds"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

vi.stubEnv("VITE_DEVICE_BACKEND", "true")
const { Route } = await import("@/routes/_dashboard/_apk/rust-rounds")
const RustRoundsRoute = routeComponent(Route)

const home = vi.hoisted(() => ({ watched: 0, stopped: 0 }))
vi.mock("@/lib/home-link/round-played-copy", async () => {
  const { UNHEARD } = await import("@some-ui/rust-rounds")
  return {
    roundsPlayedAtHome: {
      getSnapshot: (): unknown => UNHEARD,
      subscribe: () => (): void => undefined,
    },
    watchRoundsPlayed: (): (() => void) => {
      home.watched += 1
      return (): void => void (home.stopped += 1)
    },
  }
})

const heading = WEEK_WORDS.heading(QUILLMOSS_WEEK)

beforeEach(() => {
  keptWeeks(localStorage).hold({
    weeks: [{ week: QUILLMOSS_WEEK, sha256: "a", runs: {}, ended: [] }],
    unread: [],
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
})

afterAll(() => {
  vi.unstubAllEnvs()
})

describe("Rust Rounds' page", () => {
  it("reads the cards from the address, and drops anything else", () => {
    const validate = Route.options.validateSearch
    if (typeof validate !== "function") throw new Error("no validateSearch")
    expect(validate({ view: "cards" })).toEqual({ view: "cards" })
    expect(validate({ view: "week" })).toEqual({})
  })

  it("opens on the week", () => {
    vi.spyOn(Route, "useSearch").mockReturnValue({})
    render(<RustRoundsRoute />)
    expect(screen.getByText(heading)).toBeTruthy()
  })

  it("opens on the cards when a link asks for them", () => {
    vi.spyOn(Route, "useSearch").mockReturnValue({ view: "cards" })
    render(<RustRoundsRoute />)
    expect(screen.queryByText(heading)).toBeNull()
    expect(screen.getByText("Pick a concept")).toBeTruthy()
  })

  it("asks home what was played while it is open, and gives the cards what it said", () => {
    const { watched, stopped } = home
    vi.spyOn(Route, "useSearch").mockReturnValue({ view: "cards" })
    const { unmount } = render(<RustRoundsRoute />)
    expect(home.watched).toBe(watched + 1)
    expect(screen.getByText(/hasn't read from home which cards/)).toBeTruthy()
    unmount()
    expect(home.stopped).toBe(stopped + 1)
  })
})
