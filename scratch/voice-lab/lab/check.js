// A self-check of the pure parts on the synthetic sample: node check.js (after python3 build.py .)
"use strict"
const assert = require("assert")
const { analyseVoice, KINDS } = require("./voice.js")
const { synthSample, sampleWords } = require("./sample.js")
const {
  readWordsDoc,
  misheardMoments,
  correctedWords,
  redact,
  MISHEARD_KIND,
} = require("./misheard.js")
const { retention, RETENTION_WEIGHTS } = require("./retention.js")
const { game } = require("./game.js")

// redaction
for (const [a, b] of [
  ["there was a shit called", "there was a s*** called"],
  ["Fucking hell", "F****** hell"],
  ["assume the class", "assume the class"],
  ["a shitty bit", "a s***** bit"],
  ["what an ass.", "what an a**."],
])
  assert.strictEqual(redact(a).text, b)

// the sample shows every kind, and reads the same twice
const s = synthSample()
const R = analyseVoice(s.data, s.sr),
  R2 = analyseVoice(s.data, s.sr)
assert.deepStrictEqual(R.events, R2.events, "same samples, same moments")
const words = readWordsDoc(sampleWords(s.marks))
const mis = misheardMoments(words, R.events)
const evs = R.events
  .concat(mis)
  .sort((a, b) => a.t0 - b.t0 || a.kind.localeCompare(b.kind))
const kinds = new Set(evs.map((e) => e.kind)),
  all = Object.keys({ ...KINDS, ...MISHEARD_KIND })
assert.deepStrictEqual(
  all.filter((k) => !kinds.has(k)),
  [],
  "every kind shows in the sample"
)
const T = game({ ...R, events: evs }, s.agent)
const V = retention(T.evs, R.ticks, R.tick, T.pops, RETENTION_WEIGHTS)
console.log(
  `ok: ${evs.length} moments, ${kinds.size} kinds, ${correctedWords(words).length} corrected words, still listening ${Math.round(V.end * 100)}% at ${R.dur.toFixed(1)} s`
)
