import { readdir, readFile, mkdir, cp } from "node:fs/promises"
import { resolve, extname, relative } from "node:path"
import { build } from "esbuild"

const root = resolve("dist/client")
const assets: Record<string, { type: string; body: string }> = {}
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
}
for (const dirent of await readdir(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!dirent.isFile()) continue
  const path = resolve(dirent.parentPath, dirent.name)
  const type = mime[extname(path)]
  if (!type) throw new Error(`Unexpected binary asset: ${path}`)
  assets[`/${relative(root, path)}`] = {
    body: await readFile(path, "utf8"),
    type,
  }
}
await mkdir("dist/server", { recursive: true })
await build({
  entryPoints: ["src/server/worker.ts"],
  bundle: true,
  platform: "browser",
  format: "esm",
  outfile: "dist/server/index.js",
  define: { __CARE_ASSETS__: JSON.stringify(assets) },
  minify: true,
})
await cp("drizzle", "dist/drizzle", { recursive: true })
