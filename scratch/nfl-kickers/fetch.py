"""Fetch nflverse open data (rung-1 reach, C2448) into a local cache outside the repo.

Cache dir: $NFL_CACHE, else ~/.cache/nfl-kickers. Nothing fetched is committed.
"""
import os, sys, urllib.request

BASE = "https://github.com/nflverse/nflverse-data/releases/download/"
CACHE = os.environ.get("NFL_CACHE", os.path.expanduser("~/.cache/nfl-kickers"))
YEARS = range(1999, 2027)
FILES = ([f"pbp/play_by_play_{y}.parquet" for y in YEARS]
         + [f"rosters/roster_{y}.parquet" for y in YEARS]
         + ["players/players.parquet", "schedules/games.parquet"])


def main() -> None:
    os.makedirs(CACHE, exist_ok=True)
    for f in FILES:
        dst = os.path.join(CACHE, f.replace("/", "__"))
        if os.path.exists(dst) and os.path.getsize(dst) > 0:
            continue
        print("fetch", f, file=sys.stderr)
        urllib.request.urlretrieve(BASE + f, dst + ".part")
        os.replace(dst + ".part", dst)


if __name__ == "__main__":
    main()
