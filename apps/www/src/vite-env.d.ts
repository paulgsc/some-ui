/// <reference types="vite/client" />
/// <reference types="@some-ui/vite-config/build-profile-client" />

// oxlint-disable-next-line typescript/consistent-type-definitions -- merging into Vite's own ImportMetaEnv requires `interface`; a `type` alias cannot declaration-merge, and silently leaves every key `any` via Vite's index signature
interface ImportMetaEnv {
  /**
   * `"true"` only for the viewer's builds (Pages and the capture build), which ship no companion data
   * (set in .github/workflows/pages.yml). See src/lib/data-mode. A string:
   * Vite inlines env vars verbatim.
   */
  readonly VITE_STATIC_DATA?: string

  /**
   * `"true"` only for the Android app's build (`apps/mobile` `build:web`),
   * which answers its own `file_host` requests in-process from on-device
   * SQLite (src/lib/device-backend). Mutually exclusive with
   * `VITE_STATIC_DATA`. `DATA_MODE` stays `"server"`: this flag is only for
   * where "a backend" and "a network" part ways (the phone's own voice,
   * native notifications instead of push). Keep that list short.
   *
   * **Read it where you branch on it**, as
   * `import.meta.env.VITE_DEVICE_BACKEND === "true"`, never through an
   * imported constant: inlined per module, the bundler drops the dead branch
   * and its `import()` chunks; through a constant the chunks are still
   * emitted. `pnpm --filter www check:bundle-paths` fails on it
   * (packages/some-vite-config/AUDIENCES.md, "Paths").
   *
   * Typed as its one value, so a misspelled comparison is a type error.
   */
  readonly VITE_DEVICE_BACKEND?: "true"
  /**
   * `"true"` in the public site's build only (vite.config.ts `define`, the
   * `pages` profile; C1055). Read inline by the web door
   * (`@/lib/web-surface`), as `VITE_DEVICE_BACKEND` is, so the Pages bundle
   * drops every branch but the authorship record's.
   */
  readonly VITE_PAGES_SITE?: "true" | ""
  /**
   * `"true"` in the `mobile` profile's builds, the ui-fit phone page's among
   * them (vite.config.ts `define`). Read inline by the shell, so a web build
   * drops the phone's menu whole.
   */
  readonly VITE_PHONE_BUILD?: "true" | ""

  /**
   * The commit this build is made from (`buildCommit` in vite.config.ts),
   * empty when unknown. `/assurance` names it as the ledger's copy.
   */
  readonly VITE_BUILD_COMMIT?: string

  /**
   * When that commit was made, UTC to the second (`buildCommittedAt` in
   * vite.config.ts), empty when unknown: what orders two phones' builds.
   */
  readonly VITE_BUILD_COMMITTED_AT?: string
}
