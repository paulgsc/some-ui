/**
 * @vitest-environment jsdom
 * Every route under an audience gate resolves to not-found in a build that
 * leaves the audience out, checked against the real route tree.
 *
 * Such a build stubs the audience's workspaces with exports that throw
 * (`audiencePlugin`), and the gate layout's `beforeLoad` must turn a visit
 * into not-found before anything reaches a stub. Neither failure shows in a
 * `lan` build:
 *
 * - the gate and its guard drift apart (`gates` in build.profiles.ts names a
 *   directory whose layout no longer calls `requireAudience`);
 * - a route calls a stub in code the router runs *before* the parent guard.
 *   On @tanstack/react-router 1.170 a throwing `validateSearch` or
 *   `params.parse` still ends in the guard's not-found, but `loaderDeps`,
 *   `search.middlewares` or `context` fail matching first. The tolerated two
 *   are pinned below, so a router upgrade that changes it fails here.
 *
 * It also requires any file outside the gates that links to a gated path
 * (taken from the route tree) to import `hasAudience`.
 *
 * Not visible here: a stub reached only on a branch the probe URL does not
 * take, and a link outside the `hasAudience` branch of a file that checks.
 * Those are invariants A1 and A3 in packages/some-vite-config/AUDIENCES.md.
 */

import { readdirSync, readFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { routeGates, workspaceRoots } from "@/build.profiles"
import { readAudienceWorkspaces } from "@some-ui/vite-config/audience"
import { QueryClient } from "@tanstack/react-query"
import type { AnyRouter } from "@tanstack/react-router"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  Outlet,
} from "@tanstack/react-router"
import { beforeAll, describe, expect, it, vi } from "vitest"

import { authority } from "@/lib/authority"

const build = vi.hoisted(() => ({ audiences: new Set<string>(["public"]) }))

vi.mock("virtual:build-profile", () => ({
  profile: "audience-gates-test",
  audiences: [],
  hasAudience: (audience: string): boolean => build.audiences.has(audience),
}))

// The root layout sends a signed-out visit to /auth before any gate runs.
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasSession: (): boolean => true,
  resolveSession: (): Promise<boolean> => Promise.resolve(true),
}))

/** What `audiencePlugin` serves in place of an excluded workspace. */
function stubbedWorkspace(name: string): object {
  const excluded = (): never => {
    throw new Error(`${name} is stubbed out of this build`)
  }
  return new Proxy(
    {},
    {
      has: (): boolean => true,
      get: (_target, key): unknown =>
        typeof key === "symbol" || key === "then" ? undefined : excluded,
    }
  )
}

type Gate = {
  audience: string
  routeId: string
  dir: string
  /** The gated routes' paths as a `to` names them, params unfilled. */
  paths: Array<string>
  urls: Array<string>
}

const APP_ROOT = resolve(import.meta.dirname, "../../..")

/** Every .ts/.tsx file under `dir`, as paths relative to the app root. */
function sourceFiles(dir: string): Array<string> {
  return readdirSync(join(APP_ROOT, dir), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => relative(APP_ROOT, join(e.parentPath, e.name)))
}

/** Whether `source` names `path` as a whole quoted string: `"/lan"`, `'/lan'`. */
function namesPath(source: string, path: string): boolean {
  const quoted = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`(["'\`])${quoted}\\1`).test(source)
}

/**
 * A quoted path that is a request to the home server, not a link to the page
 * of the same name: `file`, the path, and why. Each pair skips that path in
 * that file alone.
 */
const SERVER_PATHS: ReadonlyArray<readonly [string, string, string]> = [
  [
    "src/lib/jobs/home.ts",
    "/jobs",
    "GET /jobs, the server's Jobs record, under the home API base",
  ],
  [
    "src/lib/readings/marks.ts",
    "/readings",
    "GET /readings, home's record of what was read, under the home API base",
  ],
  ...(["/cooking", "/dashboards", "/readings"] as const).map(
    (path) =>
      [
        "src/lib/home-link/words.ts",
        path,
        "a page of home's web app, opened in the browser from the paired base (C1163, #4562, #4684), not a route of this build",
      ] as const
  ),
]

/**
 * Where a file names gated routes without linking to them: `file`, the
 * pattern each such name is written in, and why. Only text matching the
 * pattern is skipped, so any other quoted gated path in the file still
 * fails.
 */
const NAMED_NOT_LINKED: ReadonlyArray<readonly [string, RegExp, string]> = [
  [
    "src/landing/show.ts",
    /\bscreen:\s*"\/[^"]*"/g,
    "a `screen` face of the static landing names the APK route whose Snips Capture still it shows (#3473); Pages has no app to link into",
  ],
]

const IMPORTS_HAS_AUDIENCE =
  /import\s*\{[^}]*\bhasAudience\b[^}]*\}\s*from\s*["']@\/lib\/build-profile["']/

let routeTree: AnyRouter["routeTree"]
let gated: Array<Gate>

/** A URL that matches `fullPath`, with every param and splat filled in. */
function probeUrl(fullPath: string): string {
  const path = fullPath.replace(/\$[^/]*/g, "probe").replace(/\/$/, "") || "/"
  return `${path}?probe=1`
}

async function gateStatusAt(url: string): Promise<Map<string, string>> {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient: new QueryClient() },
  })
  await router.load()
  return new Map(router.state.matches.map((m) => [m.routeId, m.status]))
}

