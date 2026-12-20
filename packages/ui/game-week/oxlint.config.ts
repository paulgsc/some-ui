import {
  defineConfig,
  ownerGuardConfig,
  patternEmbedder,
  uiRecommended,
} from "@some-ui/eslint-kit"

// ownerGuardConfig: this page reads values the runtime owns and moves on.
// See the config's doc comment. patternEmbedder: the runtime runs the take
// pattern's take effects, since its machine embeds the pattern's step.
export default defineConfig(
  uiRecommended,
  ownerGuardConfig,
  patternEmbedder(["src/lib/runtime.ts"])
)
