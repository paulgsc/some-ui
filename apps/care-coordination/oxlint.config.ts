import {
  appsRecommended,
  defineConfig,
  exhaustiveSwitchConfig,
} from "@some-ui/eslint-kit"

export default defineConfig(appsRecommended, exhaustiveSwitchConfig, [
  {
    files: ["scripts/build-worker.ts"],
    rules: {
      "deps/no-extraneous-dependencies": ["error", { devDependencies: true }],
    },
  },
])
