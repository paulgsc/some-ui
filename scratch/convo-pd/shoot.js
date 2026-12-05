const { chromium } = require('playwright'); const fs = require('fs')
;(async () => {
  const [dir, from, to, scale] = [process.argv[2], Number(process.argv[3] || 0), Number(process.argv[4] || 1e9), Number(process.argv[5] || 2)]
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: scale })
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().filter((f) => { const k = Number(f.slice(1, 6)); return k >= from && k < to && !fs.existsSync(`${dir}/${f.replace('.svg', '.png')}`) })
  for (const f of files) { await p.setContent(`<html><body style="margin:0;background:#000">${fs.readFileSync(`${dir}/${f}`, 'utf8')}</body></html>`, { waitUntil: 'load' }); await p.evaluate(async () => { const imgs = [...document.querySelectorAll('image')]; await Promise.all(imgs.map((im) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = im.getAttribute('href') }))); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) }); await p.screenshot({ path: `${dir}/${f.replace('.svg', '.png')}` }) }
  await b.close(); console.log(files.length)
})()
