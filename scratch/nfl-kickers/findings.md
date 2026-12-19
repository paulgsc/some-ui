# NFL kickers: the data analyst's findings

The video essay on NFL kickers rests on a voice conversation. A voice prompt cannot crawl or
crunch data, so its numbers came from search snippets. This document does that crunching on real
play-by-play data, fact-checks the call's numbers and gives a refined verdict. Charts 01–10 sit beside
it, and each analyst line below goes with one chart.

**Data.** nflverse-data release files: nflfastR play-by-play, regular seasons 1999–2026, with 2026
through week 14 (the last complete week on 2026-12-19); weekly rosters; the players table, for
birth dates; schedules. `fetch.py` downloads them into a cache outside the repo, `analyze.py`
writes `findings.json` and `charts.py` draws the stills. The same inputs give the same bytes.
Anything before 1999 comes from a published source, and is labelled as such.

**Conventions.** A miss is a FG that was missed or blocked, or an XP that failed or was blocked.
"2023–25" means the mean of those three full seasons. 2026 is partial unless stated.

---

## Verdict

### Holds

1. **Kickers got far more reliable.** League FG% went from 77.8% (1999) and 76.3% (2001) to
   85.6% (2025); 2026 so far is 84.9%. Kicks also got longer, from an average of 36.2 to 40.8
   yards, so the raw figure undersells the gain. On one fixed mix of distances, the miss rate
   halved: 24.4% in 2001–03, 12.3% in 2023–25.
2. **The gain is in the long kicks.** Under 30 yards was already about 95% and is now 98%.
   40–49 yards went from about 65% to 80%, and 50+ from about 50% to 69%. Tries from 50+ went
   from 2.4 per team (2001) to 8.7 (2024) and 8.3 (2025).
3. **Kicking isn't lagging in rate of improvement.** Among 13 routine measures, FG% at a fixed
   distance mix improved 9.8 noise-SDs from 2001–03 to 2023–25, second only to turnovers per drive
   (10.3). Raw FG% is 5th (6.5). Among the success-or-failure measures, kicking cut its failure
   rate the most (−50% at a fixed distance mix; −34% raw).
4. **Kicks still fail more often than the plays we call mistakes.** Per try in 2023–25, a FG
   misses 14.8% of the time and an XP 4.1%. A drive ends in a turnover 11.4% of the time, a pass is
   intercepted 2.2% of the time, and 0.7% of plays lose a fumble.
5. **Teams have become less tolerant of kickers.** When a team replaces its kicker for the rest of
   a season, the kicker it moves on from is now less bad than one used to be. Per attempt, he was
   14.7 makes per 100 below distance-expected in 1999–2008, and 8.5 below in 2017–26 (permutation
   p = 0.007). In 2022–25 the median replaced kicker was at or above league FG% at the time.
6. **About one decided game in eleven is lost to a missed kick, and it is not trending.** 9.2% of
   decided games (655 of 7,157) were lost by a team that missed a kick worth at least the final
   margin. The share was 9.7% in 1999–2008, 8.4% in 2009–18 and 9.4% in 2019–25; the low was 6.3%
   in 2008, the high 13.8% in 1999, and 2025 was 12.6%. The kicks that cost games are mostly long
   ones: median 47 yards, mean 46.0, and only 23% under 40.

### Plausible but unproven

7. **Expectation runs ahead of reliability.** Teams' tolerance (5) moved in the predicted
   direction. What fans expect isn't in any dataset we have.
8. **Each miss feels worse.** This follows from the model below if felt pain scales with surprise.
   It even holds when expectation only keeps pace with reliability: a miss at e = 0.78 carries
   1.5 nats of surprise, and at e = 0.88 it carries 2.1, about 40% more. Whether viewers feel it
   that way can't be measured from play-by-play.
9. **"Lagging in distance from automatic."** Kicking is closer to automatic than a third down
   (61% fail) or a red-zone trip (43% end without a TD). It is further from automatic than any
   turnover. So whether it "lags" depends on which plays people hold to an automatic standard,
   which is the expectation side again. The data supports half the refinement: kicking does not
   lag in rate. The "distance" half is a framing, and the data doesn't contradict it.

### Didn't hold

10. **An aging cohort.** Kickers are not unusually old. The mean age of teams' main kickers on
    Sept 1, 2026 is 29.5, inside the 1999–2025 range of 28.6–31.4; the 2009–11 kickers were older
    (31.4). Age doesn't cost accuracy either: kicker-seasons at 37+ made 1.5 more per 100 than
    distance-expected, against −1.1 under 25 (r = +0.10, the survivors effect). The old group is the
    long snappers, at 31.7, the highest since 2005, when the rosters start listing them.
11. **This season's misses as a rate.** Through week 7, 2026 had 70 FG misses, the most of any
    season since 2021: as a count, the claim holds. As a rate it was 15.7%, behind 2021's 17.2%,
    and given the distances attempted it was 5.5 misses _better_ than expected. Through week 14,
    2026's 14.8% is middling, and 12.6 fewer misses than expected is the best of the six seasons.
