# The clock draft: a fantasy draft of game-clock seconds (CONVO-PD)

Session code and data for the essay "A fantasy draft of game-clock seconds". Not code to merge. Scripts read paths from the session's scratchpad (`S=/tmp/claude-0/.../scratchpad`); set `S` to wherever you put the inputs.

## Where it stands (2026-12-23)

- The draft is done and scored. The God round-robin is done. The script is written.
- **Waiting on the owner:** six recorded sections (the idea, how I drafted, three answers to God, the note). The recording page and script: https://claude.ai/artifact/SovyAsFq3UzWgvNNC8SbbE . The earlier page with bets (8hqDQJ1cf5CSS1YhSXXKzn) is superseded: the owner dropped the "I bet" format for this essay.
- Results page: https://claude.ai/artifact/2CdreQgPt75vcs5HCVbtBF (source in `pages/results.html`).

## The data, and how to rebuild it

| File | What it is | Rebuilt by |
|---|---|---|
| `board2026.json` | The ranking all three managers drafted from: per second, projected points weeks 1-12, band, p, mu, sigma | `model.py`'s `fit(range(2019, 2026))`, run by `clock_scratch.py` |
| `draft2026.json` | Coin-flip seed, order, the :00 rotation, all 59 picks with each manager's reason (one corrected claim marked) | The live draft; not rebuildable |
| `result2026.json` | 2026 weeks 1-12 scored: weekly points per team, totals, weeks won, :00 by week, points per second | `model.py`'s `events(2026, 12)` + the block in this session |
| `roundrobin.json` | God's round-robin, 37 lines, verbatim as it happened (God and both agents were subagents; Mochi's lines are the owner's typed answers) | The live conversation; not rebuildable |
| `script.json` | The full five-voice script: `who` (Tin Bird, Mochi, God, Agent A, Agent B, or `part`), `text`, `rec` (the owner's recording section, 1-6) | Built from `roundrobin.json` plus the Tin Bird lines |
| `board_brief.txt` | The ranking as the agents saw it | `board2026.json` |

Inputs: nflverse play-by-play CSVs, `pbp_2019..2025.csv.gz` and `pbp2026.csv.gz` (weeks 1-12), from nflverse's GitHub releases. Not committed.

The measure: a score lands on the second shown when it happened (the scoring summary's time, the end of the scoring play: the next snap's clock in that quarter, or 0:00); a try lands on its own snap, the touchdown's second. All 8,272 points of 2026 weeks 1-12 reconcile with the final scores.

`optimal.py` is the analysis behind God: greedy vs actual, win chances under the model (A 45%, Mochi 37%, B 18%; Mochi all-greedy about 40%), team spread range 121-135, a random drafter in Mochi's seat winning 19% of 2,000 drafts on real 2026 scoring, the hindsight ceiling.

## Finishing it, once the owner's take arrives

1. **The take** arrives in the owner's Drive, podcast folder (ask the owner which subfolder). Download it, transcribe with faster-whisper (word timestamps; feed decoded arrays), and slice the six sections by their spoken callouts ("Section one" ...). Cut every callout: check each slice's first phrase on its own, since whisper skips a short head phrase (the forcing-moments essay shipped one "Section 1" that way).
2. **Condition** each slice with main's `conditionTake` (C2 hiss chain, 1.2x, gap capping), as in `../forcing-moments/edit/`.
3. **Voices:** Tin Bird on Chatterbox-Turbo as before (seed 0, levelled to -15 LUFS). God, Agent A and Agent B need three new, distinct voices; propose them to the owner as an A/B first. Run the short-line guard: transcribe each rendered line back and compare with the script.
4. **Sanity pass (#3729):** every number spoken or shown must match `result2026.json` / `board2026.json`; transcribe the final mix and match each number.
5. **Cuts:** the full script runs about ten minutes. Make A/B/C cuts for the owner (trim God's rulings and the agents' longer answers first), as tabs on one page.
6. **Video:** reuse the landscape sideline template, hide-and-peek, jumbotron and score from `../forcing-moments/render/` and the IP essay's code in this folder; new scenes are a draft board and a weekly standings card. Deliver video, thumbnail (the deterministic template), description with provenance and chapters, and titles to Drive.
