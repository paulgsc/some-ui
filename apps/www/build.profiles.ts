import { resolve } from "node:path"
import type { GatedAudience } from "@some-ui/vite-config"
import { audiencePlugin } from "@some-ui/vite-config"
import { defineProfiles } from "@some-ui/vite-config/audience"
import type { Plugin } from "vite"

/**
 * The builds this app makes, selected by `SOME_UI_PROFILE`: three deployables
 * and one capture-only build (`snips`). A profile lists the audiences whose `packages/ui/*` workspaces it bundles;
 * the rest are stubbed (they still typecheck and route, but ship no code).
 * About bundle size, not access.
 *
 * - **`lan`** - the default: `vite dev`, `vite preview` and the Docker image
 *   served on the home network. Carries everything but `apk`.
 * - **`pages`** - the GitHub Pages build (.github/workflows/pages.yml):
 *   `public` plus `web`.
 * - **`snips`** - the build Snips Capture photographs
 *   (.github/workflows/snips-capture.yml, `docs/snips.md`): the viewer's
 *   build kept whole, every route the public site no longer serves (it is a
 *   CV, C1055, #3401) included, so every route an essay names by its snip
 *   still resolves. Built only by that capture and never deployed, so
 *   check-bundle-paths.ts does not check it (`CAPTURE_PROFILE`, `PROFILES` below).
 * - **`mobile`** - the Android app (apps/mobile's `build:web`): `public` plus
 *   `apk` (workspaces that need the phone, e.g. the soundbite recorder), and
 *   sessions only (`src/lib/app-surface`). Run `vite dev` with
 *   `SOME_UI_PROFILE=mobile` to see `apk` pages in a browser.
 *
 * The variable is in turbo.json's `www#build` env, so profiles never share a
 * cache entry.
 */
/**
 * The Android app's profile. www's bundle cannot import this file, so
 * `src/lib/build-profile` repeats the name; the mobile-surface test checks
 * the two against each other.
 */
export const MOBILE_PROFILE = "mobile"

/** The capture-only profile Snips Capture builds (see `profiles`, above). */
export const CAPTURE_PROFILE = "snips"

/**
 * The profiles whose build is the viewer's: sample data, nothing kept
 * (`VIEWER_BUILD`, src/lib/data-mode). vite.config.ts gives each the same
 * connect policy (LA5), so a snip shows what the public site does.
 */
export const VIEWER_PROFILES: ReadonlyArray<string> = ["pages", CAPTURE_PROFILE]

export const profiles = defineProfiles({
  lan: { audiences: ["public", "lan", "web"] },
  pages: { audiences: ["public", "web"] },
  [CAPTURE_PROFILE]: { audiences: ["public", "web"] },
  [MOBILE_PROFILE]: { audiences: ["public", "apk"] },
})

/** A profile's name. */
export type Profile = keyof typeof profiles

export function isProfile(name: string): name is Profile {
  return name in profiles
}

/**
 * Every profile above that ships somewhere, in its order: the ones
 * build.paths.ts's rules and check-bundle-paths.ts hold. The capture profile
 * (`CAPTURE_PROFILE`) is left out: Snips Capture photographs it and nothing
 * deploys it, so no visit to a deployable can load what it carries.
 */
export type Deployable = Exclude<Profile, typeof CAPTURE_PROFILE>

function isDeployable(profile: Profile): profile is Deployable {
  return profile !== CAPTURE_PROFILE
}

export const PROFILES: ReadonlyArray<Deployable> = Object.keys(profiles)
  .filter(isProfile)
  .filter(isDeployable)

/**
 * The environment each deployable builds with, beside `SOME_UI_PROFILE`, so
 * the check builds what ships. Kept in step by hand with where each is set:
 * the Dockerfile (`lan`), .github/workflows/pages.yml (`pages`; its base path
 * is the repository's name), and apps/mobile's `build:web` (`mobile`). Every
 * profile sets all three, so none of them exported in the caller's shell
 * (Vite prefers it to any .env file) can change which modules are checked.
 */
