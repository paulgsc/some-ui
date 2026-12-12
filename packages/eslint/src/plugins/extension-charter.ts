import {
  messageSentOnlyThrough,
  noDirectPageShowing,
  noLogicLayerSideEffects,
  noPlaybackPolling,
  noRawStorage,
  noUnprefixedNamespace,
  noZindexEscalation,
  requireLifetimeComment,
  requireNamedLifetime,
  requireScopedLifetime,
} from "@eslint/rules/index.js"

/**
 * Plugin object containing all Good-Citizen Charter lint rules.
 *
 * Import extensionsCharterConfig for the base config (z-index + raw-storage on
 * by default), then add workspace-specific overrides for the two rules that
 * require per-workspace configuration:
 *
 *   - extension-charter/no-unprefixed-namespace  → requires { prefix } option
 *   - extension-charter/no-logic-layer-side-effects → enable via `files` glob
 *     pointing at your workspace logic directories (e.g. lib/fsm.ts, logic/)
 */
const extensionCharterPlugin = {
  meta: { name: "extension-charter" },
  rules: {
    "no-unprefixed-namespace": noUnprefixedNamespace,
    "no-zindex-escalation": noZindexEscalation,
    "no-logic-layer-side-effects": noLogicLayerSideEffects,
    "no-raw-storage": noRawStorage,
    "require-named-lifetime": requireNamedLifetime,
    "require-scoped-lifetime": requireScopedLifetime,
    "require-lifetime-comment": requireLifetimeComment,
    "no-direct-page-showing": noDirectPageShowing,
    "no-playback-polling": noPlaybackPolling,
    "message-sent-only-through": messageSentOnlyThrough,
  },
}

export default extensionCharterPlugin
