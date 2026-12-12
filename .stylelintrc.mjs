/*
 * This file contains code adapted from the Node.js website repository,
 * available at: https://github.com/nodejs/nodejs.org
 * The original code is licensed under the MIT License.
 */

// Tailwind v4 at-rules stylelint does not know
const CUSTOM_AT_RULES = [
  "apply",
  "variant",
  "utility",
  "theme",
  "custom-variant",
  "source",
  "plugin",
]

// Enforces certain selectors to be only in camelCase notation
// We use these for id selectors and classname selectors
// const ONLY_ALLOW_CAMEL_CASE_SELECTORS = [
//   /^(?:[a-z]+(?:[A-Z][a-z]*)*)$/,
//   { message: (s) => `Expected '${s}' to be in camelCase` },
// ]
//
export default {
  // CSS that is built, copied or not ours.
  ignoreFiles: [
    "**/node_modules/**",
    "**/dist/**",
    "**/build/**",
    "**/out/**",
    "**/cjs/**",
    "**/esm/**",
    "**/coverage/**",
    "**/test-results/**",
    "**/playwright-report/**",
    "**/.turbo/**",
    "**/target/**",
    // Static assets copied as they are.
    "packages/**/public/**",
    "extensions/**/public/**",
    // `cap sync` copies apps/www/dist into the Android project.
    "apps/mobile/android/**",
  ],
  extends: ["stylelint-config-standard"],
  plugins: ["stylelint-order"],
  rules: {
    // Enforces Element Class Names to be camelCase
    "selector-class-pattern": null,
    // Enforces Element IDs to be camelCase
    "selector-id-pattern": null,
    // Allow Tailwind-based CSS Rules
    "at-rule-no-unknown": [true, { ignoreAtRules: CUSTOM_AT_RULES }],
    // `@apply` takes utility names and `@utility` bodies nest with `&`;
    // stylelint reads both as plain CSS. `media` is the recommended default.
    "at-rule-prelude-no-invalid": [true, { ignoreAtRules: ["media", "apply"] }],
    "nesting-selector-no-missing-scoping-root": [
      true,
      { ignoreAtRules: ["utility"] },
    ],
    // Allow the Global CSS Selector
    "selector-pseudo-class-no-unknown": [
      true,
      { ignorePseudoClasses: ["global"] },
    ],
    // Enforces the order of the CSS properties to be in alphabetical order
    "order/properties-alphabetical-order": true,
    "no-descending-specificity": null,
    // Disables the Level-4 Media Queries; Since they're more exotic and less known
    "media-feature-range-notation": "prefix",
    // Adopts the import notation from `postcss-import`
    "import-notation": "string",
    // Chrome 111-119 still needs this prefix (Vite's default build target is
    // Chrome 111, and the APK runs on whatever WebView the phone has):
    // unprefixed background-clip: text arrived in Chrome 120.
    "property-no-vendor-prefix": [
      true,
      { ignoreProperties: ["-webkit-background-clip"] },
    ],
  },
}
