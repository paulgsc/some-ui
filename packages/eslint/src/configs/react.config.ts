// fixupConfigRules wraps eslint-plugin-react and eslint-plugin-jsx-a11y's
// recommended configs: both still call context methods removed in ESLint v10.
import path from "node:path"
import { fixupConfigRules } from "@eslint/compat"
import { noLatestRefEffect } from "@eslint/rules/index.js"
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript"
import importPlugin from "eslint-plugin-import-x"
import jsxA11yPlugin from "eslint-plugin-jsx-a11y"
import reactPlugin from "eslint-plugin-react"
import reactHooksPlugin from "eslint-plugin-react-hooks"
import effectsPlugin from "eslint-plugin-react-you-might-not-need-an-effect"
import { defineConfig } from "eslint/config"

const files = ["**/*.{mdx,js,jsx,ts,tsx}"]

/** `no-latest-ref-effect`: see the rule's header. */
export const effectGuardPlugin = {
  meta: { name: "effect-guard", version: "0.0.1" },
  rules: {
    "no-latest-ref-effect": noLatestRefEffect,
  },
}

/**
 * Two selectors: a plain string literal (`import("../foo")`) and a template
 * literal with no interpolation before the traversal
 * (`` import(`../foo`) ``, or `` import(`../${dir}/foo`) `` - only the
 * literal's first quasi has to start with "../" for either to be a parent-
 * relative path). `ImportExpression.source` is a `TemplateLiteral` node for
 * the latter, which has no `.value` - only `.quasis[n].value.cooked` - so
 * the plain-literal selector alone doesn't see it.
 *
 * Exported because flat config replaces a rule's value wholesale at the most
 * specific match: (1) a raw-source workspace that turns this guard off (see
 * base.config.ts) redeclares `no-restricted-syntax` with just
 * `reactImportBanSelectors`; (2) `extensions-security.config.ts`, spread after
 * this file in `extensionsRecommended`, must restate these selectors or they
 * go dark there.
 *
 */
export const parentRelativeDynamicImportSelectors = [
  {
    selector: "ImportExpression[source.value=/^\\.\\./]",
    message:
      "Parent-relative dynamic imports ('../') are not allowed - use this workspace's path alias instead.",
  },
  {
    selector:
      "ImportExpression[source.type='TemplateLiteral'][source.quasis.0.value.cooked=/^\\.\\./]",
    message:
      "Parent-relative dynamic imports ('../') are not allowed - use this workspace's path alias instead.",
  },
]

export const reactImportBanSelectors = [
  {
    selector:
      "ImportDeclaration[source.value='react'][specifiers.0.type='ImportDefaultSpecifier']",
    message:
      "Default React import not allowed since we use the TypeScript jsx-transform. If you need a global type that collides with a React named export (such as `MouseEvent`), try using `globalThis.MouseHandler`",
  },
  {
    selector:
      "ImportDeclaration[source.value='react'] :matches(ImportNamespaceSpecifier)",
    message:
      "Named * React import is not allowed. Please import what you need from React with Named Imports",
  },
]

// Cross-package specifiers (@some-ui/shared, @some-ui/react-hooks, ...) resolve
// via package.json main/exports pointing at dist/, which doesn't exist
// without a build. tsconfig.workspace-resolve.json maps them straight to
// source so every consuming package's ESLint run resolves them without
// requiring a build — see #394. Resolved to an absolute path (via
// import.meta.dirname, which follows the pnpm workspace symlink to this
// package's real location) so it works regardless of which package's
// eslint.config.js pulls this in or what its cwd is.
const workspaceResolveTsconfig = path.resolve(
  import.meta.dirname,
  "../../../tsconfig.workspace-resolve.json"
)

const importGraphExtensions = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]

