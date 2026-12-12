import { noBareWasmSingleton } from "@eslint/rules/index.js"

/**
 * Plugin guarding the UTL-WASM epic's (#529) canon: every wasm-bindgen
 * crate load/init/singleton must go through @some-ui/wasm-loader's
 * createWasmLoader(), not a hand-rolled per-workspace loader.
 */
const wasmLoaderGuardPlugin = {
  meta: { name: "wasm-loader-guard" },
  rules: {
    "no-bare-wasm-singleton": noBareWasmSingleton,
  },
}

export default wasmLoaderGuardPlugin
