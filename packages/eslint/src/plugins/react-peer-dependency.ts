import { requireReactPeerDependency } from "@eslint/rules/index.js"

/**
 * Plugin enforcing the React-library externalization invariant: any workspace
 * that builds with the shared `@some-ui/vite-config` (which force-externalizes
 * react/react-dom) must declare them in `peerDependencies`, or the emitted
 * bundle can leak a runtime `require("react")` that only fails when a consumer
 * loads it. See rules/require-react-peer-dependency.ts.
 */
const reactPeerDependencyPlugin = {
  meta: { name: "react-peer-dependency" },
  rules: {
    "require-react-peer-dependency": requireReactPeerDependency,
  },
}

export default reactPeerDependencyPlugin
