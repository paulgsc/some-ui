import type { Preset } from "@eslint/define-config.js"

/**
 * On by default (included in maishatuRecommended). Like wasm-loader-guard this
 * isn't a style preference but a regression guard for a config invariant the
 * build system depends on — a React library with react missing from
 * peerDependencies is never intentional, and the failure is otherwise only
 * caught at runtime in a consuming app.
 */
const reactPeerDependencyConfig: Preset = [
  {
    files: ["**/*.{js,jsx,ts,tsx,cts,mts}"],
    rules: {
      "react-peer-dependency/require-react-peer-dependency": "error",
    },
  },
]

export default reactPeerDependencyConfig
