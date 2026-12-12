import type { Preset, Rules } from "@eslint/define-config.js"

const unusedVarsOptions = {
  vars: "all",
  caughtErrors: "all",
  varsIgnorePattern: "^_",
  argsIgnorePattern: "^_",
} as const

/**
 * `@eslint/js`'s recommended rules as of ESLint 10, on every file. Two are
 * not here: `no-dupe-args` and `no-octal`, which an ES module or a
 * TypeScript file cannot break, since both are errors in strict code (C2192).
 * `no-fallthrough` is base.config.ts's, with its options: a block naming only
 * its severity here would drop them.
 */
const eslintRecommended: Rules = {
  "constructor-super": "error",
  "for-direction": "error",
  "getter-return": "error",
  "no-async-promise-executor": "error",
  "no-case-declarations": "error",
  "no-class-assign": "error",
  "no-compare-neg-zero": "error",
  "no-cond-assign": "error",
  "no-const-assign": "error",
  "no-constant-binary-expression": "error",
  "no-constant-condition": "error",
  "no-control-regex": "error",
  "no-debugger": "error",
  "no-delete-var": "error",
  "no-dupe-class-members": "error",
  "no-dupe-else-if": "error",
  "no-dupe-keys": "error",
  "no-duplicate-case": "error",
  "no-empty": "error",
  "no-empty-character-class": "error",
  "no-empty-pattern": "error",
  "no-empty-static-block": "error",
  "no-ex-assign": "error",
  "no-extra-boolean-cast": "error",
  "no-func-assign": "error",
  "no-global-assign": "error",
  "no-import-assign": "error",
  "no-invalid-regexp": "error",
  "no-irregular-whitespace": "error",
  "no-loss-of-precision": "error",
  "no-misleading-character-class": "error",
  "no-new-native-nonconstructor": "error",
  "no-nonoctal-decimal-escape": "error",
  "no-obj-calls": "error",
  "no-prototype-builtins": "error",
  "no-redeclare": "error",
  "no-regex-spaces": "error",
  "no-self-assign": "error",
  "no-setter-return": "error",
  "no-shadow-restricted-names": "error",
  "no-sparse-arrays": "error",
  "no-this-before-super": "error",
  "no-unassigned-vars": "error",
  "no-undef": "error",
  "no-unexpected-multiline": "error",
  "no-unreachable": "error",
  "no-unsafe-finally": "error",
  "no-unsafe-negation": "error",
  "no-unsafe-optional-chaining": "error",
  "no-unused-labels": "error",
  "no-unused-private-class-members": "error",
  "no-unused-vars": "error",
  "no-useless-assignment": "error",
  "no-useless-backreference": "error",
  "no-useless-catch": "error",
  "no-useless-escape": "error",
  "no-with": "error",
  "preserve-caught-error": "error",
  "require-yield": "error",
  "use-isnan": "error",
  "valid-typeof": "error",
}

/**
 * The core rules typescript-eslint's `eslintRecommended` switched off on TS
 * files because the compiler reports them, at their recommended settings.
 * Not the three that cannot see TypeScript declarations: they report
 * overloads and type-only globals (NodeJS.ProcessEnv, JSX.Element).
 */
const compilerOwnedCoreRules: Rules = {
  "constructor-super": "error",
  "getter-return": "error",
  "no-class-assign": "error",
  "no-const-assign": "error",
  "no-dupe-keys": "error",
  "no-func-assign": "error",
  "no-import-assign": "error",
  "no-new-native-nonconstructor": "error",
  "no-obj-calls": "error",
  "no-setter-return": "error",
  "no-this-before-super": "error",
  "no-unreachable": "error",
  "no-unsafe-negation": "error",
  "no-with": "error",
}

