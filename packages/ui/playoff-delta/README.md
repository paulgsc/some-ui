# @some-ui/playoff-delta

Playoff Delta's season as paulgsc/server's engine computes it
(`crates/playoff_delta`, whose README defines every field), for the
conversation essays Playoff Delta is made of (PDGAME, #3598).

- `src/lib/story.ts`: the contract (version 6), one regular-season week from
  one team's point of view. `StorySeasonSchema` is the one door data comes in
  through, so a malformed feed fails there.
- `src/lib/clinch.ts`: where a week leaves the team, read off the engine's
  poles: each objective's standing (clinched, in our hands, needs help, out)
  and how far it is from changing, and the best and worst playoff rung still
  open.
- `src/lib/cards.ts`: where a week left the team, as the burn-in cards an
  episode shows (PDG2, #3599): a group's poles as bars, an objective's
  countdown and the playoff ladder as stat pairs, drawn in burn-ins' cards
  layout (its `season-cards` test prepares each one). Every number is the
  engine's or one comparison over it, and every word is in
  `src/lib/card-words.ts`.
- `src/fixtures/season-2025.json`: the 2025 season as the engine evaluates it.

The engine runs in `paulgsc/testing`'s weekly workflow, which commits each
season as `playoff-delta/<season>/<team>.json`. This package computes
nothing the engine doesn't: it reads and names its numbers.

The legacy 9:16 story stage, its narration and its render templates were
retired on 2026-12-05 (#3598); git history keeps them.
