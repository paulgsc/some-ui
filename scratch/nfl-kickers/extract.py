"""Build one compact play table from the cached nflverse pbp files (1999-2026)."""
import os
import pandas as pd
import pyarrow.parquet as pq

CACHE = os.environ.get("NFL_CACHE", os.path.expanduser("~/.cache/nfl-kickers"))
COLS = ["game_id", "season", "week", "season_type", "posteam", "defteam", "home_team",
        "away_team", "play_type", "play_id", "qtr", "down", "ydstogo", "yardline_100",
        "game_seconds_remaining", "field_goal_attempt", "field_goal_result", "kick_distance",
        "extra_point_attempt", "extra_point_result", "two_point_attempt", "kicker_player_id",
        "kicker_player_name", "punter_player_id", "wp", "wpa", "vegas_wp", "ep", "epa",
        "third_down_converted", "third_down_failed", "pass_attempt", "rush_attempt", "sack",
        "interception", "fumble_lost", "penalty", "penalty_team", "yards_gained", "fixed_drive",
        "fixed_drive_result", "drive_inside20", "touchdown", "td_team", "qb_kneel", "qb_spike",
        "play", "special_teams_play", "pass", "rush", "posteam_score", "defteam_score",
        "posteam_score_post", "defteam_score_post", "total_home_score", "total_away_score",
        "result", "home_score", "away_score", "desc"]


def load(path_out=None) -> pd.DataFrame:
    path_out = path_out or os.path.join(CACHE, "plays.parquet")
    if os.path.exists(path_out):
        return pd.read_parquet(path_out)
    parts = []
    for y in range(1999, 2027):
        t = pq.read_table(os.path.join(CACHE, f"pbp__play_by_play_{y}.parquet"))
        parts.append(t.select([c for c in COLS if c in t.column_names]).to_pandas())
    df = pd.concat(parts, ignore_index=True)
    df.to_parquet(path_out)
    return df


if __name__ == "__main__":
    d = load()
    print(d.shape, d.season.min(), d.season.max())
