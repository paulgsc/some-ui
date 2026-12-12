import type { Preset, Rules } from "@eslint/define-config.js"

const files = ["**/*.{mdx,js,jsx,ts,tsx}"]

/**
 * Two selectors: a plain string literal (`import("../foo")`) and a template
 * literal with no interpolation before the traversal
 * (`` import(`../foo`) ``, or `` import(`../${dir}/foo`) `` - only the
 * literal's first quasi has to start with "../" for either to be a parent-
 * relative path). `ImportExpression.source` is a `TemplateLiteral` node for
 * the latter, which has no `.value` - only `.quasis[n].value.cooked` - so
 * the plain-literal selector alone doesn't see it.
 *
 * Exported because a later block replaces a rule's value wholesale: (1) a raw-source workspace that turns this guard off (see
 * base.config.ts) redeclares `restricted/syntax` with just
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

/**
 * The recommended sets of the plugins ESLint ran, as Oxlint's built-ins
 * name them (C2190). Four of their rules have no Oxlint counterpart and are
 * not here (C2192): `react/jsx-uses-react` and `react/jsx-uses-vars`, which
 * only fed core `no-unused-vars` (Oxlint's sees JSX itself);
 * `react/no-deprecated`, which `typescript/no-deprecated` covers with types;
 * and `react-hooks/config` and `react-hooks/gating`, which check React
 * Compiler options this repo does not set.
 */
const jsxA11yRecommended = {
  "jsx-a11y/alt-text": "error",
  "jsx-a11y/anchor-has-content": "error",
  "jsx-a11y/anchor-is-valid": "error",
  "jsx-a11y/aria-activedescendant-has-tabindex": "error",
  "jsx-a11y/aria-props": "error",
  "jsx-a11y/aria-proptypes": "error",
  "jsx-a11y/aria-role": "error",
  "jsx-a11y/aria-unsupported-elements": "error",
  "jsx-a11y/autocomplete-valid": "error",
  "jsx-a11y/click-events-have-key-events": "error",
  "jsx-a11y/heading-has-content": "error",
  "jsx-a11y/html-has-lang": "error",
  "jsx-a11y/iframe-has-title": "error",
  "jsx-a11y/img-redundant-alt": "error",
  "jsx-a11y/interactive-supports-focus": [
    "error",
    {
      tabbable: [
        "button",
        "checkbox",
        "link",
        "searchbox",
        "spinbutton",
        "switch",
        "textbox",
      ],
    },
  ],
  "jsx-a11y/label-has-associated-control": "error",
  "jsx-a11y/media-has-caption": "error",
  "jsx-a11y/mouse-events-have-key-events": "error",
  "jsx-a11y/no-access-key": "error",
  "jsx-a11y/no-autofocus": "error",
  "jsx-a11y/no-distracting-elements": "error",
  "jsx-a11y/no-interactive-element-to-noninteractive-role": [
    "error",
    { tr: ["none", "presentation"], canvas: ["img"] },
  ],
  "jsx-a11y/no-noninteractive-element-interactions": [
    "error",
    {
      handlers: [
        "onClick",
        "onError",
        "onLoad",
        "onMouseDown",
        "onMouseUp",
        "onKeyPress",
        "onKeyDown",
        "onKeyUp",
      ],
      alert: ["onKeyUp", "onKeyDown", "onKeyPress"],
      body: ["onError", "onLoad"],
      dialog: ["onKeyUp", "onKeyDown", "onKeyPress"],
      iframe: ["onError", "onLoad"],
      img: ["onError", "onLoad"],
    },
  ],
  "jsx-a11y/no-noninteractive-element-to-interactive-role": [
    "error",
    {
      ul: [
        "listbox",
        "menu",
        "menubar",
        "radiogroup",
        "tablist",
        "tree",
        "treegrid",
      ],
      ol: [
        "listbox",
        "menu",
        "menubar",
        "radiogroup",
        "tablist",
        "tree",
        "treegrid",
      ],
      li: [
        "menuitem",
        "menuitemradio",
        "menuitemcheckbox",
        "option",
        "row",
        "tab",
        "treeitem",
      ],
      table: ["grid"],
      td: ["gridcell"],
      fieldset: ["radiogroup", "presentation"],
    },
  ],
  "jsx-a11y/no-noninteractive-tabindex": [
    "error",
    { tags: [], roles: ["tabpanel"], allowExpressionValues: true },
  ],
  "jsx-a11y/no-redundant-roles": "error",
  "jsx-a11y/no-static-element-interactions": [
    "error",
    {
      allowExpressionValues: true,
      handlers: [
        "onClick",
        "onMouseDown",
        "onMouseUp",
        "onKeyPress",
        "onKeyDown",
        "onKeyUp",
      ],
    },
  ],
  "jsx-a11y/role-has-required-aria-props": "error",
  "jsx-a11y/role-supports-aria-props": "error",
  "jsx-a11y/scope": "error",
  "jsx-a11y/tabindex-no-positive": "error",
} satisfies Rules

