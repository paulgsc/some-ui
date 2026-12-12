import {
  defineConfig,
  logGuardConfig,
  maishatuRecommended,
} from "@some-ui/eslint-kit"

// MB3 (README.md): the one console call is `report`'s, and logs a message.
export default defineConfig(maishatuRecommended, logGuardConfig)
