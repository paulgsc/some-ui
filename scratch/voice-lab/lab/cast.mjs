import { createJiti } from "../../../packages/some-styles/node_modules/jiti/lib/jiti.mjs"
const j = createJiti(import.meta.url)
const m = await j.import(
  new URL("../../../packages/some-styles/src/brand/cast.ts", import.meta.url)
    .href
)
const fs = await import("fs")
fs.writeFileSync(process.argv[2] + "/mochi.svg", m.characterSvg("mochi", 160))
fs.writeFileSync(process.argv[2] + "/tin.svg", m.characterSvg("tin-owlet", 160))
