import { consoleReportsMessageOnly } from "@eslint/rules/index.js"

/**
 * `console-reports-message-only`, in two settings:
 *
 *   - the default export, opt-in, for a workspace whose reporter is
 *     `report` (apps/mailbox, MB3);
 *   - `failureLogConfig`, in every preset's `src/`: the reporter is
 *     `reportFailure` (@some-ui/intent-kit), and `console` is reported
 *     everywhere, a `no-console` disable notwithstanding; `reportFailure`'s
 *     own console line carries a disable. FT1, docs/monorepo-boundaries.md.
 */
const logGuardPlugin = {
  meta: { name: "log-guard" },
  rules: {
    "console-reports-message-only": consoleReportsMessageOnly,
  },
}

export default logGuardPlugin
