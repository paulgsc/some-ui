import { resolve } from "node:path"
import { TEST_TIMEOUT_MS } from "@some-ui/vite-config/vitest"
import { defineConfig } from "vitest/config"

import { buildAudiencePlugin } from "./build.profiles.ts"

/**
 * Scoped to src/**: vitest's default glob would also pick up tests/, whose
 * specs are Playwright-only.
 */
export default defineConfig({
  // Serves `virtual:build-profile` (src/lib/build-profile), default profile,
  // without the import-gate check (gated-route tests sit outside the gate).
  plugins: [buildAudiencePlugin({ checkGates: false })],
  test: {
    // TCU1, as the shared presets: Testing Library unmounts what a test
    // rendered only where `afterEach` is a global.
    globals: true,
    // VP1: a loaded CI runner fits in it.
    testTimeout: TEST_TIMEOUT_MS,
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
  },
  resolve: {
    alias: {
      // Before "@": vite's alias matcher takes the first prefix match.
      "@/style.context": resolve(import.meta.dirname, "./style.context.ts"),
      // Same reason, same placement: read by the audience-gate test.
      "@/build.profiles": resolve(import.meta.dirname, "./build.profiles.ts"),
      "@/build.paths": resolve(import.meta.dirname, "./build.paths.ts"),
      "@/build.minify": resolve(import.meta.dirname, "./build.minify.ts"),
      "@/build.treeshake": resolve(import.meta.dirname, "./build.treeshake.ts"),
      "@/file-host.dev": resolve(import.meta.dirname, "./file-host.dev.ts"),
      "@/stage-packages": resolve(
        import.meta.dirname,
        "./scripts/stage-packages.ts"
      ),
      // tsconfig's `@tests/*`: a unit test holds a fit page's copy to its
      // original (`lib/scene-ask/index.test.ts`).
      "@tests": resolve(import.meta.dirname, "./tests"),
      // Mirrors vite.config.ts's "@" -> "./src" alias, which this config
      // doesn't extend.
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
