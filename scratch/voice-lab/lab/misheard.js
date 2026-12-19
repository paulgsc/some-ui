// Misheard words: where what the transcriber heard differs from what was meant.
// Pure: a words file (schema voice-words/1) and the voice moments in, misheard moments out.
"use strict"
const MISHEARD_KIND = {
  misheard: { say: "Misheard by the transcriber", fam: "transcriber" },
}
// Who a mishear is on (its cause's kind), beyond the voice moments below: a word the speaker said so it
// was heard as another (enunciation) is the speaker's, not the transcriber's. A fix in the words file
// says so with cause: "enunciation"; every other mishear is the transcriber's, caused by an overlapping
// voice moment of the kinds below, or by nothing found.
const SPEAKER_CAUSES = { enunciation: { say: "how it was said" } }
// What can garble a word, nearest cause first: an overlapping moment of these kinds is the cause.
const MISHEAR_CAUSES = [
  "mash",
  "murmur",
  "whisper",
  "trailOff",
  "rush",
  "creak",
  "breathy",
  "crack",
]
const LOW_P = 0.25
// Words that don't go on screen as heard: whole words, and the stems that take endings (shitty, fucking).
const MASK_WORDS = [
  "ass",
  "asshole",
  "bastard",
  "bitch",
  "cock",
  "crap",
  "cunt",
  "damn",
  "dick",
  "piss",
  "prick",
  "slut",
  "twat",
  "whore",
]
const MASK_STEMS = ["fuck", "shit", "motherfuck", "bullshit"]
/** The heard text with each masked word cut to its first letter and asterisks, and whether any was. */
function redact(text) {
  let masked = false
  const out = text.replace(/[A-Za-z']+/g, (w) => {
    const n = w.toLowerCase().replace(/'/g, "")
    if (MASK_WORDS.includes(n) || MASK_STEMS.some((st) => n.startsWith(st))) {
      masked = true
      return w[0] + "*".repeat(w.length - 1)
    }
    return w
  })
  return { text: out, masked }
}

/** Checks a words file and returns it, or throws a plain-words reason. */
function readWordsDoc(doc) {
  if (!doc || doc.schema !== "voice-words/1")
    throw new Error("This isn't a words file this page knows (voice-words/1).")
  if (!Array.isArray(doc.words) || !Array.isArray(doc.fixes))
    throw new Error("This words file has no words or fixes.")
  for (const w of doc.words)
    if (
      !Array.isArray(w) ||
      w.length < 4 ||
      typeof w[0] !== "string" ||
      !(w[1] <= w[2])
    )
      throw new Error("A word in this file has no time.")
  for (const f of doc.fixes)
    if (
      !Array.isArray(f.at) ||
      !(f.at[0] < f.at[1]) ||
      f.at[1] > doc.words.length ||
      typeof f.said !== "string"
    )
      throw new Error("A correction in this file points at no words.")
  for (const f of doc.fixes)
    if (f.cause !== undefined && !Object.hasOwn(SPEAKER_CAUSES, f.cause))
      throw new Error(
        "A correction in this file names a cause this page doesn't know."
      )
  return doc
}

/** The corrected words: the heard words with each fix's span replaced by what was said. */
function correctedWords(doc) {
  const out = []
  const fixes = doc.fixes.slice().sort((a, b) => a.at[0] - b.at[0])
  let k = 0
  for (let i = 0; i < doc.words.length;) {
    const f = fixes[k]
    if (f && f.at[0] === i) {
      const [a, b] = f.at
      out.push({
        w: f.said,
        s: doc.words[a][1],
        e: doc.words[b - 1][2],
        fixed: true,
      })
      i = b
      k++
    } else {
      const [w, s, e] = doc.words[i]
      out.push({ w, s, e, fixed: false })
      i++
    }
  }
  return out
}

/** Misheard moments: each fix, and each run of words the transcriber was least sure of. */
function misheardMoments(doc, events) {
  const W = doc.words,
    out = [],
    inFix = new Uint8Array(W.length)
  const cause = (t0, t1) => {
    let best = null
    for (const e of events)
      if (
        e.t0 < t1 + 0.3 &&
        e.t1 > t0 - 0.3 &&
        MISHEAR_CAUSES.includes(e.kind)
      ) {
        const r = MISHEAR_CAUSES.indexOf(e.kind)
        if (!best || r < best.r) best = { r, kind: e.kind, t0: e.t0 }
      }
    return best ? { kind: best.kind, t0: best.t0 } : null
  }
  for (const f of doc.fixes) {
    const [a, b] = f.at
    for (let i = a; i < b; i++) inFix[i] = 1
    const t0 = W[a][1],
      t1 = W[b - 1][2]
    const h = redact(
      W.slice(a, b)
        .map((w) => w[0])
        .join(" ")
    )
    out.push({
      kind: "misheard",
      t0,
      t1,
      conf: +(f.sure ?? 0.8).toFixed(2),
      heard: h.text,
      masked: h.masked,
      said: f.said,
      fixed: true,
      cause: f.cause !== undefined ? { kind: f.cause, t0 } : cause(t0, t1),
    })
  }
  for (let i = 0; i < W.length;) {
    if (inFix[i] || W[i][3] >= LOW_P) {
      i++
      continue
    }
    let j = i
    while (j < W.length && !inFix[j] && W[j][3] < LOW_P) j++
    const ps = W.slice(i, j).map((w) => w[3]),
      mp = ps.reduce((s, p) => s + p, 0) / ps.length
    const t0 = W[i][1],
      t1 = W[j - 1][2],
      h = redact(
        W.slice(i, j)
          .map((w) => w[0])
          .join(" ")
      )
    out.push({
      kind: "misheard",
      t0,
      t1,
      conf: +(0.35 + (0.4 * (LOW_P - mp)) / LOW_P).toFixed(2),
      heard: h.text,
      masked: h.masked,
      said: h.text,
      fixed: false,
      cause: cause(t0, t1),
    })
    i = j
  }
  return out.sort((p, q) => p.t0 - q.t0)
}
if (typeof module !== "undefined")
  module.exports = {
    MISHEARD_KIND,
    SPEAKER_CAUSES,
    redact,
    readWordsDoc,
    correctedWords,
    misheardMoments,
  }
