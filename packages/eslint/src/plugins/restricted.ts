import { restrictedSyntax } from "@eslint/rules/index.js"

/** The `restricted` Oxlint JS plugin; each module here is one `jsPlugins` entry. */
const restrictedPlugin = {
  meta: { name: "restricted" },
  rules: {
    syntax: restrictedSyntax,
  },
}

export default restrictedPlugin
