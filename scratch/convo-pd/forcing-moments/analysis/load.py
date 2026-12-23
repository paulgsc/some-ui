# Load nflverse play-by-play 2019-2026 (2026 through week 12) with the columns the analysis needs.
import pandas as pd, numpy as np, glob
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
COLS=['game_id','season','week','season_type','home_team','away_team','posteam','defteam','posteam_type','qtr','down','ydstogo','yardline_100',
 'game_seconds_remaining','half_seconds_remaining','game_half','score_differential','posteam_score','defteam_score','posteam_timeouts_remaining','defteam_timeouts_remaining',
 'play_type','fourth_down_converted','fourth_down_failed','field_goal_result','kick_distance','touchback','punt_blocked','epa','wp','vegas_wp','spread_line','total_line',
 'result','home_score','away_score','drive','fixed_drive','fixed_drive_result','drive_play_count','drive_time_of_possession','drive_game_clock_start','drive_game_clock_end',
 'drive_start_yard_line','drive_end_transition','drive_start_transition','interception','fumble_lost','penalty','penalty_team','penalty_yards','sack','yards_gained','success',
 'timeout','timeout_team','touchdown','td_team','extra_point_result','two_point_conv_result','desc','play_id','home_opening_kickoff','first_down','qb_kneel','qb_spike']
frames=[]
for f in sorted(glob.glob(f'{S}/fm/pbp/pbp_*.csv.gz'))+[f'{S}/nfl/pbp2026.csv.gz']:
    d=pd.read_csv(f,usecols=lambda c:c in COLS,low_memory=False)
    frames.append(d)
d=pd.concat(frames,ignore_index=True)
d=d[d.season_type.isin(['REG','POST'])]
d=d.drop_duplicates(['game_id','play_id'])
d.to_parquet(f'{S}/fm/an/pbp.parquet') if False else None
d.to_pickle(f'{S}/fm/an/pbp.pkl')
print(d.shape, d.season.value_counts().sort_index().to_dict(), 'week max 2026', d[d.season==2026].week.max())
