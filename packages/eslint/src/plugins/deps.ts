import { noExtraneousDependencies } from "@eslint/rules/index.js"

/** The `deps` Oxlint JS plugin; each module here is one `jsPlugins` entry. */
const depsPlugin = {
  meta: { name: "deps" },
  rules: {
    "no-extraneous-dependencies": noExtraneousDependencies,
  },
}

export default depsPlugin
