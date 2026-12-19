# Essay stage: a recorded conversation, cut, sped up and staged by the fire

A scratch pipeline, not a workspace: nothing here is wired into the build. It turned one OBS take of
the owner talking with an interviewer into the life-engine essay. The kickers essay will reuse it. The
code holds no take, no transcript, no times from a take and none of the owner's words. All of that
lives in the essay's own folder, in `essay.json` and the files it names. That folder is never put in
git.

What the viewer sees:

- **The stage:** VOICE-LAB's "Keep it alive" page drawn frame by frame. Ember is driven by the owner's
  raw voice. Mochi stands left of the fire and speaks the owner's syllables. Tin Bird stands right of
  it and speaks two kinds of line: each agent's syllables, in the presenter's costume (bow tie and
  microphone), and its own synthetic asides and demo narration, bare.
- **Overlays:** captions (corrected, redacted), cutaways in a framed window, and a speed tag on a
  sped-up demo.
- **A demo day:** a promo recording that the narrator walks through, chapter by chapter.

## What one essay needs (its folder)

| File                                           | Made by                                                                                                      | What it is                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `raw48.wav`, `mono16.wav`                      | ffmpeg from the take                                                                                         | the take's mixed audio, at 48 kHz stereo and 16 kHz mono                                       |
| `heard/mono16.json`                            | `whisper-ctranslate2 --model small.en --word_timestamps True`                                                | what was said, word by word                                                                    |
| `words.json`                                   | `diarize.py mono16.wav heard/mono16.json words.json [speakers]`                                              | each word labelled with its speaker cluster; check it against the transcript                   |
| `spans.json`                                   | `spans.py words.json spans.json`                                                                             | each speaker's runs of speech                                                                  |
| `R_<voice>.json`, `<voice>.map.json`           | `readings.py raw48.wav spans.json <label> <voice>`, then `node lab-read.js <lab> <voice>.f32 R_<voice>.json` | each voice's raw reading. No gain: VOICE-LAB's thresholds are relative to the take's own level |
| phone clips                                    | ffmpeg to 48 kHz mono, whisper, `lab-read.js`                                                                | an opener or bridge the owner recorded on the phone, each read on its own                      |
| `<asides>/turns.py`, `<asides>/lines/t00N.wav` | `voice.py <dir>` (Chatterbox-Turbo, pinned, seed 0)                                                          | Tin Bird's lines. Hear each back with whisper: Chatterbox drops opening words                  |
| `<asides>/R/t00N.json`                         | ffmpeg to f32, then `lab-read.js`                                                                            | each line's syllables, for Tin Bird's beak                                                     |
| `cast/tin-{bare,presenter}-{0..3}.svg`         | `node cast.mjs <repo> cast`                                                                                  | Tin Bird at four beak openings, bare and in costume                                            |
| `stills/*.png`                                 | a stills script like `stills.life-engine.mjs` (1260×760 at 2x)                                               | cutaway pictures, each badged SAMPLE DATA or IMAGINED                                          |
| `essay.json`                                   | by hand                                                                                                      | everything below                                                                               |

### `essay.json`

```jsonc
{
  "take": { "raw": "raw48.wav", "words": "words.json",
            "owner": { "reading": "R_owner.json", "map": "owner.map.json" },
            "agents": { "iv": { "reading": "R_iv.json", "map": "iv.map.json" } } },
  "speed": { "ow": 1.2, "rates": { "ow": <syl/s>, "iv": <syl/s> } },   // the owner's factor; each voice's measured syllables per second of voiced speech
  "phone": { "<name>": { "audio": "…48k.wav", "words": "…whisper.json", "reading": "R_….json",
                         "keepWords": <n> /* or */, "endAfterWord": "<word>" } },
  "opener": "<phone name>",                       // heard first, before the title beat
  "segments": [["phone", "<name>"], ["demo"], ["iv", <first word>, <last word>], ["ow", …], …],  // word indices into words.json
  "edges": [[<first>, <last>, <from s or null>, <to s or null>]],             // a turn's edge moved into a silence, in take seconds
  "panelCuts": ["exact sentence as heard", …],    // dropped word by word; each must match once
  "asides": { "dir": "tin", "after": { "15": "t002" } },     // aside line after segment n
  "demo": { "promo": "…mp4", "lines": "<dir>/lines", "linesText": "<dir>/turns.py", "maxSpeed": 2.0,
            "chapters": [["Waking up", 3, 15, [1, 2]], …],   // name, promo from/to seconds, narration lines
            "trimToNarration": ["Back to work"], "window": [700, 130, 520, 750], "tag": "Sample day · up to 2×",
            "clip": "cast/demo.mp4", "plan": "build/demo.json" },
  "fixes": [["heard", "said", true], ["heard", "said", true, "enunciation"]],  // the owner's heard words; a 4th "enunciation" makes it the speaker's
  "interviewerFixes": [["heard", "said"]],
  "cutaways": [["phrase it starts on", "still", "pockets", 10], ["…", "clip", "gap-sheet", 14.5]],
  "media": { "stills": "stills", "extraStills": { "engine": "…" }, "clips": "…" },
  "cards": { "voiceLabel": "…", "title": { "kicker": "…", "title": "…", "sub": "…" }, "credits": [["who", "what"], …] },
  "panel": { "shows": { "<cutaway name>": "what it shows, in words a reviewer can follow" } }
}
```

