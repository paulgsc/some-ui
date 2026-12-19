const { synthSample } = require("./sample.js")
const { analyseVoice, KINDS } = require("./voice.js")
const s = synthSample()
const R = analyseVoice(s.data, s.sr)
console.log(
  "dur",
  R.dur.toFixed(1),
  "ref",
  R.ref.toFixed(1),
  "floor",
  R.floor.toFixed(1),
  "med",
  R.med.toFixed(0),
  "rate",
  R.medRate.toFixed(2),
  "peak",
  s.data.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(2)
)
const mk = (t) => {
  let w = ""
  for (const [a, k] of s.marks) if (a <= t) w = k
  return w
}
for (const e of R.events)
  console.log(
    e.t0.toFixed(2).padStart(6),
    (e.t1 - e.t0).toFixed(1),
    e.kind.padEnd(9),
    e.conf,
    "in:" + mk(e.t0 + 0.05),
    JSON.stringify(
      Object.fromEntries(
        Object.entries(e).filter(
          ([k]) => !["kind", "t0", "t1", "conf"].includes(k)
        )
      )
    )
  )
const found = new Set(R.events.map((e) => e.kind))
console.log(
  "MISSING",
  Object.keys(KINDS)
    .filter((k) => !found.has(k))
    .join(" ")
)
const cc = {}
for (const k of R.ticks) cc[k.c] = (cc[k.c] || 0) + 1
console.log(cc)
