import { noRawStorage } from "@eslint/rules/index.js"

/**
 * KR1's guard (`packages/some-vite-config/src/vitest/kept-records.ts`): in
 * apps/www and packages/ui, the page's storage is reached only through
 * core-utils' storage owner (`localStorageOrNull`, `sessionStorageOrNull`, and
 * `openKept`/`openRecord` to read a kept record), so no store reads one with
 * a parser of its own. The same rule as the extensions charter's, with a
 * remedy for this side; tests may touch storage directly.
 *
 *   import { keptRecordConfig } from "@some-ui/eslint-kit"
 *
 * In `uiRecommended`; apps/www adds it with its two exemptions, the
 * tenant adapter and the viewer's in-memory copies.
 */
const keptRecordPlugin = {
  meta: { name: "kept-record" },
  rules: {
    "no-raw-storage": noRawStorage,
  },
}

export default keptRecordPlugin