12. **Higher stakes per kick.** The win-probability swing of a miss (made versus missed) averaged
    13.9 points in 1999–2008 and 12.7 in 2017–25. The share of FG tries in the last five minutes of
    a close game rose only from 5.2% to 6.4%. The pain didn't come from the game raising the stakes.

---

## The formal model (from the call)

- `r(t)`: reliability, the league's make probability per try at a fixed mix of distances. It is
  **measured**: 75.6% in 2001–03, 87.7% in 2023–25.
- `e(t)`: expectation, the make probability the audience holds. In the call it **leads** r: e(t)
  ≈ r(t + τ) with τ > 0, or e = r + δ with δ > 0.
- `w(e)`: weight of one miss, rising as expectation tightens. One clean choice is surprise,
  `w = −ln(1 − e)`. Another is the inverse expected failure rate, `w = 1 / (1 − e)`.
- **Felt pain per try** is `P(t) = (1 − r)·w(e)`. With `w = 1/(1 − e)` this is `(1 − r)/(1 − e)`,
  actual failure over expected failure: above 1 whenever e leads r, however high r climbs.
  **Felt pain per miss** is `w(e)`, which rises as e → 1.

What can be tested here:

| Piece                 | Proxy                                            | Result                                                                      |
| --------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- |
| r(t) rises            | FG% at a fixed distance mix                      | Holds: 75.6% → 87.7%, failure halved                                        |
| e(t) tightens (teams) | replaced kicker's FG over expected at the time   | Holds: −14.7 → −8.5 per 100, p = 0.007                                      |
| w rises via stakes    | WP swing per miss; share of kicks late and close | No: 13.9 → 12.7 pts; 5.2% → 6.4%                                            |
| e leads r (fans)      | none in open data                                | Unproven                                                                    |
| felt pain per miss    | none                                             | Unproven, though it rises under the surprise form even when e only tracks r |

The replacement proxy counts every mid-season change where the old kicker never kicks for the team
again that season. That includes season-ending injuries, which nflverse cannot tell apart from cuts:
it has no transactions data. More roster churn since the 2020 practice-squad rules also inflates the
count of changes (6–12 a season early, 16–25 since 2020). The per-attempt comparison is less exposed
to that churn than the count.

---

## Fact-check of the call's numbers

| Claim in the call                                           | Status                                      | What the data says                                                                                                                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FG accuracy about 65% in 1981                               | **Likely verified (published, one source)** | Pro-Football-Reference's 1981 kicking page has a league-average row of 65.9 (read from a search result; I didn't open the page, and the column was unlabelled). It is pre-1999, so it is not in nflverse.                                                   |
| About 85% now                                               | **Verified**                                | 85.6% (2025); 84.9% (2026 through week 14)                                                                                                                                                                                                                  |
| 50+ attempts per team: 2.4 in 2001                          | **Verified**                                | 2.35                                                                                                                                                                                                                                                        |
| …6.9 now                                                    | **Verified, but understated**               | 6.9 is 2026 _so far_ (week 14, plus one game); full seasons are 8.7 (2024) and 8.3 (2025); 2026's pace is 9.0                                                                                                                                               |
| XP near 99% before the 2015 change                          | **Verified**                                | 99.0% (2005–14), 99.3% (2014)                                                                                                                                                                                                                               |
| About 95% after                                             | **Verified**                                | 94.2% (2015), 94.4% (2015–25), 95.9% (2023–25), 95.1% (2026)                                                                                                                                                                                                |
| Turnovers 3.53 per game in 2004                             | **Verified**                                | 3.53 (both teams); matches Fox Sports                                                                                                                                                                                                                       |
| 2.42 last season                                            | **Verified for 2024, out of date**          | 2.42 is 2024; 2025 was 2.31. The snippet was a year old.                                                                                                                                                                                                    |
| Fumbles lost 0.5 a game now                                 | **Verified**                                | 0.50 per team-game (2024), 0.46 (2025)                                                                                                                                                                                                                      |
| 1.1 a game fifty years ago                                  | **Unverifiable here**                       | No published league figure for 1975–76 found, and PFR's terms rule out scraping it. nflverse starts in 1999 (0.78 per team-game).                                                                                                                           |
| "49 missed XPs and 73 games decided by fewer than 3 points" | **Refuted as stated**                       | No season has 73 games decided by fewer than 3 (the most is 31, in 2025). 73 matches 2025's games within ≤3 points, one tie included, but 2025 had 52 missed XPs. 48 missed XPs fits 2023 and 2026 so far. The two numbers don't come from the same season. |
| Nick Folk, aged 42, 13 of 18 for Atlanta this season        | **Verified**                                | 13/18 FG for ATL in 2026; born 1984-11-05, so 42                                                                                                                                                                                                            |
| League FG% 85.2%                                            | **Verified for 2026 through week 14**       | 748/878 = 85.2% after week 14; 84.9% once week 15's Thursday game is in                                                                                                                                                                                     |
| Misses at "a five-year high through seven weeks"            | **Holds as a count, not as a rate**         | See verdict 11                                                                                                                                                                                                                                              |
| Ages K 29.1, P 30.2, LS 31.5; no cohort                     | **Roughly verified; no cohort confirmed**   | 2026: K 29.5, P 29.6, LS 31.7 (at Sept 1). The gaps fit a different age date or roster cut.                                                                                                                                                                 |