export const profileBuildEnv: Readonly<
  Record<Deployable, Readonly<Record<string, string>>>
> = {
  lan: { VITE_DEVICE_BACKEND: "", VITE_STATIC_DATA: "", VITE_BASE_PATH: "/" },
  pages: {
    VITE_DEVICE_BACKEND: "",
    VITE_STATIC_DATA: "true",
    VITE_BASE_PATH: "/some-ui/",
  },
  [MOBILE_PROFILE]: {
    VITE_DEVICE_BACKEND: "true",
    VITE_STATIC_DATA: "false",
    VITE_BASE_PATH: "/",
  },
}

/** Directories whose immediate children carry `package.json#someUi`. */
export const workspaceRoots = [
  resolve(import.meta.dirname, "../../packages/ui"),
] as const

/**
 * The web surface's door: a gate that is a module rather than a route
 * layout. A door is how shared code (the session player, a page every build
 * routes to) reaches a gated workspace without a route of its own: it hands
 * the workspace out only where the build carries its audience, and nothing
 * where it does not (A4, packages/some-vite-config/AUDIENCES.md).
 * `src/lib/web-surface/index.test.tsx` checks the door's exports both ways.
 */
const WEB_DOOR = "src/lib/web-surface"

/** Every gate in `gates` that is a door, not a layout route. */
const doors: ReadonlyArray<string> = [WEB_DOOR]

/**
 * The ui-fit phone page (`tests/ui-fit/phone-page`): the sweep of the
 * phone's Studio screens (`tests/ui-fit/studio-fit.spec.ts`) mounts them
 * there on fakes, as the panel page mounts the session panels. It is a
 * third kind of gate. Not a layout route: nothing routes to it, so
 * `audience-gates.test.ts` has no layout to check there. Not a door (A4,
 * packages/some-vite-config/AUDIENCES.md): it imports the `apk` workspace
 * statically and hands nothing out, so no guard stands between the import
 * and a build that stubs it. What keeps a stub out is that only
 * `build:fit-phone` builds the page, under the Android app's profile, and
 * vite.config.ts refuses the page under any other.
 */
const FIT_PHONE_PAGE = "tests/ui-fit/phone-page"

/** Every gate in `gates` that is a ui-fit page: neither a layout route nor a door. */
const fitPages: ReadonlyArray<string> = [FIT_PHONE_PAGE]

/**
 * Where each gated audience's workspaces may be imported from: routes under
 * `_lan/` (or `_apk/`), whose layout sends a visit to not-found where the
 * audience is stubbed, a door (`doors`, above), or a ui-fit page built only
 * under a profile that carries the audience (`fitPages`). The build fails on
 * any other import, and `src/routes/__tests__/audience-gates.test.ts` checks
 * the layouts.
 */
const gates: Readonly<Record<GatedAudience, ReadonlyArray<string>>> = {
  lan: ["src/routes/_dashboard/_lan"],
  apk: ["src/routes/_dashboard/_apk", FIT_PHONE_PAGE],
  web: [WEB_DOOR],
}

/**
 * `gates` without the doors and the ui-fit pages: each audience's
 * layout-route directories, if any.
 */
export const routeGates: ReadonlyArray<{
  audience: string
  dirs: ReadonlyArray<string>
}> = Object.entries(gates)
  .map(([audience, dirs]) => ({
    audience,
    dirs: dirs.filter((dir) => !doors.includes(dir) && !fitPages.includes(dir)),
  }))
  .filter(({ dirs }) => dirs.length > 0)

/**
 * www's `audiencePlugin`, shared by vite.config.ts and vitest.config.ts. The
 * test runner passes `checkGates: false`: tests are not bundled, and the ones
 * that exercise a gated route or mock a gated workspace live outside the gate.
 */
export function buildAudiencePlugin({
  profile = process.env.SOME_UI_PROFILE,
  checkGates = true,
}: { profile?: string; checkGates?: boolean } = {}): Plugin {
  return audiencePlugin({
    profiles,
    profile,
    defaultProfile: "lan",
    workspaceRoots,
    gates,
    checkGates,
  })
}
