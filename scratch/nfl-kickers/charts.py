"""Video stills for the NFL kickers essay: deterministic PNGs at 1920x1080 from out/findings.json.

Same inputs, same bytes: Agg backend, bundled Inter faces by path, no timestamps in metadata,
fixed hash salt for SVG ids (unused for PNG). Palette: the dataviz reference dark steps,
validated on #191919 (blue, orange, aqua, yellow; adjacent CVD dE >= 11.1).
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

OUT = os.environ.get("NFL_OUT", os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"))
FONT_DIR = "/usr/share/fonts/opentype/inter/"
for face in ("Regular", "Medium", "SemiBold", "Bold"):
    font_manager.fontManager.addfont(FONT_DIR + f"Inter-{face}.otf")

SURF, INK, INK2, GRID = "#191919", "#efefef", "#9c9c9c", "#333333"
BLUE, ORANGE, AQUA, YELLOW = "#338ced", "#e76624", "#00a888", "#d28e05"
MUTED = "#5a5a5a"
plt.rcParams.update({
    "font.family": "Inter", "font.size": 22, "text.color": INK, "axes.labelcolor": INK2,
    "axes.edgecolor": GRID, "xtick.color": INK2, "ytick.color": INK2, "axes.facecolor": SURF,
    "figure.facecolor": SURF, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 1,
    "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
    "xtick.labelsize": 20, "ytick.labelsize": 20, "lines.linewidth": 3.5,
    "svg.hashsalt": "nfl-kickers", "path.simplify": False,
})


def frame(title, subtitle, source, note=None, badge="REAL DATA · nflverse"):
    fig = plt.figure(figsize=(19.2, 10.8), dpi=100)
    fig.text(0.05, 0.925, title, fontsize=46, weight="semibold", color=INK, va="baseline")
    fig.text(0.05, 0.875, subtitle, fontsize=24, color=INK2, va="baseline")
    fig.text(0.95, 0.032, badge, fontsize=16, weight="bold", color=SURF, ha="right",
             va="baseline", bbox=dict(boxstyle="round,pad=0.4", fc=INK2, ec="none"))
    fig.text(0.05, 0.045 if note else 0.035, source, fontsize=16, color=INK2)
    if note:
        fig.text(0.05, 0.018, note, fontsize=16, color=INK2)
    ax = fig.add_axes([0.07, 0.13, 0.86, 0.68])
    return fig, ax


def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=100, metadata={"Software": None})
    plt.close(fig)
    return path


def pct_axis(ax, lo, hi, step):
    ax.set_ylim(lo, hi)
    ax.set_yticks(np.arange(lo, hi + 1e-9, step))
    ax.set_yticklabels([f"{v:.0%}" for v in np.arange(lo, hi + 1e-9, step)])


def years_axis(ax):
    """Line charts with end labels: plot area stops at 2026, labels live in the right margin."""
    ax.set_xlim(1998.5, 2026.5)
    ax.set_xticks(range(2000, 2026, 5))
    pos = ax.get_position()
    ax.set_position([pos.x0, pos.y0, 0.68, pos.height])


def end_label(ax, x, y, text, color, dy=0, dx=0.4):
    ax.annotate(text, (x, y), xytext=(x + dx, y + dy), color=INK, fontsize=21, va="center",
                annotation_clip=False)
    ax.plot([x], [y], "o", ms=10, color=color, mec=SURF, mew=2, zorder=5)


def main():
    j = json.load(open(os.path.join(OUT, "findings.json")))
    wk = j["cur_week"]
    src = (f"Source: nflverse play-by-play (nflfastR), regular seasons 1999–2026; 2026 through "
           f"week {wk}. Analysis: paulgsc/some-ui scratch/nfl-kickers.")
    q1 = pd.DataFrame(j["q1"]).set_index("season")
    rates = pd.DataFrame(j["q5_rates"]).set_index("season")
    full = q1.loc[:2025]
    written = []

    # 1. accuracy curve: raw FG% and FG% at a fixed distance mix
    fig, ax = frame("Field goals got more accurate while getting longer",
                    "League FG% by season, as kicked and at one fixed mix of distances", src)
    yrs = q1.index.values
    ax.plot(yrs, q1.pct, color=BLUE)
    ax.plot(yrs, rates["FG% at fixed distance mix"], color=ORANGE)
    end_label(ax, yrs[-1], q1.pct.iloc[-1], f"As kicked  {q1.pct.iloc[-1]:.1%}", BLUE, dy=-0.012)
    end_label(ax, yrs[-1], rates["FG% at fixed distance mix"].iloc[-1],
              f"Fixed distance mix  {rates['FG% at fixed distance mix'].iloc[-1]:.1%}", ORANGE,
              dy=0.012)
    ax.text(2000, 0.905, f"Average attempt: {q1.mean_dist.iloc[0]:.1f} yd in 1999  →  "
            f"{q1.mean_dist.iloc[-1]:.1f} yd in 2026", color=INK2, fontsize=21)
    pct_axis(ax, 0.70, 0.92, 0.04)
    years_axis(ax)
    written.append(save(fig, "01-accuracy-curve.png"))

    # 2. by distance bucket
    fig, ax = frame("The gains came from distance", "FG% by distance, by season", src)
    for lab, col in (("<30", BLUE), ("30-39", ORANGE), ("40-49", AQUA), ("50+", YELLOW)):
        s = q1[f"pct_{lab}"]
        ax.plot(yrs, s, color=col)
        name = {"<30": "Under 30 yd", "30-39": "30–39 yd", "40-49": "40–49 yd",
                "50+": "50+ yd"}[lab]
        end_label(ax, yrs[-1], s.iloc[-1], f"{name}  {s.iloc[-1]:.0%}", col)
    pct_axis(ax, 0.40, 1.0, 0.1)
    years_axis(ax)
    written.append(save(fig, "02-fg-by-distance.png"))

    # 3. 50+ explosion
    fig, ax = frame("Tries from 50+ yards are up three and a half times",
                    "Field goal attempts of 50+ yards per team, per season", src)
    ax.bar(full.index, full.att50_per_team_season, width=0.8, color=BLUE, zorder=3)
    cur = q1.loc[2026]
    ax.bar([2026], [cur.att50_per_team_season], width=0.8, color=BLUE, alpha=0.45, zorder=3)
    ax.bar([2026], [cur.att50_per_team_full_season_pace], width=0.8, fill=False,
           edgecolor=INK2, linestyle=(0, (4, 3)), linewidth=2, zorder=3)
    for yr in (2001, 2024, 2025):
        v = q1.loc[yr, "att50_per_team_season"]
        ax.text(yr, v + 0.15, f"{v:.1f}", ha="center", fontsize=21, color=INK)
    ax.text(2026, cur.att50_per_team_full_season_pace + 0.15,
            f"2026: {cur.att50_per_team_season:.1f} so far,\n{cur.att50_per_team_full_season_pace:.1f} pace",
            ha="center", fontsize=18, color=INK2)
    ax.set_ylim(0, 10.5)
    ax.grid(axis="x", visible=False)
    written.append(save(fig, "03-fifty-plus-attempts.png"))

    # 4. XP rule change step
    fig, ax = frame("The longer extra point misses four times as often",
                    "Extra-point success by season; in 2015 the snap moved from the 2- to the "
                    "15-yard line", src)
    ax.plot(yrs, q1.xp_pct, color=BLUE, marker="o", ms=9, mec=SURF, mew=2)
    ax.axvline(2014.5, color=INK2, linestyle=(0, (4, 4)), linewidth=2)
    r = j["xp_rule"]
    ax.text(2014.3, 0.905, "Rule change", ha="right", color=INK2, fontsize=21)
    ax.text(2006.5, 0.955, f"2005–14 average  {r['xp_pct_2005_2014']:.1%}\n"
            f"about {r['xp_misses_per_season_2005_2014']:.0f} misses a season",
            ha="center", fontsize=22, color=INK)
    ax.text(2020.5, 0.905, f"2015–25 average  {r['xp_pct_2015_2025']:.1%}\n"
            f"about {r['xp_misses_per_season_2015_2025']:.0f} misses a season",
            ha="center", fontsize=22, color=INK)
    pct_axis(ax, 0.90, 1.0, 0.02)
    ax.set_xlim(1998.5, 2026.5)
    ax.set_xticks(range(2000, 2026, 5))
    written.append(save(fig, "04-xp-rule-change.png"))

    # 5. dashboard ranking
    dash = pd.DataFrame(j["q5_dashboard"])
    dsh = dash[(dash.start == 2001) & (dash.measure != "XP%")]
    dsh = pd.concat([dsh, dash[dash.start == 2015]]).sort_values("improvement_sd")
    fig, ax = frame("On the league's dashboard, kicking improved near the top",
                    "Change from 2001–03 to 2023–25, in units of each measure's own "
                    "season-to-season noise (better = right)", src,
                    "XP% starts at 2015–17, after the rule change; raw XP% over the change is "
                    "a rule effect, not a skill one.")
    kick = dsh.measure.str.contains("FG|XP")
    ys = np.arange(len(dsh))
    ax.barh(ys, dsh.improvement_sd, height=0.62, color=np.where(kick, BLUE, MUTED), zorder=3)
    ax.set_yticks(ys)
    ax.set_yticklabels(dsh.measure.str.replace(" (15-yard snap, 2015-17 vs 2023-25)",
                                               " since 2015", regex=False), fontsize=20)
    for y, v in zip(ys, dsh.improvement_sd):
        ax.text(v + (0.15 if v >= 0 else -0.15), y, f"{v:+.1f}", va="center",
                ha="left" if v >= 0 else "right", fontsize=19, color=INK)
    ax.axvline(0, color=INK2, linewidth=1.5)
    ax.grid(axis="y", visible=False)
    ax.set_xlim(-3, 12)
    ax.set_position([0.25, 0.13, 0.68, 0.68])
    written.append(save(fig, "05-dashboard-ranking.png"))

    # 6. distance from automatic: failure per opportunity, then and now
    rows = dash[(dash.start == 2001) & dash.fail_first.notna() & (dash.measure != "XP%")]
    rows = pd.concat([rows, dash[dash.start == 2015]])
    names = {"3rd-down conversion": "3rd down not converted", "Red-zone TD rate":
             "Red-zone trip without a TD", "INT rate per att": "Pass intercepted",
             "Fumbles lost per play": "Fumble lost (per play)",
             "Turnovers per drive": "Drive ends in a turnover", "Sack rate": "Dropback sacked",
             "Penalties per play": "Penalty (per play)", "FG%": "Field goal missed",
             "FG% at fixed distance mix": "Field goal missed, fixed distances",
             "XP% (15-yard snap, 2015-17 vs 2023-25)": "Extra point missed (since 2015)"}
    rows = rows.assign(name=rows.measure.map(names)).sort_values("fail_last")
    fig, ax = frame("Kicks fail more often than the plays we call mistakes",
                    "Failure rate per opportunity, 2001–03 (hollow) to 2023–25 (filled); "
                    "log scale; labels show 2023–25", src, "XP from 2015–17, after the rule change.")
    ys = np.arange(len(rows))
    k = rows.measure.str.contains("FG|XP").values
    for y, (a, b, kk) in enumerate(zip(rows.fail_first, rows.fail_last, k)):
        c = BLUE if kk else MUTED
        ax.plot([a, b], [y, y], color=c, linewidth=3, zorder=2)
        ax.plot([a], [y], "o", ms=13, mfc=SURF, mec=c, mew=3, zorder=3)
        ax.plot([b], [y], "o", ms=13, color=c, mec=SURF, mew=2, zorder=4)
        ax.text(max(a, b) * 1.12, y, f"{b:.1%}", va="center", fontsize=19, color=INK)
    ax.set_xscale("log")
    ax.set_xlim(0.005, 1.0)
    ax.set_xticks([0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0])
    ax.set_xticklabels(["1%", "2%", "5%", "10%", "20%", "50%", "100%"])
    ax.minorticks_off()
    ax.set_yticks(ys)
    ax.set_yticklabels(rows.name, fontsize=20)
    ax.grid(axis="y", visible=False)
    ax.set_position([0.30, 0.13, 0.63, 0.68])
    written.append(save(fig, "06-distance-from-automatic.png"))

    # 7. distances of the misses that lost games
    kd = j["q4_kick_distance"]
    fig, ax = frame("The misses that lose games are mostly long ones",
                    f"Missed field goals by the losing team worth at least the final margin, "
                    f"1999–2026 ({kd['n_fg']} kicks), by distance", src)
    labels = list(kd["hist"].keys())
    vals = list(kd["hist"].values())
    xs = np.arange(len(labels))
    ax.bar(xs, vals, width=0.86, color=BLUE, zorder=3)
    ax.set_xticks(xs)
    ax.set_xticklabels([lab + " yd" for lab in labels], fontsize=18)
    for x, v in zip(xs, vals):
        ax.text(x, v + 3, str(v), ha="center", fontsize=19, color=INK)
    ax.text(len(labels) - 1, max(vals) * 0.95, f"Median {kd['median']:.0f} yd\n"
            f"Mean {kd['mean']:.1f} yd\nUnder 40 yd: {kd['under_40_share']:.0%}",
            ha="right", va="top", fontsize=24, color=INK)
    ax.grid(axis="x", visible=False)
    ax.set_ylim(0, max(vals) * 1.12)
    written.append(save(fig, "07-lost-game-kick-distances.png"))

    # 8. ages
    ages = pd.DataFrame(j["q3_ages"]).pivot(index="season", columns="role", values="mean")
    fig, ax = frame("Today's kickers are not unusually old. The snappers are",
                    "Average age on Sept 1 of each team's main kicker, punter and long snapper",
                    src, "Main kicker and punter: most attempts for the team that season. Long snappers: "
                    "most roster weeks, rosters from 2005 on. Birth dates: nflverse players.")
    for role, col, name in (("K", BLUE, "Kickers"), ("P", ORANGE, "Punters"),
                            ("LS", AQUA, "Long snappers")):
        s = ages[role].dropna()
        ax.plot(s.index, s, color=col)
        end_label(ax, s.index[-1], s.iloc[-1], f"{name}  {s.iloc[-1]:.1f}", col,
                  dy={"K": -0.14, "P": 0.14, "LS": 0}[role])
    ax.set_ylim(27, 33)
    years_axis(ax)
    written.append(save(fig, "08-specialist-ages.png"))

    # 9. expectation proxy: how good a kicker was when his team moved on
    q6 = pd.DataFrame(j["q6"]).set_index("season")
    t = j["q6_replacement_test"]
    fig, ax = frame("2022–25: teams replaced kickers hitting league average",
                    "Season FG% of a replaced kicker at the time, minus the league's, median per "
                    "season", src, "Replacement: a new game kicker, and the old one never kicks for the "
                    "team again that season (cuts and season-ending injuries alike).")
    v = q6.median_vs_league_at_change
    ax.bar(v.index, v, width=0.8, color=np.where(v >= 0, BLUE, MUTED), zorder=3)
    ax.axhline(0, color=INK2, linewidth=1.5)
    ax.set_ylim(-0.26, 0.10)
    ax.set_yticks(np.arange(-0.25, 0.101, 0.05))
    ax.set_yticklabels([f"{round(x * 100):+d} pts" if round(x * 100) else "0"
                        for x in np.arange(-0.25, 0.101, 0.05)])
    for yr in q6.index:
        ax.text(yr, -0.255, str(int(q6.changes.loc[yr])), ha="center", fontsize=15, color=INK2)
    ax.text(1998.6, -0.235, "changes:", fontsize=15, color=INK2, ha="left")
    ax.text(1998.6, 0.07, f"Distance-adjusted, per attempt: {t['early_mean'] * 100:+.1f} (1999–2008) "
            f"→ {t['late_mean'] * 100:+.1f} (2017–26) makes per 100 vs expected · "
            f"permutation p = {t['p_one_sided']:.3f}", fontsize=19, color=INK)
    ax.grid(axis="x", visible=False)
    written.append(save(fig, "09-replaced-kickers.png"))

    # 10. this season vs the last five at week 7
    q2 = pd.DataFrame(j["q2"])
    w7 = q2[q2.through_week == 7].set_index("season")
    fig, ax = frame("Week 7: the most misses in six years, not the worst rate",
                    "Missed and blocked field goals through week 7; miss rate and misses vs "
                    "the distance-expected number", src)
    cols = np.where(w7.index == 2026, BLUE, MUTED)
    ax.bar(w7.index, w7.fg_miss, width=0.7, color=cols, zorder=3)
    for yr, row in w7.iterrows():
        ax.text(yr, row.fg_miss + 1.2, f"{int(row.fg_miss)}", ha="center", fontsize=26,
                weight="semibold", color=INK)
        ax.text(yr, 6, f"{row.fg_miss_rate:.1%} of\n{int(row.fg_att)} att.\n"
                f"{row.fg_miss_over_expected:+.1f} vs exp.", ha="center", fontsize=18,
                color=INK, va="bottom")
    ax.set_ylim(0, 80)
    ax.grid(axis="x", visible=False)
    ax.set_xticks(w7.index)
    written.append(save(fig, "10-misses-through-week-7.png"))

    written += corrections(j, src)
    for p in written:
        print(p)


def correction(name, topic, said, data, note, src):
    """A correction card: what the call said, and what the data says, as a still like the charts."""
    fig, ax = frame("A correction", topic, src)
    ax.set_axis_off()
    fig.text(0.05, 0.74, "Said in the call", fontsize=24, color=INK2, weight="medium")
    fig.text(0.05, 0.69, said, fontsize=40, color=INK2, va="top", wrap=True)
    fig.text(0.05, 0.47, "The data", fontsize=24, color=BLUE, weight="semibold")
    fig.text(0.05, 0.42, data, fontsize=50, color=INK, weight="semibold", va="top")
    if note:
        fig.text(0.05, 0.17, note, fontsize=24, color=INK2)
    return save(fig, name)


def corrections(j, src):
    b = j["claims"]["butker"]
    to = j["fact"]["turnovers_per_game_both_teams"]
    lt3 = j["fact"]["games_margin_lt3"]
    top = max(lt3, key=lambda k: lt3[k])
    q = pd.DataFrame(j["q1"]).set_index("season")
    m01, m25 = 1 - q.pct.loc[2001], 1 - q.pct.loc[2025]
    return [
        correction("c1-butker-splits.png", "Harrison Butker's 2026 field goals by distance",
                   "One miss and nine makes from 49 yards or shorter;\ntwo of six from 50 or more",
                   f"{b['le49_made']} of {b['le49_att']} from 49 or shorter\n{b['p50_made']} of {b['p50_att']} from 50 or more",
                   f"His season total, {b['made']} of {b['att']}, is as the call said. "
                   f"2026 through week {j['cur_week']}.", src),
        correction("c2-close-games.png", "Missed extra points and close games, in one season",
                   "49 missed extra points and 73 games\ndecided by fewer than 3 points",
                   f"No season has 73 games decided by under 3\nThe most is {lt3[top]}, in {top}",
                   "73 is 2025's games decided by 3 or fewer, one tie included; that season had 52 missed extra points.",
                   src),
        correction("c3-turnovers.png", "Turnovers per game, both teams",
                   f"{to['2004']:.2f} in 2004, {to['2024']:.2f} last season",
                   f"{to['2024']:.2f} was 2024\n2025 was {to['2025']:.2f}",
                   "The quoted figure was a year old.", src),
        correction("c4-fg-miss-drop.png", "How much the field goal miss rate fell",
                   "About 20% in 2001 to about 15% now:\na drop of around a quarter",
                   f"{m01:.1%} in 2001 to {m25:.1%} in 2025\nA drop of {(m01 - m25) / m01:.0%}: more than a third",
                   "Turnovers per game fell by about a third too.", src),
    ]


if __name__ == "__main__":
    sys.exit(main())
