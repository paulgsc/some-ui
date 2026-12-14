import type { Preset } from "@eslint/define-config.js"

/**
 * On by default (in maishatuRecommended): a bare `import("<wasm-crate>")`
 * outside createWasmLoader() is never intentional.
 *
 */
const wasmLoaderGuardConfig: Preset = [
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,cts,mts}"],
    rules: {
      "wasm-loader-guard/no-bare-wasm-singleton": "error",
    },
  },
]

export default wasmLoaderGuardConfig
