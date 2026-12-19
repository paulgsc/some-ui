"""Visual aids for the kickers essay's long turns (C2453): code-drawn stills, 1920x1080, built up in stages so
each stage is a change on screen. Each is badged ILLUSTRATION, or REAL DATA · nflverse where it is
data. Same inputs, same bytes (charts.py's frame: Agg, Inter by path, no timestamps).

Families: curves (reliability and the expectation that runs ahead), model (the call's terms, line by
line), tiers (the call's first verdict), dash (the measures the owner names), cohort (useful lives),
lag (every line rising, one behind), xp (the 2015 move), kickers (MIA and KC game kickers by week, real).
Usage: NFL_OUT=<dir> NFL_CACHE=<dir> python3 illustrations.py
"""
import os

import numpy as np
import pandas as pd

from charts import AQUA, BLUE, INK, INK2, MUTED, ORANGE, OUT, SURF, YELLOW, frame, save

ILL = "ILLUSTRATION"
SRC = "Drawn by code to show an idea from the call; the shapes are not data."
FS = 30  # the window shows a still at about two thirds of its size, so its words are larger here


def curves(stage):
    """1 reliability; 2 + expectation ahead of it; 3 + the gap; 4 + each miss weighs more."""
    titles = ["Reliability climbs toward one", "Expectation runs ahead of it",
              "The gap between them never closes", "So each miss weighs more"]
    fig, ax = frame(titles[stage - 1], "An idea from the call, as two curves over time", SRC, badge=ILL)
    t = np.linspace(0, 10, 400)
    r = 1 - 0.45 * np.exp(-t / 3.2)
    e = 1 - 0.45 * np.exp(-(t + 2.2) / 3.2) * 0.75
    ax.plot(t, r, color=BLUE, lw=6)
    ax.text(10.1, r[-1] - 0.02, "reliability", color=INK, fontsize=FS, va="center")
    if stage >= 2:
        ax.plot(t, e, color=ORANGE, lw=6)
        ax.text(10.1, e[-1] + 0.03, "expectation", color=INK, fontsize=FS, va="center")
    if stage >= 3:
        ax.fill_between(t, r, e, color=ORANGE, alpha=0.22, lw=0)
        ax.text(3.2, 0.835, "the gap", color=INK, fontsize=FS, ha="center")
    if stage >= 4:
        for x in (2.5, 5.5, 8.5):
            k = np.argmin(abs(t - x))
            ax.plot([x], [r[k]], "o", ms=14 + x * 2.6, color=YELLOW, mec=SURF, mew=2, zorder=5)
        ax.text(5.5, 0.62, "fewer misses, each one heavier", color=INK, fontsize=FS, ha="center")
    ax.axhline(1.0, color=INK2, lw=2, ls=(0, (6, 6)))
    ax.text(0, 1.015, "automatic", color=INK2, fontsize=FS - 6)
    ax.set_xlim(0, 12.8)
    ax.set_ylim(0.5, 1.06)
    ax.set_xticks([])
    ax.set_yticks([])
    ax.grid(False)
    ax.set_xlabel("time", fontsize=FS - 6)
    return save(fig, f"i-curves-{stage}.png")


def lines_card(name, title, subtitle, rows, upto, badge=ILL, src=SRC, colors=None):
    """A card whose lines appear one by one: `upto` of `rows` shown, the newest brightest."""
    fig, ax = frame(title, subtitle, src, badge=badge)
    ax.set_axis_off()
    for k, row in enumerate(rows[:upto]):
        col = (colors or [INK] * len(rows))[k] if k == upto - 1 else INK2
        fig.text(0.07, 0.72 - k * 0.12, row, fontsize=44, color=col,
                 weight="semibold" if k == upto - 1 else "normal")
    return save(fig, f"{name}-{upto}.png")


MODEL = ["r(t): reliability, the chance a kick goes in",
         "e(t): expectation, which runs ahead of r",
         "felt pain per kick = (1 − r) · w",
         "w, a miss's weight, grows as e nears one"]
TIERS = ["Holds: kickers got better, by a lot",
         "Plausible, unproven: the expectation half",
         "Didn't hold: an aging cohort"]
DASH = ["3rd-down conversion", "Red-zone TDs", "Yards per pass", "Yards per rush",
        "Points", "…and kicking"]


def cohort(stage):
    """1 useful lives staggered; 2 one cohort, all ending at once."""
    fig, ax = frame(["Useful lives, staggered", "One cohort, one cliff"][stage - 1],
                    "The call's accounting picture: each bar is one kicker's career", SRC, badge=ILL)
    rng = np.random.default_rng(2451)
    for k in range(8):
        start = rng.uniform(0, 6) if stage == 1 else rng.uniform(0, 1.5)
        length = rng.uniform(5, 9) if stage == 1 else 10 - start
        ax.barh(k, length, left=start, height=0.6, color=BLUE if stage == 1 else ORANGE)
    if stage == 2:
        ax.axvline(10, color=INK, lw=3)
        ax.text(10.1, 7.6, "all at once", color=INK, fontsize=FS)
    ax.set_xlim(0, 13)
    ax.set_yticks([])
    ax.set_xticks([])
    ax.grid(False)
    ax.set_xlabel("seasons", fontsize=FS - 6)
    return save(fig, f"i-cohort-{stage}.png")


def lag():
    fig, ax = frame("Everything rose; does kicking lag?", "The call's comparative claim, as a picture",
                    SRC, badge=ILL)
    t = np.linspace(0, 10, 200)
    for k, c in enumerate([MUTED] * 5):
        ax.plot(t, 0.3 + 0.06 * k + 0.05 * t + 0.01 * k * t, color=c, lw=4)
    ax.plot(t, 0.25 + 0.035 * t, color=ORANGE, lw=7)
    ax.text(10.1, 0.25 + 0.35, "kicking?", color=INK, fontsize=FS, va="center")
    ax.text(10.1, 1.05, "the rest", color=INK2, fontsize=FS, va="center")
    ax.set_xlim(0, 12.5)
    ax.set_xticks([])
    ax.set_yticks([])
    ax.grid(False)
    return save(fig, "i-lag.png")


