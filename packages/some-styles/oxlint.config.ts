import {
  defineConfig,
  keptRecordConfig,
  rawSourceRecommended,
} from "@some-ui/eslint-kit"

// Raw source with no build step, so "../" stays allowed: see the kit's
// raw-source.config.ts.
export default defineConfig(rawSourceRecommended, keptRecordConfig)
