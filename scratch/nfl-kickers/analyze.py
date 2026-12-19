"""NFL kickers: the data analyst's crunching (Q1-Q7). Writes out/findings.json.

Source: nflverse-data release files (play-by-play 1999-2026, rosters, players, schedules),
fetched by fetch.py. Regular season only unless a function says otherwise.
Calls: C2448 (reach: nflverse as is), C2449 (lost-to-a-miss attribution),
C2450 (noise SD), C2451 (primary kicker / punter / snapper).
"""
import json
import os

import numpy as np
import pandas as pd

from extract import CACHE, load

OUT = os.environ.get("NFL_OUT", os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"))
BUCKETS = [(0, 29, "<30"), (30, 39, "30-39"), (40, 49, "40-49"), (50, 99, "50+")]
CUR = 2026  # season in progress


def reg(d):
    return d[d.season_type == "REG"]


def fg_table(d):
    f = reg(d)[reg(d).field_goal_attempt == 1].copy()
    f["made"] = (f.field_goal_result == "made").astype(int)
    f["bucket"] = pd.cut(f.kick_distance, [b[0] - 0.5 for b in BUCKETS] + [99.5],
                         labels=[b[2] for b in BUCKETS])
    return f


def xp_table(d):
    x = reg(d)[reg(d).extra_point_attempt == 1].copy()
    x["made"] = (x.extra_point_result == "good").astype(int)
    return x


def team_games(d):
    g = reg(d).groupby("season").game_id.nunique()
    return g * 2


# ---------------- Q1 reliability over time
def q1(d):
    f, x = fg_table(d), xp_table(d)
    tg = team_games(d)
    teams = reg(d).groupby("season").posteam.nunique()
    by = f.groupby("season").agg(att=("made", "size"), made=("made", "sum"))
    by["pct"] = by.made / by.att
    for lo, hi, lab in BUCKETS:
        s = f[f.bucket == lab].groupby("season").made.agg(["size", "sum"])
        by[f"att_{lab}"] = s["size"]
        by[f"pct_{lab}"] = s["sum"] / s["size"]
    by["att50_per_team_season"] = by["att_50+"] / teams
    # per team-game x 17 (or 16 before 2021) puts a part season on the same footing
    games_per_team = np.where(by.index >= 2021, 17, 16)
    by["att50_per_team_full_season_pace"] = by["att_50+"] / tg * games_per_team
    by["mean_dist"] = f.groupby("season").kick_distance.mean()
    xs = x.groupby("season").made.agg(["size", "sum"])
    by["xp_att"], by["xp_pct"] = xs["size"], xs["sum"] / xs["size"]
    by["xp_per_team_game"] = xs["size"] / tg
    two = reg(d)[reg(d).two_point_attempt == 1].groupby("season").size()
    by["two_pt_att"] = two
    pre = x[x.season.between(2005, 2014)]
    post = x[x.season.between(2015, 2025)]
    rule = {
        "xp_pct_2005_2014": pre.made.mean(), "xp_pct_2015_2025": post.made.mean(),
        "xp_pct_2014": x[x.season == 2014].made.mean(),
        "xp_pct_2015": x[x.season == 2015].made.mean(),
        "xp_pct_cur": x[x.season == CUR].made.mean(),
        "xp_misses_per_season_2005_2014": (1 - pre.made).sum() / 10,
        "xp_misses_per_season_2015_2025": (1 - post.made).sum() / 11,
    }
    return by.reset_index(), rule


def last_complete_week(d):
    """The last week of CUR whose every scheduled game is in the play-by-play."""
    g = pd.read_parquet(os.path.join(CACHE, "schedules__games.parquet"))
    g = g[(g.season == CUR) & (g.game_type == "REG")]
    played = set(reg(d)[reg(d).season == CUR].game_id)
    done = g.groupby("week").game_id.apply(lambda ids: set(ids) <= played)
    return int(done[done].index.max())


# ---------------- Q2 this season at the same week
def q2(d):
    """Expected misses use one reference curve: all FGAs of the five prior full seasons."""
    f, x = fg_table(d), xp_table(d)
    ref = f[f.season.between(CUR - 5, CUR - 1)]
    b = logit_fit(ref.kick_distance.values.astype(float), ref.made.values.astype(float))
    f["p_make"] = logit_eval(b, f.kick_distance)
    cur_week = last_complete_week(d)
    rows = []
    cur_week = last_complete_week(d)
    for wk in sorted({7, cur_week}):
        for s in range(CUR - 5, CUR + 1):
            ff = f[(f.season == s) & (f.week <= wk)]
            xx = x[(x.season == s) & (x.week <= wk)]
            rows.append(dict(through_week=wk, season=s,
                             fg_att=len(ff), fg_miss=int((1 - ff.made).sum()),
                             fg_miss_rate=float(1 - ff.made.mean()),
                             xp_att=len(xx), xp_miss=int((1 - xx.made).sum()),
                             xp_miss_rate=float(1 - xx.made.mean()),
                             kicks=len(ff) + len(xx),
                             all_miss=int((1 - ff.made).sum() + (1 - xx.made).sum()),
                             all_miss_rate=float(((1 - ff.made).sum() + (1 - xx.made).sum())
                                                 / (len(ff) + len(xx))),
                             fg_mean_dist=float(ff.kick_distance.mean()),
                             fg_miss_over_expected=float((1 - ff.made).sum() - (1 - ff.p_make).sum()),
                             fg_att_50=int((ff.kick_distance >= 50).sum()),
                             fg_miss_rate_50=float(1 - ff[ff.kick_distance >= 50].made.mean()),
                             fg_miss_rate_u50=float(1 - ff[ff.kick_distance < 50].made.mean())))
    return pd.DataFrame(rows), cur_week


# ---------------- distance-expected make probability (per season logistic, used in Q3/Q4/Q6)
def logit_fit(dist, made):
    X = np.column_stack([np.ones(len(dist)), dist, dist ** 2])
    b = np.zeros(3)
    for _ in range(25):
        p = 1 / (1 + np.exp(-X @ b))
        W = p * (1 - p)
        b += np.linalg.solve(X.T @ (X * W[:, None]) + 1e-6 * np.eye(3), X.T @ (made - p))
    return b


def logit_eval(b, dist):
    dist = np.asarray(dist, dtype=float)
    return 1 / (1 + np.exp(-(b[0] + b[1] * dist + b[2] * dist ** 2)))


def fg_fixed_mix(f):
    """FG% each season had it faced the pooled 1999-2025 distance mix (per-season logistic)."""
    pool = f[f.season <= 2025].kick_distance.values
    return pd.Series({s: float(logit_eval(logit_fit(g.kick_distance.values.astype(float),
                                                     g.made.values.astype(float)), pool).mean())
                      for s, g in f.groupby("season")})


def add_p_make(f):
    """P(make | distance, season) from a logistic fit per 3-season window (numpy IRLS)."""
    f = f.copy()
    f["p_make"] = np.nan
    for s in sorted(f.season.unique()):
        w = f[f.season.between(s - 1, s + 1)]
        X = np.column_stack([np.ones(len(w)), w.kick_distance, w.kick_distance ** 2])
        y = w.made.values.astype(float)
        b = np.zeros(3)
        for _ in range(25):
            p = 1 / (1 + np.exp(-X @ b))
            W = p * (1 - p)
            b += np.linalg.solve(X.T @ (X * W[:, None]) + 1e-6 * np.eye(3), X.T @ (y - p))
        m = f.season == s
        Xs = np.column_stack([np.ones(m.sum()), f.loc[m, "kick_distance"],
                              f.loc[m, "kick_distance"] ** 2])
        f.loc[m, "p_make"] = 1 / (1 + np.exp(-Xs @ b))
    return f


# ---------------- Q3 ages (C2451)
def birthdates():
    p = pd.read_parquet(os.path.join(CACHE, "players__players.parquet"))
    return p.set_index("gsis_id").birth_date.dropna().pipe(pd.to_datetime, errors="coerce")


def age_at(season, bd):
    return (pd.Timestamp(f"{season}-09-01") - bd).dt.days / 365.25


def q3(d):
    bd = birthdates()
    f, x = fg_table(d), xp_table(d)
    k = pd.concat([f[["season", "posteam", "kicker_player_id"]],
                   x[["season", "posteam", "kicker_player_id"]]])
    kp = (k.groupby(["season", "posteam", "kicker_player_id"]).size().rename("n").reset_index()
          .sort_values("n").groupby(["season", "posteam"]).tail(1))
    kp["role"] = "K"
    kp = kp.rename(columns={"kicker_player_id": "id"})
    pu = reg(d)[reg(d).play_type == "punt"]
    pp = (pu.groupby(["season", "posteam", "punter_player_id"]).size().rename("n").reset_index()
          .sort_values("n").groupby(["season", "posteam"]).tail(1))
    pp["role"] = "P"
    pp = pp.rename(columns={"punter_player_id": "id"})
    ls = []
    for y in range(2005, CUR + 1):
        r = pd.read_parquet(os.path.join(CACHE, f"rosters__roster_{y}.parquet"))
        r = r[(r.position == "LS")]
        if "status" in r:
            r = r[r.status.isin(["ACT", "Active"]) | r.status.isna()] if (
                r.status.isin(["ACT", "Active"]).any()) else r
        g = (r.groupby(["team", "gsis_id"]).size().rename("n").reset_index()
             .sort_values("n").groupby("team").tail(1))
        g["season"] = y
        ls.append(g.rename(columns={"team": "posteam", "gsis_id": "id"}))
    lp = pd.concat(ls)
    lp["role"] = "LS"
    allp = pd.concat([kp, pp, lp], ignore_index=True)
    allp["birth"] = allp.id.map(bd)
    allp["age"] = age_at(allp.season, allp.birth) if False else [
        (pd.Timestamp(f"{s}-09-01") - b).days / 365.25 if pd.notna(b) else np.nan
        for s, b in zip(allp.season, allp.birth)]
    summ = (allp.groupby(["season", "role"]).age
            .agg(["mean", "median", "count", lambda a: (a >= 35).mean()]).reset_index())
    summ.columns = ["season", "role", "mean", "median", "n", "share_35plus"]
    # age vs accuracy: kicker-seasons with >=15 FGA, FG% over distance-expected
    fe = add_p_make(f)
    ks = (fe.groupby(["season", "kicker_player_id"])
          .agg(att=("made", "size"), made=("made", "sum"), exp=("p_make", "sum")).reset_index())
    ks = ks[ks.att >= 15]
    ks["birth"] = ks.kicker_player_id.map(bd)
    ks["age"] = [(pd.Timestamp(f"{s}-09-01") - b).days / 365.25 if pd.notna(b) else np.nan
                 for s, b in zip(ks.season, ks.birth)]
    ks["fgoe_per_att"] = (ks.made - ks.exp) / ks.att
    ks["age_band"] = pd.cut(ks.age, [0, 25, 28, 31, 34, 37, 50],
                            labels=["<25", "25-27", "28-30", "31-33", "34-36", "37+"], right=False)
    band = (ks.groupby("age_band", observed=True)
            .apply(lambda g: pd.Series({"kicker_seasons": len(g), "att": g.att.sum(),
                                        "fg_pct": g.made.sum() / g.att.sum(),
                                        "fgoe_per_100": 100 * (g.made.sum() - g.exp.sum())
                                        / g.att.sum()}), include_groups=False).reset_index())
    corr = float(ks[["age", "fgoe_per_att"]].dropna().corr().iloc[0, 1])
    return allp, summ, band, corr, ks


# ---------------- Q4 games lost to a missed kick (C2449)
def q4(d):
    r = reg(d)
    last = r.sort_values(["game_id", "play_id"]).groupby("game_id").tail(1)
    g = last[["game_id", "season", "home_team", "away_team", "home_score", "away_score"]].copy()
    g["margin"] = (g.home_score - g.away_score).abs()
    g["loser"] = np.where(g.home_score < g.away_score, g.home_team,
                          np.where(g.home_score > g.away_score, g.away_team, None))
    f = add_p_make(fg_table(d))
    x = xp_table(d)
    miss = pd.concat([
        f[f.made == 0][["game_id", "posteam", "kick_distance", "wpa", "wp", "p_make",
                        "field_goal_result"]].assign(pts=3, kind="FG"),
        x[x.made == 0][["game_id", "posteam", "kick_distance", "wpa", "wp", "season"]]
        .assign(pts=1, kind="XP", p_make=lambda a: a.season.map(x.groupby("season").made.mean()))
        .drop(columns="season")])
    m = miss.merge(g[["game_id", "loser", "margin", "season"]], on="game_id")
    ml = m[m.posteam == m.loser].copy()
    # WP swing of the kick (made minus missed): wp_before - wp_miss = p*(wp_make - wp_miss)
    ml["wp_swing"] = (-ml.wpa) / ml.p_make
    single = ml[ml.pts >= ml.margin]
    per_game = ml.groupby("game_id").agg(miss_pts=("pts", "sum"), swing=("wp_swing", "sum"),
                                         margin=("margin", "first"), season=("season", "first"))
    rule_a = single.game_id.unique()
    rule_b = per_game[per_game.miss_pts >= per_game.margin].index
    rule_wp = per_game[per_game.swing >= 0.5].index
    decided = g[g.loser.notna()]
    rows = []
    for s, gg in decided.groupby("season"):
        rows.append(dict(season=s, games=len(gg),
                         lost_single=int(gg.game_id.isin(rule_a).sum()),
                         lost_total=int(gg.game_id.isin(rule_b).sum()),
                         lost_wp=int(gg.game_id.isin(rule_wp).sum())))
    per = pd.DataFrame(rows)
    per["share_single"] = per.lost_single / per.games
    # the kicks: every qualifying missed kick under the single-kick rule
    kicks = single.copy()
    kicks["season"] = kicks.season.astype(int)
    # league-wide WP cost of all misses (expected wins lost), per season
    allm = miss.merge(g[["game_id", "season"]], on="game_id")
    allm["wp_swing"] = (-allm.wpa) / allm.p_make
    wins_lost = allm.groupby(["season", "kind"]).wp_swing.sum().unstack()
    close = decided.assign(one_score_3=lambda a: a.margin <= 3,
                           lt3=lambda a: a.margin < 3).groupby("season")[["one_score_3", "lt3"]].sum()
    ties = g[g.loser.isna()].groupby("season").size()
    return per, kicks, wins_lost, close, ties


# ---------------- Q5 dashboard (C2450)
def season_rates(d):
    r = reg(d)
    sc = r[r.play_type.isin(["pass", "run"]) | (r.play_type == "no_play")]
    pa = r[(r.pass_attempt == 1) & (r.sack == 0)]
    db = r[r.pass_attempt == 1]  # dropbacks incl. sacks
    ru = r[(r.rush_attempt == 1) & (r.qb_kneel == 0)]
    plays = r[r.play_type.isin(["pass", "run"])]
    third = r[(r.third_down_converted == 1) | (r.third_down_failed == 1)]
    drv = (r[r.fixed_drive.notna() & r.posteam.notna()]
           .groupby(["game_id", "fixed_drive"])
           .agg(posteam=("posteam", "first"), season=("season", "first"),
                res=("fixed_drive_result", "first"), in20=("drive_inside20", "max"),
                to=("interception", "sum"), fl=("fumble_lost", "sum")))
    drv = drv[~drv.res.isin(["End of half", "End of game"]) | True]
    rz = drv[drv.in20 == 1]
    f, x = fg_table(d), xp_table(d)
    pts = {"Touchdown": 7, "Field goal": 3}
    drv["pts"] = drv.res.map(pts).fillna(0)
    out = pd.DataFrame({
        "3rd-down conversion": third.groupby("season").third_down_converted.mean(),
        "Red-zone TD rate": rz.groupby("season").res.apply(lambda s: (s == "Touchdown").mean()),
        "Yards per pass att": pa.groupby("season").yards_gained.mean(),
        "Yards per rush": ru.groupby("season").yards_gained.mean(),
        "INT rate per att": pa.groupby("season").interception.mean(),
        "Fumbles lost per play": plays.groupby("season").fumble_lost.mean(),
        "Turnovers per drive": drv.groupby("season").apply(lambda a: (a.to + a.fl).clip(0, 1).mean()),
        "Points per drive": drv.groupby("season").pts.mean(),
        "Sack rate": db.groupby("season").sack.mean(),
        "Penalties per play": sc.groupby("season").penalty.mean(),
        "FG%": f.groupby("season").made.mean(),
        "FG% at fixed distance mix": fg_fixed_mix(f),
        "XP%": x.groupby("season").made.mean(),
    })
    # direction: +1 when higher is better for the offense / kicker
    sign = {"3rd-down conversion": 1, "Red-zone TD rate": 1, "Yards per pass att": 1,
            "Yards per rush": 1, "INT rate per att": -1, "Fumbles lost per play": -1,
            "Turnovers per drive": -1, "Points per drive": 1, "Sack rate": -1,
            "Penalties per play": -1, "FG%": 1, "FG% at fixed distance mix": 1, "XP%": 1}
    # failure rate per opportunity (distance from automatic) for the success/failure measures
    fail = {"3rd-down conversion": lambda v: 1 - v, "Red-zone TD rate": lambda v: 1 - v,
            "INT rate per att": lambda v: v, "Fumbles lost per play": lambda v: v,
            "Turnovers per drive": lambda v: v, "Sack rate": lambda v: v,
            "Penalties per play": lambda v: v, "FG%": lambda v: 1 - v,
            "FG% at fixed distance mix": lambda v: 1 - v, "XP%": lambda v: 1 - v}
    return out, sign, fail


def noise_sd(s):
    """C2450: season-to-season noise = SD of first differences / sqrt(2) (trend-robust)."""
    return float(np.std(np.diff(s.values), ddof=1) / np.sqrt(2))


def q5(d):
    rates, sign, fail = season_rates(d)
    res = []
    for start in (1999, 2001):
        for col in rates:
            s = rates[col].loc[start:2025]
            sd = noise_sd(s)
            a = s.loc[start:start + 2].mean()
            b = s.loc[2023:2025].mean()
            slope = np.polyfit(s.index, s.values, 1)[0]
            row = dict(start=start, measure=col, first3=a, last3=b,
                       improvement_sd=sign[col] * (b - a) / sd,
                       trend_sd_per_decade=sign[col] * slope * 10 / sd,
                       noise_sd=sd)
            if col in fail:
                fa, fb = fail[col](a), fail[col](b)
                row.update(fail_first=fa, fail_last=fb, fail_cut_pct=(fa - fb) / fa * 100)
            res.append(row)
    s = rates["XP%"].loc[2015:2025]
    sd = noise_sd(s)
    a, b = s.loc[2015:2017].mean(), s.loc[2023:2025].mean()
    res.append(dict(start=2015, measure="XP% (15-yard snap, 2015-17 vs 2023-25)", first3=a,
                    last3=b, improvement_sd=(b - a) / sd, noise_sd=sd,
                    trend_sd_per_decade=np.polyfit(s.index, s.values, 1)[0] * 10 / sd,
                    fail_first=1 - a, fail_last=1 - b, fail_cut_pct=(b - a) / (1 - a) * 100))
    dash = pd.DataFrame(res)
    for start in (1999, 2001):
        m = dash.start == start
        dash.loc[m, "rank"] = dash[m].improvement_sd.rank(ascending=False).astype(int)
    return rates, dash


# ---------------- Q6 expectation proxies
def q6(d):
    f = add_p_make(fg_table(d))
    miss = f[f.made == 0].copy()
    miss["wp_swing"] = (-miss.wpa) / miss.p_make
    lev = f.copy()
    lev["late_close"] = ((lev.game_seconds_remaining <= 300) & lev.wp.between(0.15, 0.85))
    by = pd.DataFrame({
        "mean_wp_swing_per_miss": miss.groupby("season").wp_swing.mean(),
        "median_wp_swing_per_miss": miss.groupby("season").wp_swing.median(),
        "share_fga_last5min_close": lev.groupby("season").late_close.mean(),
        "expected_miss_rate_given_distance": 1 - f.groupby("season").p_make.mean(),
    })
    # kicker replacement: a team's game kicker changes and the old one does not kick for it again
    k = pd.concat([f[["season", "week", "posteam", "kicker_player_id", "made"]],
                   xp_table(d)[["season", "week", "posteam", "kicker_player_id", "made"]]])
    gk = (k.groupby(["season", "posteam", "week", "kicker_player_id"])
          .agg(n=("made", "size"), miss=("made", lambda m: int((1 - m).sum()))).reset_index()
          .sort_values("n").groupby(["season", "posteam", "week"]).tail(1)
          .sort_values(["season", "posteam", "week"]))
    fgk = f.groupby(["season", "posteam", "kicker_player_id"])
    repl = []
    for (s, t), g in gk.groupby(["season", "posteam"]):
        ids = g.kicker_player_id.tolist()
        wk = g.week.tolist()
        for i in range(1, len(ids)):
            if ids[i] != ids[i - 1] and ids[i - 1] not in ids[i:]:
                old = ids[i - 1]
                ff = f[(f.season == s) & (f.posteam == t) & (f.kicker_player_id == old)
                       & (f.week < wk[i])]
                last2 = ff[ff.week >= wk[i - 1] - 1]
                repl.append(dict(season=s, team=t, week=wk[i], old=old,
                                 old_fg_att=len(ff), old_fg_pct=ff.made.mean() if len(ff) else np.nan,
                                 old_fgoe=(ff.made - ff.p_make).sum() if len(ff) else np.nan,
                                 old_misses_last_game=int(g.miss.iloc[i - 1])))
    rp = pd.DataFrame(repl)
    lg = f.groupby("season").made.mean()
    rp["old_fg_pct_vs_league"] = rp.old_fg_pct - rp.season.map(lg)
    rp["old_fgoe_per_att"] = rp.old_fgoe / rp.old_fg_att.where(rp.old_fg_att > 0)
    rp_by = rp.groupby("season").agg(changes=("team", "size"),
                                     median_fg_pct_at_change=("old_fg_pct", "median"),
                                     mean_fgoe_at_change=("old_fgoe", "mean"),
                                     median_vs_league_at_change=("old_fg_pct_vs_league", "median"))
    by = by.join(rp_by)
    # era test: FG over expected per attempt of kickers at the time they were replaced
    v = rp[rp.old_fg_att >= 4][["season", "old_fgoe_per_att"]].dropna()
    early = v[v.season <= 2008].old_fgoe_per_att.values
    late = v[v.season >= 2017].old_fgoe_per_att.values
    obs = late.mean() - early.mean()
    rng = np.random.default_rng(2448)
    both = np.concatenate([early, late])
    perm = []
    for _ in range(20000):
        rng.shuffle(both)
        perm.append(both[len(early):].mean() - both[:len(early)].mean())
    test = dict(n_early=len(early), n_late=len(late), early_mean=early.mean(),
                late_mean=late.mean(), diff=obs,
                p_one_sided=float((np.array(perm) >= obs).mean()))
    return by.reset_index(), rp, test


# ---------------- Q7 fact-check helpers
def q7(d, q1t, q4close):
    r = reg(d)
    tg = team_games(d)
    games = tg / 2
    to = (r.interception.fillna(0) + r.fumble_lost.fillna(0))
    to_pg = r.assign(to=to).groupby("season").to.sum() / games
    fl_pg_team = r.groupby("season").fumble_lost.sum() / tg
    xpmiss = q1t.set_index("season").eval("xp_att * (1 - xp_pct)")
    return dict(
        fg_pct=q1t.set_index("season").pct.round(4).to_dict(),
        att50_per_team=q1t.set_index("season").att50_per_team_season.round(2).to_dict(),
        att50_pace=q1t.set_index("season").att50_per_team_full_season_pace.round(2).to_dict(),
        turnovers_per_game_both_teams=to_pg.round(2).to_dict(),
        turnovers_per_team_game=(to_pg / 2).round(2).to_dict(),
        fumbles_lost_per_team_game=fl_pg_team.round(2).to_dict(),
        fumbles_lost_per_game_both=(fl_pg_team * 2).round(2).to_dict(),
        xp_misses=xpmiss.round(0).astype(int).to_dict(),
        games_margin_lt3=q4close.lt3.astype(int).to_dict(),
        games_margin_le3=q4close.one_score_3.astype(int).to_dict(),
    )


def claims(d):
    """Numbers the call quoted that the essay's corrections show: Butker's 2026 splits by distance."""
    f = fg_table(d)
    b = f[(f.season == CUR) & f.kicker_player_name.str.contains("Butker", na=False)]
    near, far = b[b.kick_distance <= 49], b[b.kick_distance >= 50]
    return dict(butker=dict(att=len(b), made=int(b.made.sum()), le49_att=len(near),
                            le49_made=int(near.made.sum()), p50_att=len(far),
                            p50_made=int(far.made.sum())))


def jsonable(o):
    if isinstance(o, pd.DataFrame):
        return json.loads(o.to_json(orient="records", double_precision=4))
    if isinstance(o, dict):
        return {str(k): jsonable(v) for k, v in o.items()}
    if isinstance(o, (np.floating, np.integer)):
        return o.item()
    return o


def main():
    os.makedirs(OUT, exist_ok=True)
    d = load()
    q1t, rule = q1(d)
    q2t, cur_week = q2(d)
    allp, ages, band, corr, ks = q3(d)
    per, kicks, wins_lost, close, ties = q4(d)
    rates, dash = q5(d)
    q6t, repl, repl_test = q6(d)
    fc = q7(d, q1t, close)
    kd = kicks[kicks.kind == "FG"].kick_distance
    res = dict(
        cur_season=CUR, cur_week=cur_week,
        q1=q1t, xp_rule=rule, q2=q2t,
        q3_ages=ages, q3_age_band=band, q3_age_fgoe_corr=corr,
        q4_per_season=per, q4_kick_distance=dict(
            n_fg=int(len(kd)), n_xp=int((kicks.kind == "XP").sum()),
            median=float(kd.median()), mean=float(kd.mean()),
            hist={f"{a}-{a + 4}": int(((kd >= a) & (kd <= a + 4)).sum()) for a in range(15, 70, 5)},
            under_40_share=float((kd < 40).mean())),
        q4_kick_distance_recent=dict(
            median=float(kicks[(kicks.kind == "FG") & (kicks.season >= 2021)].kick_distance.median()),
            mean=float(kicks[(kicks.kind == "FG") & (kicks.season >= 2021)].kick_distance.mean())),
        q4_expected_wins_lost=wins_lost.reset_index(), q4_ties=ties.to_dict(),
        q5_rates=rates.rename_axis("season").reset_index(), q5_dashboard=dash,
        q6=q6t, q6_replacements=len(repl), q6_replacement_test=repl_test, fact=fc,
        claims=claims(d),
    )
    with open(os.path.join(OUT, "findings.json"), "w") as fh:
        json.dump(jsonable(res), fh, indent=1, sort_keys=True)
    kicks.to_csv(os.path.join(OUT, "lost_game_kicks.csv"), index=False)
    allp.to_csv(os.path.join(OUT, "specialist_ages.csv"), index=False)
    ks.to_csv(os.path.join(OUT, "kicker_seasons.csv"), index=False)
    repl.to_csv(os.path.join(OUT, "kicker_changes.csv"), index=False)
    print("ok", OUT)


if __name__ == "__main__":
    main()
