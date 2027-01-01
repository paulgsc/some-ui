/**
 * @vitest-environment jsdom
 *
 * The shell by wing (lib/wings): the bar holds the current wing's rooms and
 * none of another's; where it steps aside (the composer), the header leads
 * back to the wing's Home, without which the composer could only be left by
 * finishing it; elsewhere the header leads to the foyer.
 */

import type { JSX } from "react"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type * as BuildProfileModule from "@/lib/build-profile"

let carriesApk = true

vi.mock(
  "@/lib/build-profile",
  async (importOriginal): Promise<typeof BuildProfileModule> => ({
    ...(await importOriginal<typeof BuildProfileModule>()),
    hasAudience: (audience) => audience === "apk" && carriesApk,
  })
)

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

// Its own tests hold it (`components/speak`): here, that it is there.
vi.mock("@/components/speak", () => ({
  SpeakTab: (): JSX.Element => <button type="button">Speak</button>,
  useSpeaking: (): boolean => false,
}))

const { MobileNav, MobileSettingsLink, MobileWayOut } =
  await import("@/components/mobile-shell")

afterEach(() => {
  cleanup()
  carriesApk = true
})

/** Where a rendered link points: the stub `Link` keeps `to` as an attribute. */
function targetOf(text: string): string | null | undefined {
  return screen.getByText(text).closest("a")?.getAttribute("to")
}

describe("MobileNav", () => {
  it("holds Practice's rooms and nothing of another wing", () => {
    render(<MobileNav pathname="/sessions" />)

    expect(targetOf("Home")).toBe("/practice")
    expect(targetOf("Study")).toBe("/sessions")
    expect(screen.queryByText("Bites")).toBeNull()
    expect(screen.queryByText("aph")).toBeNull()
    expect(
      screen.getByText("Study").closest("a")?.getAttribute("aria-current")
    ).toBe("page")
  })

  it("holds Studio's two rooms: the video in sittings and game day", () => {
    render(<MobileNav pathname="/game-week" />)

    expect(targetOf("Studio")).toBe("/journal")
    expect(targetOf("Game day")).toBe("/game-week")
    expect(screen.queryByText("Bites")).toBeNull()
  })

  it("has a wing of one room's own name, and the foyer's start (C3197)", () => {
    for (const [pathname, label, home] of [
      ["/jobs/brief/mail-1", "Jobs", "/jobs"],
      ["/aph/history", "Self", "/aph"],
      ["/cast", "Cast", "/cast"],
      ["/foyer", "Start", "/foyer"],
    ] as const) {
      const { container } = render(<MobileNav pathname={pathname} />)
      expect(targetOf(label), pathname).toBe(home)
      expect(container.querySelectorAll("a"), pathname).toHaveLength(1)
      cleanup()
    }
  })

  it("ends in Speak on every page, in a tab's own look", () => {
    for (const pathname of ["/sessions", "/jobs", "/foyer", "/settings/data"]) {
      const { container } = render(<MobileNav pathname={pathname} />)
      const tabs = [...(container.querySelector("nav")?.children ?? [])]
      expect(tabs.at(-1)?.textContent, pathname).toBe("Speak")
      cleanup()
    }
  })

  it("has none where no wing is", () => {
    const { container } = render(<MobileNav pathname="/auth" />)
    expect(container.querySelector("nav")).toBeNull()
  })

  it("gives Settings a bar of its pages, and More for the rest (MD1)", () => {
    render(<MobileNav pathname="/settings/phone" />)

    expect(screen.getByRole("navigation").getAttribute("aria-label")).toBe(
      "Settings pages"
    )
    expect(targetOf("Running")).toBe("/settings/status")
    expect(targetOf("Phone")).toBe("/settings/phone")
    expect(targetOf("Home")).toBe("/settings/home")
    expect(targetOf("My data")).toBe("/settings/data")
    expect(
      screen.getByText("Phone").closest("a")?.getAttribute("aria-current")
    ).toBe("page")
    expect(screen.queryByText("Appearance")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "More" }))
    expect(targetOf("Appearance")).toBe("/settings/appearance")
  })

  it("closes More's list whenever the page changes, Android's back included", () => {
    const { rerender } = render(<MobileNav pathname="/settings/phone" />)
    fireEvent.click(screen.getByRole("button", { name: "More" }))
    expect(screen.getByText("Appearance")).toBeTruthy()

    rerender(<MobileNav pathname="/settings/status" />)

    expect(screen.queryByText("Appearance")).toBeNull()
  })

  it("marks More as where you are on a page it lists", () => {
    render(<MobileNav pathname="/settings/appearance" />)

    expect(
      screen.getByRole("button", { name: "More" }).getAttribute("aria-current")
    ).toBe("page")
  })

  it("has no Settings bar in a build without the phone's pages (A3)", () => {
    carriesApk = false
    const { container } = render(<MobileNav pathname="/settings/appearance" />)

    expect(container.querySelector("nav")).toBeNull()
  })
})

describe("MobileWayOut", () => {
  it("leads back to the wing's Home where the bar steps aside", () => {
    render(<MobileWayOut pathname="/sessions/new" bounded />)

    expect(targetOf("Practice")).toBe("/practice")
  })

  it("leads to the foyer elsewhere, and is absent on the foyer itself", () => {
    render(<MobileWayOut pathname="/aph/history" bounded={false} />)
    expect(
      screen.getByLabelText("Self: choose another wing").getAttribute("to")
    ).toBe("/foyer")
    cleanup()

    const { container } = render(
      <MobileWayOut pathname="/foyer" bounded={false} />
    )
    expect(container.querySelector("a")).toBeNull()
  })

  it("renders nothing in a build without the phone's pages (A3)", () => {
    carriesApk = false
    const { container } = render(
      <MobileWayOut pathname="/sessions/new" bounded />
    )

    expect(container.querySelector("a")).toBeNull()
  })
})

describe("MobileSettingsLink", () => {
  it("opens the wing's own settings, or the front desk from the foyer", () => {
    render(<MobileSettingsLink pathname="/practice" />)
    expect(screen.getByLabelText("Practice settings").getAttribute("to")).toBe(
      "/practice/settings"
    )
    cleanup()

    render(<MobileSettingsLink pathname="/foyer" />)
    expect(screen.getByLabelText("Settings").getAttribute("to")).toBe(
      "/settings"
    )
  })

  it("is absent where a wing has no settings, and on the page it opens", () => {
    for (const pathname of ["/journal", "/practice/settings", "/settings"]) {
      const { container } = render(<MobileSettingsLink pathname={pathname} />)
      expect(container.querySelector("a"), pathname).toBeNull()
      cleanup()
    }
  })
})
