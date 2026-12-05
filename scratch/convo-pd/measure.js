// Measure each board item's text in the browser, with the font the frames use, at each allowed size.
const { chromium } = require('playwright'); const fs = require('fs')
;(async () => {
  const [items, out] = [JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), process.argv[3]]
  const b = await chromium.launch(); const p = await b.newPage()
  await p.setContent('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="200"><text id="t" x="0" y="100" font-family="Outfit, Inter, sans-serif" font-weight="800"></text></svg>')
  const res = {}
  for (const s of items) { res[s] = {}
    for (const size of [20, 18, 16, 15, 14, 13, 12]) res[s][size] = await p.evaluate(([s, size]) => { const t = document.getElementById('t'); t.setAttribute('font-size', size); t.textContent = s; return t.getComputedTextLength() }, [s, size]) }
  fs.writeFileSync(out, JSON.stringify(res, null, 1)); await b.close()
})()