/** typescript-eslint's `eslintRecommended`: off what tsc reports, on four. */
const tsEslintRecommended: Rules = {
  ...Object.fromEntries(
    Object.keys(compilerOwnedCoreRules).map((rule) => [rule, "off"])
  ),
  "no-dupe-class-members": "off",
  "no-redeclare": "off",
  "no-undef": "off",
  "no-var": "error",
  "prefer-const": "error",
  "prefer-rest-params": "error",
  "prefer-spread": "error",
}

const typescriptConfig: Preset = [
  // Every file, JS included. On TS files `tsEslintRecommended` (below) turns
  // off the core rules the compiler already enforces, `no-undef` among them;
  // `no-unreachable` only while the tsconfig keeps allowUnreachableCode false.
  { rules: eslintRecommended },
  {
    files: ["**/*.{js,mjs,cjs}"],
    rules: {
      "no-unused-vars": ["error", unusedVarsOptions],
    },
  },
  {
    files: ["**/*.{ts,tsx,cts,mts}"],
    // The rules that need types are in typed.config.ts.
    rules: {
      ...tsEslintRecommended,
      // ── Unused vars ──────────────────────────────────────────────────────
      // Oxlint's `no-unused-vars` reads TypeScript, as typescript-eslint's did.
      "no-unused-vars": ["error", unusedVarsOptions],
      "no-unused-expressions": "error",

      // ── Redeclaration ────────────────────────────────────────────────────
      // Off on TypeScript (C2192): tsc reports every redeclaration there
      // (TS2300, TS2451), and `no-var` leaves no `var` to redeclare. Oxlint's
      // `no-redeclare` is the core rule, which cannot see TypeScript: it
      // reports a type and a value sharing a name, and a `declare` of a
      // built-in global, where typescript-eslint's version did not.
      "no-redeclare": "off",

      // ── Imports / types ──────────────────────────────────────────────────
      "typescript/consistent-type-imports": [
        "error",
        { prefer: "type-imports", disallowTypeAnnotations: true },
      ],
      "typescript/consistent-type-definitions": ["error", "type"],
      "typescript/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],

      // ── Function signatures ──────────────────────────────────────────────
      "typescript/explicit-function-return-type": [
        "error",
        { allowIIFEs: true },
      ],

      // ── any / unknown safety ─────────────────────────────────────────────
      "typescript/no-explicit-any": "error",

      // ── Enum / literal safety ────────────────────────────────────────────
      "typescript/prefer-literal-enum-member": [
        "error",
        { allowBitwiseExpressions: true },
      ],

      // ── Indexed access safety ────────────────────────────────────────────
      // Shadowed in every preset: react.config.ts's `restricted/syntax`
      // covers the same files and comes after, so this list never applies
      // there (it never did under ESLint either).
      "restricted/syntax": [
        "error",
        {
          selector: "MemberExpression[computed=true]",
          message:
            "Unsafe indexed access. Prefer iteration, .at(), or a safe helper.",
        },
      ],

      // ── Type parameters / generics ───────────────────────────────────────
      "typescript/array-type": ["error", { default: "generic" }],
      "typescript/no-unnecessary-type-constraint": "error",

      // ── Class / constructor ──────────────────────────────────────────────
      "no-useless-constructor": "error",
    },
  },

  // ── Rollup configs ────────────────────────────────────────────────────────
  {
    files: ["**/*rollup*.ts"],
    rules: {
      "typescript/explicit-function-return-type": "off",
    },
  },

  // ── Tool config files ─────────────────────────────────────────────────────
  // Most packages' tsconfig covers only src/, so no compiler checks
  // vite.config.ts and its kin: the compiler-owned core rules that
  // understand TypeScript come back.
  {
    files: [
      "**/vitest.config.{ts,js}",
      "**/vitest.config.*.{ts,js}",
      "**/vite.config.{ts,js}",
      "**/vite.config.*.{ts,js}",
    ],
    rules: { ...compilerOwnedCoreRules, "no-dupe-class-members": "error" },
  },
]

export default typescriptConfig
