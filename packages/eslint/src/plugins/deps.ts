import { noExtraneousDependencies } from "@eslint/rules/index.js"

/** import-x's `no-extraneous-dependencies`, as a house rule (C2191). */
const depsPlugin = {
  meta: { name: "deps" },
  rules: {
    "no-extraneous-dependencies": noExtraneousDependencies,
  },
}

export default depsPlugin
