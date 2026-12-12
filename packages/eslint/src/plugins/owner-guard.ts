import { noMountSnapshot } from "@eslint/rules/index.js"

/**
 * `no-mount-snapshot`: a component or hook must not seed its state from a
 * prop or the clock, which freezes at mount a value its owner keeps
 * changing. See the rule's own header for what it reports and the three
 * ways out (derive at use, an `initial*` name, a reasoned disable for an
 * edit buffer keyed by what it edits).
 *
 * Opt-in, like intent-guard and query-guard: repo-wide it reports 60-odd
 * mostly deliberate sites (a store created once, an edit buffer). It is on
 * where the bug kept landing (aph, soundbites, www).
 *
 *   import { ownerGuardConfig } from "@some-ui/eslint-kit"
 *   export default defineConfig([...uiRecommended, ...ownerGuardConfig])
 */
const ownerGuardPlugin = {
  meta: { name: "owner-guard" },
  rules: {
    "no-mount-snapshot": noMountSnapshot,
  },
}

export default ownerGuardPlugin
