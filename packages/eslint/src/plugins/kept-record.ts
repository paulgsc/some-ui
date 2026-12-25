import { noRawStorage, noRawWrite } from "@eslint/rules/index.js"

/**
 * KR1's guard (`packages/some-vite-config/src/vitest/kept-records.ts`): in
 * apps/www and packages/ui, the page's storage is reached only through
 * core-utils' storage owner (`localStorageOrNull`, `sessionStorageOrNull`, and
 * `openKept`/`openRecord` to read a kept record), so no store reads one with
 * a parser of its own. The same rule as the extensions charter's, with a
 * remedy for this side; tests may touch storage directly. `no-raw-write` is
 * KR2's (`packages/core-utils/src/lib/storage.ts`): no write goes around the
 * owner through a storage handed over as a port.
 *
 *   import { keptRecordConfig } from "@some-ui/eslint-kit"
 *
 * In `uiRecommended`; packages/some-styles and packages/ui/auth add it whole, and apps/www with
 * its exemptions: the tenant adapter, the viewer's in-memory copies and the
 * tests' own support.
 */
const keptRecordPlugin = {
  meta: { name: "kept-record" },
  rules: {
    "no-raw-storage": noRawStorage,
    "no-raw-write": noRawWrite,
  },
}

export default keptRecordPlugin
