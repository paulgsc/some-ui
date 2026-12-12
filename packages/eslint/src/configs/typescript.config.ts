import eslint from "@eslint/js"
import typescriptParser from "@typescript-eslint/parser"
import { defineConfig } from "eslint/config"
import tseslint from "typescript-eslint"

const unusedVarsOptions = {
  vars: "all",
  caughtErrors: "all",
  varsIgnorePattern: "^_",
  argsIgnorePattern: "^_",
} as const

// The core rules `eslintRecommended` switches off on TS files because the
// compiler reports them, at their `@eslint/js` recommended settings. Not the
// three that cannot see TypeScript declarations: they report overloads and
// type-only globals (NodeJS.ProcessEnv, JSX.Element).
const typeBlindRules = new Set([
  "no-redeclare",
  "no-dupe-class-members",
  "no-undef",
])
const compilerOwnedCoreRules = Object.fromEntries(
  Object.entries(eslint.configs.recommended.rules).filter(
    ([rule]) =>
      Object.hasOwn(tseslint.configs.eslintRecommended.rules ?? {}, rule) &&
      !typeBlindRules.has(rule)
  )
)

export default defineConfig(
  // Every file, JS included. On TS files `eslintRecommended` (below) turns
  // off the core rules the compiler already enforces, `no-undef` among them;
  // `no-unreachable` only while the tsconfig keeps allowUnreachableCode false.
  eslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs}"],
    rules: {
      "no-unused-vars": ["error", unusedVarsOptions],
    },
  },
  {
    files: ["**/*.{ts,tsx,cts,mts}"],
    plugins: {
      "@typescript-eslint": tseslint.plugin,
    },
    // No `projectService`: ESLint builds no TypeScript program. The rules
    // that need types run under Oxlint's type-aware mode, from the root
    // `.oxlintrc.json` (C2160), so nothing here ties lint to a TypeScript
    // version.
    languageOptions: {
      parser: typescriptParser,
    },
    extends: [tseslint.configs.eslintRecommended],
    rules: {
      // ── Unused vars ──────────────────────────────────────────────────────
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": ["error", unusedVarsOptions],
      "@typescript-eslint/no-unused-expressions": "error",

      // ── Redeclaration ────────────────────────────────────────────────────
      // Core `no-redeclare` cannot see TypeScript, so it reports every
      // overload signature as a redeclaration of the implementation - which
      // is not a mistake, it is the only way to write an overloaded function.
      // The typescript-eslint version understands overloads and declaration
      // merging, and is the documented replacement (`eslintRecommended`
      // turns the core rule off).
      "@typescript-eslint/no-redeclare": "error",

      // ── Imports / types ──────────────────────────────────────────────────
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", disallowTypeAnnotations: true },
      ],
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],

      // ── Function signatures ──────────────────────────────────────────────
      "@typescript-eslint/explicit-function-return-type": [
        "error",
        { allowIIFEs: true },
      ],

      // ── any / unknown safety ─────────────────────────────────────────────
      "@typescript-eslint/no-explicit-any": "error",
      // The type-aware any/unknown rules (no-unsafe-return,
      // no-unsafe-argument) run under Oxlint (.oxlintrc.json).

      // ── Enum / literal safety ────────────────────────────────────────────
      "@typescript-eslint/prefer-literal-enum-member": [
        "error",
        { allowBitwiseExpressions: true },
      ],

      // ── Indexed access safety ────────────────────────────────────────────
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[computed=true]",
          message:
            "Unsafe indexed access. Prefer iteration, .at(), or a safe helper.",
        },
      ],

      // ── Type parameters / generics ───────────────────────────────────────
      "@typescript-eslint/array-type": ["error", { default: "generic" }],
      "@typescript-eslint/no-unnecessary-type-constraint": "error",

      // ── Class / constructor ──────────────────────────────────────────────
      "@typescript-eslint/no-useless-constructor": "error",
    },
  },

  // ── Rollup configs ────────────────────────────────────────────────────────
  {
    files: ["**/*rollup*.ts"],
    rules: {
      "@typescript-eslint/explicit-function-return-type": "off",
    },
  },

  // ── Tool config files ─────────────────────────────────────────────────────
  // Most packages' tsconfig covers only src/, so no compiler checks
  // vite.config.ts and its kin: the compiler-owned core rules that
  // understand TypeScript come back. (.oxlintrc.json keeps its type-aware
  // rules off them too.)
  {
    files: [
      "**/vitest.config.{ts,js}",
      "**/vitest.config.*.{ts,js}",
      "**/vite.config.{ts,js}",
      "**/vite.config.*.{ts,js}",
    ],
    rules: compilerOwnedCoreRules,
  },
  // The TS-aware stand-in for core no-dupe-class-members, on the TS configs
  // only: the plugin is not loaded for .js files.
  {
    files: [
      "**/vitest.config.ts",
      "**/vitest.config.*.ts",
      "**/vite.config.ts",
      "**/vite.config.*.ts",
    ],
    rules: {
      "@typescript-eslint/no-dupe-class-members": "error",
    },
  }
)
