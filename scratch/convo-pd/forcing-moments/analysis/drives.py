# Drive-level table: who had the ball, when, how long, and what it ended in.
import pandas as pd, numpy as np
d=pd.read_pickle('pbp.pkl')
d=d[d.posteam.notna()&d.fixed_drive.notna()]
PTS={'Touchdown':7,'Field goal':3,'Opp touchdown':-7,'Safety':-2}
g=d.groupby(['game_id','fixed_drive'])
dr=g.agg(season=('season','first'),week=('week','first'),stype=('season_type','first'),posteam=('posteam','first'),defteam=('defteam','first'),
         home=('home_team','first'),away=('away_team','first'),half=('game_half','first'),t0=('game_seconds_remaining','max'),t1=('game_seconds_remaining','min'),
         h0=('half_seconds_remaining','max'),margin0=('score_differential','first'),res=('fixed_drive_result','first'),plays=('play_id','size'),
         start_tr=('drive_start_transition','first'),result=('result','first'),spread=('spread_line','first'),hok=('home_opening_kickoff','first'),
         wp0=('vegas_wp','first'),pen=('penalty_team',lambda s:0),).reset_index()
# offensive penalties, turnovers and sacks per drive (the parts of discipline)
d['off_pen']=((d.penalty==1)&(d.penalty_team==d.posteam)).astype(int)
d['to']=((d.interception==1)|(d.fumble_lost==1)).astype(int)
d['neg']=((d.yards_gained<0)&d.play_type.isin(['run','pass'])).astype(int)
x=d.groupby(['game_id','fixed_drive']).agg(off_pen=('off_pen','sum'),to=('to','sum'),sacks=('sack','sum'),neg=('neg','sum'))
dr=dr.merge(x,left_on=['game_id','fixed_drive'],right_index=True)
dr['pts']=dr.res.map(PTS).fillna(0)
dr['dur']=dr.t0-dr.t1
dr['is_home']=dr.posteam==dr.home
dr['won']=np.where(dr.result==0,np.nan,np.where(dr.is_home,dr.result>0,dr.result<0).astype(float))
dr['received_open']=np.where(dr.hok==1,dr.is_home,~dr.is_home)   # the team that received the opening kickoff
dr.to_pickle('drives.pkl'); print(dr.shape, dr.res.value_counts().head(8).to_dict())