const reactRecommended = {
  "react/display-name": "error",
  "react/jsx-key": "error",
  "react/jsx-no-comment-textnodes": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/jsx-no-target-blank": "error",
  "react/jsx-no-undef": "error",
  "react/no-children-prop": "error",
  "react/no-danger-with-children": "error",
  "react/no-direct-mutation-state": "error",
  "react/no-find-dom-node": "error",
  "react/no-is-mounted": "error",
  "react/no-render-return-value": "error",
  "react/no-string-refs": "error",
  "react/no-unescaped-entities": "error",
  "react/no-unknown-property": "error",
  "react/react-in-jsx-scope": "error",
  "react/require-render-return": "error",
} satisfies Rules

/** eslint-plugin-react-hooks 7's recommended set, React Compiler rules too. */
const reactHooksRecommended = {
  "react/rules-of-hooks": "error",
  "react/exhaustive-deps": "warn",
  "react/static-components": "error",
  "react/use-memo": "error",
  "react/preserve-manual-memoization": "error",
  "react/incompatible-library": "warn",
  "react/immutability": "error",
  "react/globals": "error",
  "react/refs": "error",
  "react/set-state-in-effect": "error",
  "react/error-boundaries": "error",
  "react/purity": "error",
  "react/set-state-in-render": "error",
  "react/unsupported-syntax": "warn",
} satisfies Rules

const reactConfig: Preset = [
  {
    files,
    rules: {
      ...jsxA11yRecommended,
      ...reactRecommended,
      ...reactHooksRecommended,

      // "You Might Not Need an Effect" (react.dev/learn/you-might-not-need-an-effect)
      // as lint, its strict set, run as an Oxlint JS plugin. no-event-handler
      // is off: it reads any effect keyed on a prop as an event handler,
      // which here is mostly focus(), timers and audio cues that really are
      // synchronization.
      "react-you-might-not-need-an-effect/no-derived-state": "error",
      "react-you-might-not-need-an-effect/no-chain-state-updates": "error",
      "react-you-might-not-need-an-effect/no-adjust-state-on-prop-change":
        "error",
      "react-you-might-not-need-an-effect/no-reset-all-state-on-prop-change":
        "error",
      "react-you-might-not-need-an-effect/no-pass-live-state-to-parent":
        "error",
      "react-you-might-not-need-an-effect/no-pass-data-to-parent": "error",
      "react-you-might-not-need-an-effect/no-external-store-subscription":
        "error",
      "react-you-might-not-need-an-effect/no-initialize-state": "error",

      // ── Import rules ────────────────────────────────────────────────────
      // `import/no-unresolved` is not here (C2192): tsc reports an import it
      // cannot resolve in every TypeScript file, and Oxlint has no resolver
      // check of its own.
      //
      // A cycle within one workspace (IC1). `ignoreExternal` stops the walk
      // at node_modules and at other workspaces, which turbo already holds
      // acyclic: no path back into this package runs through them. A dynamic
      // `import()` back edge counts too: move what both ends share into a
      // third module.
      "import/no-cycle": ["error", { ignoreExternal: true }],
      "import/named": "error",
      "import/export": "error",
      "import/no-anonymous-default-export": "error",
      // Ordering is the formatter's (Oxfmt); duplicates are flagged here.
      "import/no-duplicates": "error",
      // import-x's rule, as a house rule (C2191): Oxlint has none.
      "deps/no-extraneous-dependencies": [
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
      "react/no-unknown-property": "off",
      "react/react-in-jsx-scope": "off",

      "react/no-array-index-key": "warn",
      "react/no-unstable-nested-components": ["error", { allowAsProps: false }],
      "react/self-closing-comp": "error",
      "react/jsx-no-useless-fragment": ["error", { allowExpressions: true }],
      "react/jsx-no-target-blank": "off",

      // ── React Hooks rules ────────────────────────────────────────────────
      // exhaustive-deps at error level — warnings get ignored in large codebases
      "react/exhaustive-deps": "error",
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
      // Deliberately here, not in typescript.config.ts: a later block
      // replaces (never merges) a rule's value, and this block's `files`
      // glob (mdx/js/jsx/ts/tsx) is a superset of typescript.config.ts's,
      // spread after it in every preset - so a `restricted/syntax` entry
      // declared there would be silently shadowed by this one for every
      // file both blocks match.
      "restricted/syntax": [
        "error",
        ...reactImportBanSelectors,
        ...parentRelativeDynamicImportSelectors,
      ],
    },
  },
  {
    // tsc reports a missing named import and a duplicate export in
    // TypeScript; these two would repeat it, and fail on export shapes the
    // import plugin's export map cannot read that tsc accepts.
    files: ["**/*.{ts,tsx}"],
    rules: {
      "import/named": "off",
      "import/export": "off",
    },
  },
]

export default reactConfig
