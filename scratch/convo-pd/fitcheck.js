// The frames' own check: every text inside a .fitbox lies within its data-box. Exits 1 on any escape.
const { chromium } = require('playwright'); const fs = require('fs')
;(async () => {
  const dir = process.argv[2], step = Number(process.argv[3] || 24)
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().filter((_, i) => i % step === 0)
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  let bad = 0, boxes = 0
  for (const f of files) {
    await p.setContent(fs.readFileSync(`${dir}/${f}`, 'utf8'))
    const r = await p.evaluate(() => [...document.querySelectorAll('g.fitbox')].map((g) => {
      const [x, y, w, h] = g.getAttribute('data-box').split(' ').map(Number)
      return [...g.querySelectorAll('text')].map((t) => { const bb = t.getBBox(); return { text: t.textContent, out: bb.x < x - 0.5 || bb.x + bb.width > x + w + 0.5 || bb.y < y - 0.5 || bb.y + bb.height > y + h + 0.5 } })
    }))
    for (const box of r) { boxes++; for (const t of box) if (t.out) { bad++; console.log(`${f}: "${t.text}" escapes its box`) } }
  }
  await b.close(); console.log(`${files.length} frames, ${boxes} boxes checked, ${bad} escapes`); process.exit(bad ? 1 : 0)
})()
