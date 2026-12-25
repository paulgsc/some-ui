/**
 * @vitest-environment jsdom
 *
 * A link to a video's scene (`?scene=`, #3402) is handed to Studio as it
 * mounts, then leaves the address, so coming back to the page or reloading
 * it opens no sitting again. Studio is stubbed: its package is the Android
 * app's, and this build carries none of it.
 */
import type { JSX } from "react"
import { routeComponent } from "@/test-support/router-stubs"
import type { StudioProps } from "@some-ui/soundbites"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const navigate = vi.hoisted(() => vi.fn())

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return {
      ...withPlainLink(await importOriginal<typeof ReactRouterModule>()),
      useNavigate: () => navigate,
    }
  }
)

vi.mock("@some-ui/soundbites", () => ({
  STUDIO_WORDS: {},
  StudioHome: ({ initialProject, initialScene }: StudioProps): JSX.Element => (
    <p>{`Opens ${initialProject ?? "none"}, ${initialScene ?? "none"}`}</p>
  ),
}))

const { Route } =
  await import("@/routes/_dashboard/_apk/journal/episodes/making")
const Making = routeComponent(Route)

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  navigate.mockReset()
})

describe("the videos' page, opened by a link", () => {
  it("hands Studio the scene, and lets it go from the address", () => {
    vi.spyOn(Route, "useSearch").mockReturnValue({
      project: "week-8",
      scene: "path",
    })
    render(<Making />)
    expect(screen.getByText("Opens week-8, path")).toBeTruthy()
    expect(navigate).toHaveBeenCalledExactlyOnceWith({
      to: "/journal/episodes/making",
      search: { project: "week-8" },
      replace: true,
    })
  })

  it("leaves an address with no scene as it is", () => {
    vi.spyOn(Route, "useSearch").mockReturnValue({ project: "week-8" })
    render(<Making />)
    expect(screen.getByText("Opens week-8, none")).toBeTruthy()
    expect(navigate).not.toHaveBeenCalled()
  })
})
