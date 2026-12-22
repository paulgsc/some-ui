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
})