---

## Methods and calls

- **C2448 (reach).** Rung 1, use as is: nflverse's public release files. The repo had nothing
  NFL, so I built no pipeline: three scripts in `scratch/nfl-kickers/`, with data kept out of git.
- **C2449 (what "lost to a missed kick" means).** Primary rule: in a decided regular-season game,
  the loser missed at least one kick whose points (FG 3, XP 1) are at least the final margin. Two
  other versions are in `findings.json`: the loser's missed points in total are at least the margin
  (10.0% of games), and a win-probability version where the loser's missed kicks together swung
  ≥ 50 WP points (2.1%). The swing of a miss is `−wpa_miss / p_make`, because `wp_before − wp_miss
  = p·(wp_make − wp_miss)`. `p_make` comes from a logistic fit on distance over a three-season
  window (the season's XP% for XPs). The rule ignores that later play would have changed had the
  kick gone in, so it is an upper bound on "cost the game" and a lower bound on "mattered".
- **C2450 (noise SD).** A measure's season-to-season noise is the SD of its first differences over
  √2, over 2001–2025 (and 1999–2025 as a check; the ranking hardly moves). Using first differences
  means the trend itself isn't counted as noise. "Improvement" is the 2023–25 mean minus the
  2001–03 mean, signed so that better is positive, in units of that noise. XP% across 2015 is a rule
  effect, so the XP row starts at 2015–17. "Fixed distance mix": each season's FG% from a
  per-season logistic on distance, averaged over the pooled 1999–2025 attempt distances.
- **C2451 (main kicker, punter and long snapper).** Main kicker: the player with the most FG+XP
  tries for the team that season. Main punter: the most punts. Long snapper: the LS on the team's
  roster for the most weeks (rosters list LS from 2005). Age is taken on Sept 1 of the season, with
  birth dates from nflverse players.
- **Per-opportunity definitions.** Third down: converted / (converted + failed). Red zone: drives
  reaching the 20 that end in a TD. Yards per pass attempt excludes sacks. Yards per rush excludes
  kneels. INT rate is per pass attempt. Fumbles lost are per pass or run play. A turnover drive has
  at least one INT or lost fumble. Points per drive counts TD as 7 and FG as 3, from nflverse's
  drive result. Sack rate is per dropback. Penalties are per scrimmage play, no-plays included.

To re-run:
`NFL_CACHE=<dir> NFL_OUT=<dir> python3 fetch.py && python3 analyze.py && python3 charts.py`

---

## The analyst's lines

One per chart, in order. They are written to be voiced, with no introduction.

1. **01 accuracy curve.** "In 1999 a field goal went in 78% of the time. Now it's about 85%, and
   that's with kicks four and a half yards longer. Hold the distances fixed and the miss rate has
   halved."
2. **02 by distance.** "Short kicks were already near certain. The gain came from 40 yards and out.
   From 50, kickers went from a coin flip to about seven in ten."
3. **03 fifty-plus.** "So coaches send them out from further. Under two and a half tries from 50 a team
   in 2001, more than eight now."
4. **04 extra point.** "In 2015 the league moved the extra point back. It went from about twelve
   misses a season to about sixty-eight. That step is the rule, not the kickers."
5. **05 dashboard.** "Measure each stat against its own year-to-year noise, and kicking is
   second only to turnovers in how much it improved."
6. **06 distance from automatic.** "It still fails more than the things we call mistakes. One field
   goal in seven misses. One pass in forty-five is intercepted."
7. **07 lost-game kicks.** "About one game in eleven, the loser missed a kick worth the margin.
   That share hasn't moved in twenty-seven years. The misses that cost games are long ones: median,
   47 yards."
8. **08 ages.** "Kickers aren't unusually old right now: twenty-nine and a half, mid-range. Age
   doesn't predict misses. The old ones are the snappers."
9. **09 replaced kickers.** "What did move is patience. A kicker teams moved on from used to be
   fifteen makes per hundred below expected. Now it's eight and a half. Lately they replace kickers hitting
   league average."
10. **10 week seven.** "Through week seven, seventy misses, the most in six seasons. But they
    kicked from further. Given the distances, that's five fewer misses than expected."

Closing line, for the verdict: "Kickers got better faster than almost anything on the field. The
part that got worse is how much a miss costs the kicker, not how often it happens."
