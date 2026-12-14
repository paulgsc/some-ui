import type { Preset } from "@eslint/define-config.js"

/**
 * Base Charter config: registers the plugin and enables the rules that
 * have safe workspace-agnostic defaults (z-index, raw storage, and the
 * lifetime rules).
 *
 * The other two rules require per-workspace configuration:
 *   - no-unprefixed-namespace  → needs `prefix` option
 *   - no-logic-layer-side-effects → needs `files` glob to select logic dirs
 */
const extensionsCharterConfig: Preset = [
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,cts,mts}"],
    rules: {
      "extension-charter/no-zindex-escalation": "error",
      "extension-charter/no-raw-storage": "error",
      // §5 (see the rule's doc for why it is not a cleanup-pairing check).
      // The message points at commons' `Disposables`, whose interval() and
      // loop() attach a lifetime; a workspace with its own helper passes a
      // different `lifecycleModule`.
      "extension-charter/require-named-lifetime": [
        "error",
        { lifecycleModule: "@some-extension/common's Disposables" },
      ],
      // §8, the listener and frame-loop half. `warn`: an audit everywhere; a
      // workspace that has adopted a lifetime helper turns it to "error" in
      // its own oxlint.config.ts, as some-drama does.

      "extension-charter/require-scoped-lifetime": [
        "warn",
        { lifecycleModule: "@some-extension/common's Disposables" },
      ],
      // L3: an exemption from either lifetime rule says what ends the
      // resource. Everywhere, since either rule can be disabled anywhere.
      // L6's no-direct-page-showing stays off here: an adopted workspace
      // turns it on beside require-scoped-lifetime at error.
      "extension-charter/require-lifetime-comment": "error",
    },
  },
]

export default extensionsCharterConfig
