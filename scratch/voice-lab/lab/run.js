const fs = require("fs")
const { analyseVoice, KINDS } = require("./voice.js")
const buf = fs.readFileSync(process.argv[2])
const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
const t = Date.now()
const R = analyseVoice(x, +process.argv[3] || 48000)
console.error(
  "ms",
  Date.now() - t,
  "ref",
  R.ref.toFixed(1),
  "floor",
  R.floor.toFixed(1),
  "med",
  R.med.toFixed(0),
  "medRate",
  R.medRate.toFixed(2),
  "syl",
  R.syl.length
)
const c = {}
for (const e of R.events) c[e.kind] = (c[e.kind] || 0) + 1
console.error(c)
const cc = {}
for (const k of R.ticks) cc[k.c] = (cc[k.c] || 0) + 1
console.error(cc)
fs.writeFileSync(process.argv[4], JSON.stringify(R))