export default defineConfig([
  ...fixupConfigRules([
    { files, ...jsxA11yPlugin.flatConfigs.recommended },
    { files, ...reactPlugin.configs.flat.recommended },
    { files, ...reactHooksPlugin.configs.flat.recommended },
  ]),
  // "You Might Not Need an Effect" (react.dev/learn/you-might-not-need-an-effect)
  // as lint. no-event-handler is off: it reads any effect keyed on a prop as an
  // event handler, which here is mostly focus(), timers and audio cues that
  // really are synchronization.
  {
    files,
    plugins: effectsPlugin.configs.strict.plugins,
    rules: {
      ...effectsPlugin.configs.strict.rules,
      "react-you-might-not-need-an-effect/no-event-handler": "off",
    },
  },
  {
    files,
    plugins: {
      import: importPlugin,
      "effect-guard": effectGuardPlugin,
    },
    settings: {
      react: {
        version: "detect",
      },
      // The extensions import-x reads a module graph from. Its default is
      // .js/.mjs/.cjs only, and it builds no export map for any other file:
      // import/no-cycle then never walks a .ts or .tsx import and stays
      // silent on every cycle (IC1, tests/react.lint.test.ts).
      "import-x/extensions": importGraphExtensions,
      // Two independent resolver instances, tried in order, rather than one
      // instance with a multi-entry `project` array: eslint-import-resolver-
      // typescript caches a resolved tsconfig's ResolverFactory keyed only by
      // tsconfig path, not by (tsconfig path, specifier). With a single
      // instance and multiple projects, the first specifier that resolves
      // via a package's own tsconfig.json poisons that cache entry, and
      // every later specifier short-circuits onto it — skipping the
      // workspace-resolve fallback entirely for the rest of the lint run.
      // Separate instances each get their own cache.
      "import-x/resolver-next": [
        createTypeScriptImportResolver({ alwaysTryTypes: true }),
        createTypeScriptImportResolver({
          project: workspaceResolveTsconfig,
          alwaysTryTypes: true,
        }),
      ],
    },
    rules: {
      // ── Import rules ────────────────────────────────────────────────────
      "import/no-unresolved": "error",
      // A cycle within one workspace (IC1). `ignoreExternal` stops the walk
      // at node_modules and at other workspaces, which turbo already holds
      // acyclic: no path back into this package runs through them, and
      // walking them was most of the rule's time (apps/www: 37s to 10s). A
      // dynamic `import()` back edge counts too: move what both ends share
      // into a third module.
      "import/no-cycle": ["error", { ignoreExternal: true }],
      "import/named": "error",
      "import/export": "error",
      "import/no-anonymous-default-export": "error",
      // Ordering is the formatter's (Oxfmt); duplicates are flagged here.
      "import/no-duplicates": "error",
      "import/no-extraneous-dependencies": [
        "error",
        {
          devDependencies: [
            "**/vite.config.*",
            "**/vitest.config.*",
            "**/playwright.config.*",

            "**/*.spec.*",
            "**/*.test.*",

            "**/*.setup.*",

            "**/__tests__/**",
            "**/tests/**",
          ],
        },
      ],
      // ── React component rules ────────────────────────────────────────────
      "react/function-component-definition": [
        "error",
        {
          namedComponents: "arrow-function",
          unnamedComponents: "arrow-function",
        },
      ],
      // react/jsx-uses-vars is omitted: ESLint v10 tracks JSX references
      // natively, and the rule conflicts with that.
      "react/no-unknown-property": "off",
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",

      "react/no-array-index-key": "warn",
      "react/no-unstable-nested-components": ["error", { allowAsProps: false }],
      "react/self-closing-comp": "error",
      "react/jsx-no-useless-fragment": ["error", { allowExpressions: true }],
      "react/jsx-no-target-blank": "off",

      // ── React Hooks rules ────────────────────────────────────────────────
      // exhaustive-deps at error level — warnings get ignored in large codebases
      "react-hooks/exhaustive-deps": "error",
      "effect-guard/no-latest-ref-effect": "error",

      // ── Accessibility rules ──────────────────────────────────────────────
      "jsx-a11y/alt-text": [
        "error",
        {
          elements: ["img"],
          img: ["Image"],
        },
      ],
      "jsx-a11y/heading-has-content": "off",
      "jsx-a11y/anchor-has-content": "off",
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",

      // ── Restricted syntax ────────────────────────────────────────────────
      // Deliberately here, not in typescript.config.ts: flat config replaces
      // (never merges) a rule's value at the most specific matching config,
      // and this file's `files` glob (mdx/js/jsx/ts/tsx) is a superset of
      // typescript.config.ts's, spread after it in every preset - so a
      // `no-restricted-syntax` entry declared there would be silently
      // shadowed by this one for every file both configs match.
      "no-restricted-syntax": [
        "error",
        ...reactImportBanSelectors,
        ...parentRelativeDynamicImportSelectors,
      ],
    },
  },
  {
    // tsc reports a missing named import and a duplicate export in
    // TypeScript. With import-x reading .ts and .tsx (IC1) these two would
    // repeat it, at about 5s of apps/www's lint, and fail on export shapes
    // its export map cannot read that tsc accepts.
    files: ["**/*.{ts,tsx}"],
    rules: {
      "import/named": "off",
      "import/export": "off",
    },
  },
])
