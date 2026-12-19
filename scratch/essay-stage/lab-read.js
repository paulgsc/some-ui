// Usage: node lab-read.js <lab dir> <in.f32> <out.json>  — analyseVoice summary on 48 kHz mono f32
const fs = require("fs")
const path = require("path")
const [lab, inp, out] = process.argv.slice(2)
const { analyseVoice } = require(path.resolve(lab, "voice.js"))
const b = fs.readFileSync(inp)
const R = analyseVoice(
  new Float32Array(b.buffer, b.byteOffset, b.length / 4),
  48000
)
const share = {}
for (const t of R.ticks) share[t.c] = (share[t.c] || 0) + 1
const voiced =
  R.ticks.filter((t) => t.c !== "silent" && !t.pause).length * R.tick
const kinds = {}
for (const e of R.events) kinds[e.kind] = (kinds[e.kind] || 0) + 1
const summary = {
  dur: R.dur,
  ref: R.ref,
  floor: R.floor,
  medRate: R.medRate,
  share: Object.fromEntries(
    Object.entries(share).map(([k, v]) => [
      k,
      Number((v / R.ticks.length).toFixed(3)),
    ])
  ),
  syl: R.syl.length,
  voicedS: Number(voiced.toFixed(1)),
  sylPerVoicedS: Number((R.syl.length / voiced).toFixed(2)),
  kinds,
}
process.stdout.write(`${JSON.stringify(summary)}\n`)
fs.writeFileSync(out, JSON.stringify(R))
