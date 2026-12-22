/** @vitest-environment jsdom */
import { MemoryRouted } from "@/test-support/memory-routed"
import { createRootRoute } from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { KeptPage } from "@/lib/my-data/kept-ways"
import { KeptLink } from "@/components/settings/device-kept-link"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

afterEach(cleanup)

describe("the way to a kind kept for good (C2776)", () => {
  // Those whose page is told which of its records to open on.
  it.each<[KeptPage, string]>([
    ["reflections", "/sessions?show=reflected"],
    ["ideas", "/journal/ideas?view=home"],
    ["rustCards", "/rust-rounds?view=cards"],
    ["rustWeek", "/rust-rounds"],
  ])("%s opens %s", async (page, href) => {
    render(
      <MemoryRouted
        initialTree={() =>
          createRootRoute({
            component: () => <KeptLink page={page}>Its page</KeptLink>,
          })
        }
        initialPath="/"
      />
    )
    const link = await screen.findByRole("link", { name: "Its page" })
    expect(link.getAttribute("href")).toBe(href)
  })
})
