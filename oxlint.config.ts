// The repository root's own files (scripts/, the root configs); every
// workspace has its own oxlint.config.ts, which Oxlint finds for the files
// under it.
import { defineConfig, maishatuRecommended } from "@some-ui/eslint-kit"

export default defineConfig(maishatuRecommended)
