/** @vitest-environment jsdom */
import { MemoryRouted } from "@/test-support/memory-routed"
import { createRootRoute } from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { SaidForPage } from "@/lib/take-about/model"
import { SaidForLink } from "@/components/said-for-link"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

afterEach(cleanup)

const hrefOf = async (page: SaidForPage): Promise<string | null> => {
  render(
    <MemoryRouted
      initialTree={() =>
        createRootRoute({
          component: () => <SaidForLink page={page}>Its page</SaidForLink>,
        })
      }
      initialPath="/"
    />
  )
  const link = await screen.findByRole("link", { name: "Its page" })
  return link.getAttribute("href")
}

describe("the way to what a take was said for (C2701)", () => {
  it.each<[SaidForPage, string]>([
    ["video:v1", "/journal/episodes/making?project=v1"],
    [
      "episode:call:192000:2026-11-06",
      "/journal/episodes/call/2026-11-06?at=192000",
    ],
    // The part's page counts from 1.
    ["part:1:c1", "/journal/spoken/c1/2"],
  ])("%s opens %s", async (page, href) => {
    expect(await hrefOf(page)).toBe(href)
  })
})
