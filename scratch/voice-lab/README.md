# Voice lab: the "Keep it alive" prototype

A scratch branch for the life-engine essay's render, not a workspace: nothing here is wired into
the build, and no take, transcript or number from one is kept here. It is the source of the
"Keep it alive" page (an owner-only artifact), whose Ember creature acts out how a voice gives out.

## The pure parts (no DOM; Node or a browser)

All are CommonJS (`lab/package.json`), so `require("./lab/voice.js")` works from Node.

- `lab/voice.js` — `analyseVoice(samples, sampleRate, progress?)`.
  `samples` is a mono `Float32Array` at any rate. Decode at a fixed 48 kHz (the page uses
  `new OfflineAudioContext(1, 1, 48000).decodeAudioData`; from Node,
  `ffmpeg -i take.m4a -ac 1 -ar 48000 -f f32le take.f32`) so the same file reads the same
  everywhere: it is resampled to 16 kHz inside, deterministically. About 8 s for a 26-minute take.
  Returns `{tick: 0.02, dur, ref, floor, med, medRate, ticks, events, syl}`:
  - `ticks[i]` per 20 ms: `{lv: 0..1 level, f0: semitones from the take's median or null, c, pause}`,
    `c` one of `strong | clear | quiet | murmur | whisper | silent`;
  - `events`: `{kind, t0, t1, conf 0..1, …detail}`, `kind` one of the 18 in `KINDS`
    (`trailOff murmur whisper surge crack creak breathy breath hesitate dryOut rush drag stretch
    mash filler restart monotone sink`), each with its family and plain name;
  - `syl`: `[seconds, prominence dB]` per syllable nucleus, which drive Mochi's mouth.
- `lab/misheard.js` — for a take's words file, schema `voice-words/1`:
  `{schema, take: {file, seconds}, heard_by, corrected_by, words: [[word, start, end, p]…], fixes: [{at: [i, j], said, sure}]}`
  (`fixes` replace heard words `[i, j)` with what was said).
  `readWordsDoc(json)` checks it and throws a plain reason; `correctedWords(doc)`;
  `misheardMoments(doc, events)` gives `{kind: "misheard", t0, t1, conf, heard, said, fixed, masked, cause}`,
  from every fix and every run of words with `p < 0.25`, `cause` an overlapping voice moment.
  Heard text passes through `redact(text) → {text, masked}`, a fixed word list, first letter and asterisks.
  A mishear is the transcriber's, so it costs no life and, by default, no listeners.
- `lab/retention.js` — `retention(events, ticks, tick, pops, RETENTION_WEIGHTS)` gives
  `{curve: Float32Array per second (1 = everyone), end, top: [{kind, lost}], worst: {at, lost}, best: {at, len}}`.
  A model, not a measurement: every size is a guess, and each weight says what it rests on.
- `lab/game.js` — `game({...R, events}, agentSpans)` gives the page's life, score, comebacks and
  outs per tick, and `pops` (`[t, "Out" | "Relit" | "Comeback +100"]`), which `retention` reads.
  Generated from `page.html` by `build.py`.

```js
const { analyseVoice } = require("./lab/voice.js")
const { readWordsDoc, misheardMoments } = require("./lab/misheard.js")
const { retention, RETENTION_WEIGHTS } = require("./lab/retention.js")
const { game } = require("./lab/game.js")
const R = analyseVoice(samples48k, 48000)
const evs = R.events
  .concat(words ? misheardMoments(readWordsDoc(words), R.events) : [])
  .sort((a, b) => a.t0 - b.t0 || a.kind.localeCompare(b.kind))
const T = game({ ...R, events: evs }, []) // agent spans: [[t0, t1]…]
const V = retention(T.evs, R.ticks, R.tick, T.pops, RETENTION_WEIGHTS)
```

## The page

`python3 lab/build.py lab` writes `lab/out/index.html` (and `lab/game.js`) from `page.html` and
the scripts above. Mochi and Tin Bird are `characterSvg`'s own drawings (`node lab/cast.mjs lab`
regenerates the two `.svg` files), and Mochi's speech and idle life are host-live's `livenessAt`
and host's `idleAt` as they are, bundled into `hostlive.js` from `live-entry.ts` with esbuild:
`node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild lab/live-entry.ts --bundle --format=iife --global-name=HostLive --minify-syntax --target=es2022 --outfile=lab/hostlive.js`
(run from `packages/some-styles`, adjusting the paths).

## Checks

- `node lab/check.js`: on the synthetic sample, every kind shows, the same samples give the same
  moments, the redaction list holds, and the retention model runs.
- `node lab/samp.js`: the sample's moments against the script that made them.
- `node lab/run.js take.f32 48000 out.json`: a take's reading, for tuning. Keep the take and the
  output out of git.

The sample (`lab/sample.js`) is a synthesized voice with a scripted words file, made to show every
kind of moment. It is not a person, and its words are made up.
