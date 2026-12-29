import {
  baseConfig,
  catchGuardConfig,
  compiledPackageStyleImportBanPattern,
  depsOverrideConfig,
  exhaustiveSwitchConfig,
  extensionsCharterConfig,
  extensionsSecurityConfig,
  failureLogConfig,
  fitsTheBoxConfig,
  intentGuardConfig,
  keptRecordConfig,
  lazyRegistryConfig,
  logGuardConfig,
  oneOwnerConfig,
  ownerGuardConfig,
  patternEmbedder,
  parentRelativeDynamicImportSelectors,
  parentRelativeImportPattern,
  queryGuardConfig,
  rawSourceConfig,
  reactConfig,
  reactImportBanSelectors,
  reactPeerDependencyConfig,
  routerDynamicImportSelectors,
  routerImportBanPattern,
  styleImportProtocolConfig,
  switchLintConfig,
  tailwindIdiomConfig,
  takeEndingLeads,
  testsOverrideConfig,
  themeProtocolConfig,
  themeProviderBanPattern,
  toolsOverrideConfig,
  typedConfig,
  typescriptConfig,
  wasmLoaderGuardConfig,
} from "./configs/index.js"
import type { Preset } from "./define-config.js"

/**
 * A workspace's `oxlint.config.ts` exports `defineConfig(preset, ...blocks)`:
 * see define-config.ts for how the blocks become Oxlint's config (C2190).
 */
export { defineConfig } from "./define-config.js"
export type {
  Block,
  IgnoreBlock,
  LintConfig,
  Preset,
  Rules,
} from "./define-config.js"

/**
 * Full recommended preset
 */
export const maishatuRecommended: Preset = [
  ...baseConfig,
  ...typescriptConfig,
  ...typedConfig,
  ...reactConfig,
  ...reactPeerDependencyConfig,
  ...wasmLoaderGuardConfig,
  ...switchLintConfig,
  ...oneOwnerConfig,
  ...tailwindIdiomConfig,
  ...fitsTheBoxConfig,
  ...catchGuardConfig,
  ...failureLogConfig,
  ...toolsOverrideConfig,
  ...testsOverrideConfig,
  ...depsOverrideConfig,
]

/**
 * Non-stylistic preset
 */
export const maishatuNonStylistic: Preset = [
  ...baseConfig,
  ...typescriptConfig,
  ...typedConfig,
  ...reactConfig,
  ...reactPeerDependencyConfig,
  ...wasmLoaderGuardConfig,
  ...tailwindIdiomConfig,
  ...catchGuardConfig,
  ...failureLogConfig,
  ...toolsOverrideConfig,
  ...testsOverrideConfig,
]

// ── Extension configs ──────────────────────────────────────────────────────

export { extensionsSecurityConfig, extensionsCharterConfig }

// ── Switch-statement idiom rules ───────────────────────────────────────────
export { switchLintConfig }

// ── Reusable restricted/syntax fragments for workspace-level overrides ────
// See its own doc comment in react.config.ts.
export { parentRelativeDynamicImportSelectors, reactImportBanSelectors }

// ── Raw-source workspaces (no build step, so "../" is allowed) ───────────
// See raw-source.config.ts. Spread `rawSourceConfig` after a preset other
// than maishatuRecommended (extensionsRecommended, say).
export { rawSourceConfig }

// ── Intent boundary guard (#937 S1) ─────────────────────────────────────────
export { intentGuardConfig }

// ── Query-hook default-elision guard (#968/MS8) ────────────────────────────
export { queryGuardConfig }

// ── State seeded from a prop or the clock (#1659) ──────────────────────────
export { ownerGuardConfig }

// ── A kept record read only through core-utils' storage owner (KR1) ───────
export { keptRecordConfig }

// ── One reporter, an error's message only (apps/mailbox, MB3); and, in
// every preset's `src/`, failures through `reportFailure` (FT1) ───────────
export { logGuardConfig, failureLogConfig }

// ── A catch that drops its error says why (FT2), in every preset ──────────
export { catchGuardConfig }

// ── Tailwind static-classname idiom rules ──────────────────────────────────
export { fitsTheBoxConfig }

// ── Theme protocol (reusable UI must inherit its theme, not choose one) ────
export { themeProtocolConfig, themeProviderBanPattern }
export { paletteRatchet } from "./configs/index.js"

// ── Parent-relative import ban (base.config.ts), for a workspace that sets
// its own `no-restricted-imports` and so must restate it ──────────────────
export { parentRelativeImportPattern }

// ── Router boundary (reusable UI must not import a router/framework) ───────
export { routerImportBanPattern, routerDynamicImportSelectors }

// ── Package-style-import boundary (an app must not import a workspace
// package's compiled style.css — #636, paulgsc/some-ui#1146) ───────────────
export { styleImportProtocolConfig, compiledPackageStyleImportBanPattern }

// ── Lazy content-registry loading ──────────────────────────────────────────
export { lazyRegistryConfig }
export { tailwindIdiomConfig }

// ── The type-aware rules (C2160), and www's exhaustive switch ─────────────
export { typedConfig, exhaustiveSwitchConfig }
export { oneOwnerConfig, patternEmbedder, takeEndingLeads }

/**
 * Recommended preset for browser-extension workspaces.
 * Extends maishatuRecommended with AMO security rules and Good-Citizen Charter lints.
 */
export const extensionsRecommended: Preset = [
  ...maishatuRecommended,
  ...extensionsSecurityConfig,
  ...extensionsCharterConfig,
  // FT1 is www's: an extension is not in its bundle, and records what it
  // decides in its own flight recorder (extensions/common/src/observability),
  // so `no-console` alone holds its console use.
  {
    files: ["src/**/*.{js,mjs,ts,tsx,jsx}"],
    rules: { "log-guard/console-reports-message-only": "off" },
  },
]

/**
 * Recommended preset for reusable UI workspaces (`packages/ui/*`).
 *
 * Extends maishatuRecommended with the theme protocol, which only means
 * something for a *library*. A host — apps/www, a story, an extension popup —
 * is the thing that legitimately picks a theme and opens a boundary; a
 * reusable component is the thing that must inherit one. Enforcing the rules
 * everywhere would flag exactly the hosts that are doing it right, so the
 * preset is scoped by who extends it, the same way `appsRecommended` and
 * `extensionsRecommended` are. `keptRecordConfig` rides along: a UI package's
 * stores read the page's storage only through core-utils (KR1).
 */
export const uiRecommended: Preset = [
  ...maishatuRecommended,
  ...themeProtocolConfig,
  ...keptRecordConfig,
]

/**
 * Recommended preset for deployable apps (`apps/*`).
 *
 * Extends maishatuRecommended with the lints that only mean something for a
 * thing that ships a bundle: lazy-registry (only a host has an entry chunk
 * a static import can short-circuit) and styleImportProtocolConfig (only a
 * host has the index.css and main.tsx that could reopen #636).
 *
 * The parallel is `extensionsRecommended`. A lint that can limit itself by
 * file glob or call site may sit in maishatuRecommended and stay inert where
 * it does not apply; a lint that must look at every source file cannot, so
 * it is scoped by who extends it.
 */
export const appsRecommended: Preset = [
  ...maishatuRecommended,
  ...lazyRegistryConfig,
  ...styleImportProtocolConfig,
]

/**
 * maishatuRecommended for a workspace that ships raw TS source with no build
 * step of its own; see raw-source.config.ts.
 */
export const rawSourceRecommended: Preset = [
  ...maishatuRecommended,
  ...rawSourceConfig,
]

export default maishatuRecommended