// HL1: this file fails only when a gate is wrong, not on a busy CI host. The
// route-tree load in this hook is most of the file's time: 1.6 s on an idle
// machine, and on the CI runner, which starts every package's tests at once,
// the whole file took 7.1 to 9.5 s against the hook's 10 s default. 30 s
// covers it. Tolerance: a host nearing 30 s, which wants the load cut, not a
// larger number here.
beforeAll(async () => {
  const { workspaces } = readAudienceWorkspaces(workspaceRoots)
  for (const w of workspaces) {
    if (w.audience !== "public")
      vi.doMock(w.name, () => stubbedWorkspace(w.name))
  }
  routeTree = (await import("@/routeTree.gen")).routeTree

  const routes: Array<{ id: string; fullPath: string }> = Object.values(
    createRouter({ routeTree }).routesById
  )
  gated = routeGates.flatMap(({ audience, dirs }) =>
    dirs.map((dir) => {
      const routeId = dir.replace(/^src\/routes/, "")
      const children = routes.filter((r) => r.id.startsWith(`${routeId}/`))
      return {
        audience,
        routeId: routes.some((r) => r.id === routeId)
          ? routeId
          : `(no layout route for ${dir})`,
        dir,
        paths: [
          ...new Set(children.map((r) => r.fullPath.replace(/(.)\/$/, "$1"))),
        ],
        urls: [...new Set(children.map((r) => probeUrl(r.fullPath)))],
      }
    })
  )
}, 30_000)

describe("audience gates", () => {
  it("each gate directory is a layout route with routes under it", () => {
    for (const gate of gated) {
      expect(gate.routeId).not.toMatch(/^\(no layout route/)
      // Guards the rest of this suite against passing having probed nothing.
      expect(gate.urls.length, gate.routeId).toBeGreaterThan(0)
    }
  })

  it("every gated route is not-found in a build without its audience", async () => {
    build.audiences = new Set(["public"])
    for (const gate of gated) {
      for (const url of gate.urls) {
        const status = await gateStatusAt(url)
        expect(status.get(gate.routeId), url).toBe("notFound")
      }
    }
  })

  it("the same routes load past the gate when the build carries the audience", async () => {
    // The `lan` layout is also the account's own (`requireAccount`), so this
    // probe runs as someone who has one: it is the audience gate under test.
    authority.dispatch({ type: "session-started", adopt: true })
    try {
      for (const gate of gated) {
        build.audiences = new Set(["public", gate.audience])
        for (const url of gate.urls) {
          const status = await gateStatusAt(url)
          expect(status.get(gate.routeId), url).toBe("success")
        }
      }
    } finally {
      build.audiences = new Set(["public"])
      authority.resetForTests()
    }
  })

  it("the link scan recognises a quoted path and nothing looser", () => {
    expect(namesPath(`<Link to="/lan">`, "/lan")).toBe(true)
    expect(namesPath(`navigate({ to: '/lan' })`, "/lan")).toBe(true)
    expect(namesPath("redirect({ to: `/obs/$id` })", "/obs/$id")).toBe(true)
    expect(namesPath(`<Link to="/lang">`, "/lan")).toBe(false)
    expect(namesPath(`"/_dashboard/_lan/lan"`, "/lan")).toBe(false)
    expect(
      IMPORTS_HAS_AUDIENCE.test(
        `import { hasAudience } from "@/lib/build-profile"`
      )
    ).toBe(true)
  })

  it("public source links to a gated page only where it can ask hasAudience", () => {
    const gateDirs = gated.map((g) => g.dir)
    const files = sourceFiles("src").filter(
      (f) =>
        !gateDirs.some((d) => f.startsWith(`${d}/`)) &&
        !f.includes("__tests__") &&
        !f.endsWith("routeTree.gen.ts")
    )
    // Guards against scanning nothing (a wrong root reads as all-clear).
    expect(files).toContain("src/main.tsx")
    // An exemption for a file that moved or went would pass silently.
    for (const [file] of [...SERVER_PATHS, ...NAMED_NOT_LINKED])
      expect(files, file).toContain(file)

    const unguarded = files.flatMap((file) => {
      const read = readFileSync(join(APP_ROOT, file), "utf8")
      const source = NAMED_NOT_LINKED.filter(([f]) => f === file).reduce(
        (text, [, named]) => text.replace(named, ""),
        read
      )
      if (IMPORTS_HAS_AUDIENCE.test(source)) return []
      return gated
        .flatMap((g) => g.paths)
        .filter(
          (path) =>
            namesPath(source, path) &&
            !SERVER_PATHS.some(([f, p]) => f === file && p === path)
        )
        .map((path) => `${file} links to ${path}`)
    })
    expect(unguarded).toEqual([])
  })

  // The router behaviour the design leans on, isolated from www's routes: a
  // pre-guard hook that throws must not pre-empt the guard's not-found.
  it.each(["validateSearch", "params.parse"])(
    "a throwing %s under a failing guard still ends in not-found",
    async (hook) => {
      const boom = (): never => {
        throw new Error("stub called")
      }
      const root = createRootRoute({ component: Outlet })
      const guard = createRoute({
        getParentRoute: () => root,
        id: "_gate",
        beforeLoad: (): never => {
          throw notFound()
        },
      })
      // One route, with the hook under test throwing and the other a no-op.
      const child = createRoute({
        getParentRoute: () => guard,
        path: "/page/$id",
        validateSearch: (search: Record<string, unknown>) =>
          hook === "validateSearch" ? boom() : search,
        params: {
          parse: (params: { id: string }) =>
            hook === "params.parse" ? boom() : params,
          stringify: (params: { id: string }) => params,
        },
      })
      const router = createRouter({
        routeTree: root.addChildren([guard.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ["/page/1?x=1"] }),
      })
      await router.load()
      const status = new Map(
        router.state.matches.map((m) => [m.routeId, m.status])
      )
      expect(status.get("/_gate")).toBe("notFound")
    }
  )
})
