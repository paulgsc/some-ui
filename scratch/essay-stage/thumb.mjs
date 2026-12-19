// The essay's thumbnail: @some-ui/video-render's one template (thumbnailPage), filled from essay.json's
// "thumbnail" (its genre, and its title: the title card's own words) and who speaks (the owner and a
// synthetic voice: "both"). Drawn as apps/www's record step draws one: 1280x720 at scale 1, the title
// at the largest size that reads at 320x180. Same inputs, same bytes.
// Usage: node thumb.mjs <repo> <essay.json> <out.png>
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
const [repo, cfg, out] = process.argv.slice(2)
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const { createJiti } = await import(
  `${repo}/packages/some-styles/node_modules/jiti/lib/jiti.mjs`
)
const j = createJiti(`${repo}/packages/video-render/src/`)
const T = await j.import(`${repo}/packages/video-render/src/thumbnail.ts`)
const { fontFiles } = await j.import(
  `${repo}/packages/video-motion/src/fonts.ts`
)
const E = JSON.parse(readFileSync(cfg, "utf8"))
const files = new Map(fontFiles())
const font = (name) =>
  `data:font/woff2;base64,${readFileSync(files.get(name)).toString("base64")}`
const fonts = {
  title: font("barlow-condensed-800.woff2"),
  label: font("barlow-condensed-600.woff2"),
}
const input = {
  genre: E.thumbnail.genre,
  title: E.cards.title.title,
  voices: "both",
}
const b = await chromium.launch()
const page = await b.newPage({
  viewport: { width: T.THUMBNAIL.width, height: T.THUMBNAIL.height },
  deviceScaleFactor: 1,
})
await page.setContent(T.thumbnailPage(input, fonts), { waitUntil: "load" })
await page.evaluate(async () => {
  await document.fonts.ready
})
const measured = await page.evaluate(
  (sizes) => {
    const title = document.querySelector("[data-title]")
    return sizes.map((px) => {
      title.style.fontSize = `${px}px`
      return { px, width: title.scrollWidth, height: title.scrollHeight }
    })
  },
  [...T.titleSizes()]
)
const size = T.chooseTitleSize(input.title, measured)
if (!size.ok) throw new Error(`no thumbnail: ${size.problems.join("; ")}`)
await page.setContent(T.thumbnailPage(input, fonts, size.value), {
  waitUntil: "load",
})
await page.evaluate(async () => {
  await document.fonts.ready
})
writeFileSync(
  out,
  await page.screenshot({ type: "png", animations: "disabled", caret: "hide" })
)
await b.close()
process.stdout.write(`${out}\n`)
