/**
 * @vitest-environment jsdom
 *
 * Needs your attention's link to each page a take can be said again from
 * (#3339, #3402), in the week or step it was said in (C2833). Which take leads to which page is soundbites' own
 * (`lib/reconcile/source`), stubbed here: it is the Android app's package,
 * and this build carries none of it.
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { routeComponent } from "@/test-support/router-stubs"
import type * as SoundbitesModule from "@some-ui/soundbites"
import { createRootRoute } from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

type Source = NonNullable<ReturnType<typeof SoundbitesModule.sourceOfPage>>
type Reconcile = Parameters<typeof SoundbitesModule.TakeReconcile>[0]

let source: Source | null = null

vi.mock("@some-ui/soundbites", () => ({
  RECONCILE_WORDS: { heading: "Needs your attention" },
  STUDIO_WORDS: { pair: { pair: "Pair" } },
  phoneSoundbiteKeeping: (): null => null,
  sourceOfPage: (): Source | null => source,
  TakeReconcile: ({ Link }: Pick<Reconcile, "Link">): JSX.Element => (
    <Link page="spoken:stub:0">Say it again</Link>
  ),
}))
vi.mock("@/lib/take-reconcile/ports", () => ({
  reconcilePorts: (): object => ({}),
}))
vi.mock("@/lib/soundbite-keeping", () => ({
  keepSoundbites: (): void => undefined,
}))

vi.stubEnv("VITE_DEVICE_BACKEND", "true")
const { Route } =
  await import("@/routes/_dashboard/_apk/journal/takes/attention")
const Attention = routeComponent(Route)

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

afterAll(() => {
  vi.unstubAllEnvs()
})

describe("a take's way back to what it was said for", () => {
  it.each<[Source, string]>([
    [
      { kind: "scene", video: "week-8", scene: "path" },
      "/journal/episodes/making?project=week-8&scene=path",
    ],
    // The part's page counts from 1.
    [{ kind: "spoken", card: "c1", part: 2 }, "/journal/spoken/c1/3"],
    [
      { kind: "question", question: "pay", session: "step-1" },
      "/jobs/interview/q/pay?session=step-1",
    ],
    [
      { kind: "read", card: "opening", session: "2026-w46" },
      "/jobs/interview/reads/opening?session=2026-w46",
    ],
  ])("%o opens %s", async (from, href) => {
    source = from
    vi.spyOn(Route, "useSearch").mockReturnValue({})
    render(
      <MemoryRouted
        initialTree={() => createRootRoute({ component: Attention })}
        initialPath="/journal/takes/attention"
      />
    )
    const link = await screen.findByRole("link", { name: "Say it again" })
    expect(link.getAttribute("href")).toBe(href)
  })
})
