# Forcing moments: "Time is the first-class thing" (CONVO-PD)

Session code for the forcing-moments essay (cut B), delivered to the owner's Drive and uploaded by the owner. Not code to merge; scripts read the session scratchpad's paths.

- `analysis/`: nflverse loading (`load.py`), the win-probability model (`wp.py`, LightGBM, monotone), fourth-down grading (`fourth.py`), drives (`drives.py`) and the bet tests (`bets.py`, `bets2.py`).
- `edit/`: slicing the owner's take by first and last words (`slices.py`), the A/B/C scripts with Tin Bird's lines (`scripts.json`), and assembly with the gap rules (`assemble.py`).
- `render/`: the timeline (`build.py`), poses (`poses.py`), the landscape renderer (`fe.ts`, with the game clock in the header), cards data (`cards.py`), the board fit (`fit.py`), score (`score.py`, countdown_softer at yield C) and mix (`mix.py`), plus the delivered description and titles.

Known defect, filed as #3729: the bet-4 verdict called offensive drive points "scoring", so "first in scoring" in 2023 and "almost 29 points" in 2026 don't match the official figures (3rd, and 30.5 for 2nd). The owner chose to leave the published video as is.