## Running it

```sh
# VOICE-LAB's lab, at claude/voice-lab 6a9a2bc or later (the enunciation cause): python3 lab/build.py lab
LAB=…/scratch/voice-lab/lab RNNOISE=…/packages/video-render/src/rnnoise/sh.rnnn sh run.sh <essay folder>
# STOP_BEFORE_RENDER=1 stops after the stage page; OUT=<name> names final/<name>.mp4
```

`run.sh` runs these steps:

1. `demo.py` builds the demo clip and its plan.
2. `cut.py` writes the cut list.
3. `audio.py` writes one track per voice. The owner's take and phone clips go through RNNoise, then a
   rubberband stretch with pitch and formants kept.
4. `level.sh` brings each track to −16 LUFS, and the tracks are mixed under a limiter.
5. `stagedata.js` remaps the readings onto the essay's time, then runs VOICE-LAB's game, mishears and
   retention.
6. `cuts.py` places the cutaways.
7. `mkstage.py` writes the stage page.
8. `render.mjs` renders it in three parallel chunks, at 25 fps through Playwright.
9. `compose.py` lays in the cutaways, tags and mix.

`frames.mjs` draws single frames to check by eye before the render, which takes about 15 minutes for
12 minutes of video.

## The review panel (before the final render)

1. `panel.py` writes the edit as a timed transcript, with what is on screen for each turn.
2. `frames.mjs` draws a frame every 10 s, and `contact.py` lays them out as sheets.
3. Give both to about four fresh-context reviewers, each with a persona: a stranger, a builder, a
   skimmer and an editor. Ask each for cuts of what is redundant or predictable, with seconds saved.
4. One more agent reconciles their lists under the owner's rules:
   - a cut stands when two or more reviewers flag it;
   - never cut a point the owner makes only once;
   - the owner's words are cut only at sentence or clause edges;
   - the interviewer can be cut to the bone.
5. The agreed cuts go into `panelCuts`.

## Policy, in the code and moved in the open

- **Speeds:** the owner's factor is set in `essay.json`. Each agent's factor is computed so it lands
  at the owner's measured pace.
- **Pauses:** inside a turn, a pause over 0.8 s keeps 0.3 s.
- **Turns:** 0.3 s between turns.
- **End card:** 6 s.
- **Demo:** each chapter plays at no more than `maxSpeed`, never under 1×, and its last frame holds
  while narration needs the room.

## For the kickers essay

The kickers essay uses the same stage and two agents: the voice-prompt interviewer and a data analyst.

- **Diarize with three speakers:** `diarize.py … 3`.
- **Add the second agent under `take.agents`:** for example, `"an": {…}`. Its speed and its syllables
  follow on their own.
- **Give the analyst its own look:** today both agents are drawn by Tin Bird in the presenter costume
  (`mkstage.py`, `tinAt`). Either give the analyst the cast's "analyst" role (tie, clipboard; `cast.mjs`
  makes the frames), or draw a second figure. That choice belongs in `essay.json`, not in the code.
- **Mochi holding a football:** a prop in `host-role.ts`'s family (`PROPS` today: clipboard,
  microphone, pennant). Add it there as a new member, then draw Mochi's frames the way `cast.mjs`
  draws Tin Bird's.
- **Football backdrops:** the night sky is VOICE-LAB's `sky()`. A backdrop is a new case of it, not a
  second stage.
