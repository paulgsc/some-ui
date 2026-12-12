import { restrictedSyntax } from "@eslint/rules/index.js"

/** ESLint's `no-restricted-syntax`, as a house rule (C2191). */
const restrictedPlugin = {
  meta: { name: "restricted" },
  rules: {
    syntax: restrictedSyntax,
  },
}

export default restrictedPlugin
