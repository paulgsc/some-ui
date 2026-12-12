import {
  defineConfig,
  ownerGuardConfig,
  uiRecommended,
} from "@some-ui/eslint-kit"

// ownerGuardConfig: aph's screens act on values other things own (the
// host's clock, the store's entries). See the config's doc comment.
export default defineConfig(uiRecommended, ownerGuardConfig)
