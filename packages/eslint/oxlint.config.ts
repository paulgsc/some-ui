import { defineConfig, maishatuRecommended } from "./dist/esm/index.js"

export default defineConfig(maishatuRecommended, [
  // tests/lint-fixtures/** is fixture input, not source of this package's
  // own: every "violation" in there is deliberate - the lint tests feed these
  // files to Oxlint and assert on the exact messages produced. Linting them
  // here too would just report those intentional violations as if they were
  // real bugs.
  { ignorePatterns: ["tests/lint-fixtures/**"] },
])