def xp():
    """The 2015 move: the snap from the 2 to the 15, a 20-yard kick become a 33-yard one."""
    fig, ax = frame("The extra point moved back in 2015", "From a snap at the 2 to a snap at the 15",
                    "The rule's distances; drawn by code.", badge=ILL)
    ax.set_facecolor("#1d5a2e")
    for yd in range(0, 41, 5):
        ax.axvline(yd, color="#e8efe4", lw=2 if yd % 10 else 3, alpha=0.7)
        if yd % 10 == 0 and yd:
            ax.text(yd, -0.35, str(yd), color=INK, fontsize=FS, ha="center")
    ax.axvspan(-10, 0, color="#2c7a43")
    ax.text(-5, 0.5, "END ZONE", color=INK, fontsize=FS, ha="center", va="center", rotation=90)
    # the goalposts stand at the back of the end zone; the hold is 7 yards behind the snap
    ax.plot([-10, -10], [0.15, 0.85], color="#f2c641", lw=8, solid_capstyle="round")
    for snap, y, lab, c in [(2, 0.72, "before: snap at the 2, a 20-yard kick", BLUE),
                            (15, 0.28, "since 2015: snap at the 15, a 33-yard kick", ORANGE)]:
        hold = snap + 7
        ax.plot([snap], [y], "s", ms=18, color=INK, mec=SURF, mew=2)
        ax.plot([hold], [y], "o", ms=26, color=c, mec=SURF, mew=3)
        ax.annotate("", xy=(-9.6, 0.5 + (y - 0.5) * 0.3), xytext=(hold - 0.6, y),
                    arrowprops=dict(arrowstyle="->", color=c, lw=4))
        ax.text(hold + 1.5, y, lab, color=INK, fontsize=FS, va="center")
    ax.text(2, 0.9, "■ snap   ● hold", color=INK2, fontsize=FS - 8)
    ax.set_xlim(-10, 60)
    ax.set_ylim(-0.6, 1)
    ax.set_xticks([])
    ax.set_yticks([])
    ax.grid(False)
    return save(fig, "i-xp.png")


def kickers():
    """REAL DATA: each MIA and KC game's kicker in 2026, by week, its misses marked."""
    from extract import load
    from analyze import fg_table, xp_table, CUR
    d = load()
    k = pd.concat([fg_table(d), xp_table(d)])
    k = k[(k.season == CUR) & k.posteam.isin(["MIA", "KC"])]
    g = (k.groupby(["posteam", "week", "kicker_player_name"])
         .agg(n=("made", "size"), miss=("made", lambda m: int((1 - m).sum()))).reset_index()
         .sort_values("n").groupby(["posteam", "week"]).tail(1))
    fig, ax = frame("Two teams' kickers, week by week", f"Who kicked each 2026 game for Miami and "
                    f"Kansas City; a red mark for each miss that game",
                    "Source: nflverse play-by-play, 2026 regular season through week 14.")
    cols = {}
    palette = [BLUE, ORANGE, AQUA, YELLOW, INK2]
    for row, team in enumerate(["MIA", "KC"]):
        for _, r in g[g.posteam == team].iterrows():
            name = r.kicker_player_name
            cols.setdefault(name, palette[len(cols) % len(palette)])
            ax.add_patch(__import__("matplotlib.patches", fromlist=["x"]).FancyBboxPatch(
                (r.week - 0.42, row - 0.3), 0.84, 0.6, boxstyle="round,pad=0,rounding_size=0.08",
                color=cols[name]))
            for m in range(int(r.miss)):
                ax.plot([r.week - 0.25 + m * 0.25], [row + 0.42], "v", ms=14, color="#ff5d73")
        ax.text(0.2, row, team, color=INK, fontsize=FS, va="center", ha="right")
    for name in cols:
        rows = g[g.kicker_player_name == name]
        row = 0 if rows.iloc[-1].posteam == "MIA" else 1
        # MIA's names under its row, KC's above, clear of the miss marks
        ax.text(rows.week.min() - 0.4, row - 0.55 if row == 0 else row + 0.75, name, color=INK,
                fontsize=FS - 6, va="center")
    ax.set_xlim(-0.6, 15)
    ax.set_ylim(-0.9, 2.0)
    ax.set_xticks(range(1, 15))
    ax.set_xticklabels([str(w) for w in range(1, 15)], fontsize=FS - 8)
    ax.set_yticks([])
    ax.grid(False)
    ax.set_xlabel("week", fontsize=FS - 6)
    return save(fig, "i-kickers.png")


def main():
    os.makedirs(OUT, exist_ok=True)
    out = [curves(s) for s in range(1, 5)]
    out += [lines_card("i-model", "The model, term by term", "The call's own algebra", MODEL, k,
                       colors=[BLUE, ORANGE, YELLOW, AQUA]) for k in range(1, len(MODEL) + 1)]
    out += [lines_card("i-tiers", "The call's first verdict", "As the interviewer gave it, before the data",
                       TIERS, k, colors=[AQUA, YELLOW, ORANGE]) for k in range(1, len(TIERS) + 1)]
    out += [lines_card("i-dash", "Every measure on the dashboard", "As the owner names them",
                       DASH, k) for k in range(1, len(DASH) + 1)]
    out += [cohort(1), cohort(2), lag(), xp(), kickers()]
    for p in out:
        print(p)


if __name__ == "__main__":
    main()
