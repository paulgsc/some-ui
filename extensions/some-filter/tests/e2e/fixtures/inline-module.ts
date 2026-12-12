/**
 * Compiles one `src/adapter` module into a classic script that real-Chromium
 * specs inject into a bare test page (`addScriptTag({ content })`, which has
 * no URL to resolve ES imports against). Vite's own lib build bundles its
 * imports, strips the types and writes an IIFE whose top-level `var
 * <globalName>` is `window[globalName]` in a classic script. `configFile:
 * false` skips the extension's multi-entry `vite.config.ts`.
 */

import path from "path"
import { fileURLToPath } from "url"
import { build } from "vite"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_ROOT = path.resolve(__dirname, "../../..")

export async function compileAdapterModuleForBrowser(
  fileName: string,
  globalName: string
): Promise<string> {
  const result = await build({
    root: PACKAGE_ROOT,
    configFile: false,
    resolve: {
      alias: {
        "@filter": path.join(PACKAGE_ROOT, "src"),
      },
    },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path.join(PACKAGE_ROOT, "src/adapter", fileName),
        name: globalName,
        formats: ["iife"],
        fileName: () => `${globalName}.iife.js`,
      },
    },
    logLevel: "warn",
  })

  // `write: false` resolves to a `RolldownOutput` (or, in this configuration,
  // an array of exactly one) whose `.output` holds the single IIFE chunk.
  // Watch mode's `RolldownWatcher` is never requested.
  const single = Array.isArray(result) ? result[0] : result
  if (single === undefined || !("output" in single)) {
    throw new Error(
      `[inline-module] vite build of ${fileName} returned an unexpected (watch-mode) result`
    )
  }
  const [chunk] = single.output
  if (chunk === undefined || chunk.type !== "chunk") {
    throw new Error(
      `[inline-module] vite build of ${fileName} produced no JS chunk`
    )
  }
  return chunk.code
}
