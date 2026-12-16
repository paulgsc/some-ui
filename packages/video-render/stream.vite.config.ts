/**
 * The livestream runner as one file, `dist/stream/stream.mjs` (#3969): every
 * import bundled in, so the owner's computer needs only Node and the tools
 * `src/stream-tools.ts` runs, not an install of this repo.
 */
import { defineConfig } from "vite"

export default defineConfig({
  build: {
    ssr: "src/stream-cli.ts",
    outDir: "dist/stream",
    emptyOutDir: true,
    target: "node22",
    minify: false,
    rolldownOptions: { output: { format: "es", entryFileNames: "stream.mjs" } },
  },
  ssr: { noExternal: true, target: "node" },
})
