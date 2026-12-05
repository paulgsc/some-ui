# CONVO-PD's session code for the IP essay ("Does the 49ers offense have an author?")

This is a reference for CONVO-LAND. It is not code to merge. Every file ran as-is in the session that made the video the owner liked, so it reads paths from that session's scratchpad (`/tmp/claude-0/.../scratchpad`). On main, each piece is a member of a family that already exists, typed at compile time, with its numbers as policy.

## 1. The record: verdict lines and disclosure

`record_script.json` is the version's script, one entry per line:

- `who`: one of `"host"` (Tin Bird moderating), `"mochi"` (one of the owner's slices) or `"verdict"` (Tin Bird calling a bet).
- `id`, the line's id.
- `text` for Tin Bird's lines. For the owner's slices it comes from `record_owner_turns.json` instead, which also gives the take, `from`/`to` in seconds and the corrected text.
- `mark` on a verdict line: `"right"`, `"wrong"` or `"split"`. The two summary verdicts (t9, t10) carry no `mark`.

Disclosure was not a field. The renderer picked the owner's two disclosure slices by id (`dmid`, `dend` in `disclosure()`, `landscape_render.ts`). On main it should be a field on the turn, such as `disclosure: true`, or a role.

## 2. The timeline builder: `timeline_build.py`

- **Audio layout.** Lines are laid out with these gaps:
  - 0.35 s between two of the owner's slices in a row;
  - 0.5 s by default;
  - 0.9 s before a verdict, and after dmid and t9;
  - 1.1 s after a marked verdict.

  The gap rules live in the podcast assembly, which is the same loop as in my earlier messages. This file takes that podcast (`podcast-v3.json` plus its wav) as input.
- **Video layout.** It splices a 3.0 s title in front, then a 3.2 s moment of silence 0.3 s after each marked verdict ends, then an 8 s end card.
- **Scenes.** It writes `title / talk / verdict / moment / review / final / endcard`. Talk scenes fill the gaps between the others.
- **Each line** gets its section (THE INTUITION, BET n OF 6, UPON FURTHER REVIEW, FINAL), its score before and after, and its words on the video clock, through `timed()` (item 6).
- **Moment rotation.** `MOMENT = {v1: td-run, v2: backflip, v3: fumble, v4: laptop, v5: goalpost, v6: offset}`. The owner's rule: right calls take td-run, then backflip, then goalpost; wrong calls take fumble, then laptop, then flag-stomp; a split takes offset.

## 3. The moments: `moments.ts`

Each moment is a pure function of (moment, t) over main's `hostAt`, drawn at 540×960 and 3 s long. The landscape video embeds one as a 9:16 panel, with `<svg x=328 y=43 width=304 height=497 viewBox="0 0 540 883" preserveAspectRatio="xMidYMid slice">`. `offset` is new: two flags thrown from opposite sidelines, Tin Bird as the official, and Mochi perplexed and shrugging. The others are the six the owner approved for the pick-em.

## 4. The cards: `cards_analysis.py` writes `cards_analysis.json`; `landscape_render.ts` draws them

- **Kinds:** `bars()` (ranked bars, a highlighted row, value labels), the stat pair inside `cardBody("v6")` (two big numbers), and `scatter()` (28 QBs, labelled highlights). Plus the `stamp()` and `panel()` chrome.
- **Definitions** are in the analysis file's comments. They are the ones the narration's numbers came from:
  - "tail": a scramble or scramble drill, per QB dropback;
  - "structure": a pass attempt, not a sack and not a tail;
  - touchdowns from broken plays: a scramble, a scramble drill, or an off-script throw outside the pocket (out of the pocket and not play-action);
  - 100-yard games: targets plus rushes count as touches.

## 5. Number agreement

This was not code. After a first recompute disagreed on three cards (v1's rank, v3's rate, v6's touches), I compared each number in each verdict line by hand against `cards_analysis.json`, then found the definitions the narration was written from and recomputed. On main it should be a check: each number a verdict line says, spoken or written, must appear in its card's data within rounding. That needs the spelled numbers parsed ("one in forty", "seventeenth of twenty-eight", "three plays in four").

## 6. Alignment and the short-line guard: `align.py`

- whisper word times, mapped onto the script's tokens by character position (`timed`).
- The guard: transcribe the line back and compare. As run, I checked by eye and re-worded "Bet one" to "Here's bet one" and "Bet five" to "On to bet five". The exact-match function flags whisper's digits, so normalise numbers first.
- faster-whisper is fed decoded arrays because of a PyAV version skew here.

## 7. The landscape renderer: `landscape_render.ts`

It draws:

- the sideline stage (stands, lights, turf);
- Mochi behind the tackling dummy, the B v2 hide loop the owner approved;
- Tin Bird on the right: the presenter role for moderator lines, the analyst role for calls;
- `chrome()`: the title bar, the section and the TD / FLAG / OFFSET score chips;
- `captions()`: a speaker chip, words lit as spoken, and the owner's words tinted by their emotion notes (`NOTE` and `TINT`, the agent's proposals);
- `disclosure()`: the lower-third;
- the end card, built from provenance lines;
- crossfades of 0.3 s between scenes.

`poses.py` is the hide/peek pose machine over the whole episode. `palette_patch.py` holds the session's Mochi palette. The anxious tint toward `#fff1a0` at 0.6 is applied in `run.sh`.

The stadium board is in the renderer behind `BOARD=A|B`: a jumbotron, or a ribbon board along the stands. The owner hasn't picked one yet; I'll send the pick.

The frame race: I saw it only in my own shooter (`shoot.js`, `setContent` with base64 `<image>`s), never in main's recorder. Your reading is right. The fix is already in `shoot.js`.

## Sound: `sound_mix.py`

This is the A/B the owner is choosing from now. It mixes main's own `music-bed.ts` and `cues.ts`. C is my pick:

- the bed at −20 dB;
- 10 dB lower under any voice, ramping in over 0.25 s and back out over 0.6 s;
- 5 dB higher in the moments;
- one cue per call at the moment's payoff: a ding for right, a thud for wrong, a pop for split. Each is at −17 dB with a 15 ms fade-in, and there are none on scene changes.

## The edge-fragment scan: `edge_scan.py`

This belongs to #3660, and HOST-COVER has its numbers.
