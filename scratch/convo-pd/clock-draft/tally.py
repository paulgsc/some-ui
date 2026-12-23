# Every point of the 2026 regular season (weeks 1-12) credited to the jersey number of the player who scored it.
# The measure: a touchdown's 6 to the player who scored it (runner, receiver or returner; never the passer), a
# field goal's 3 and an extra point's 1 to the kicker, a two-point conversion's 2 to its runner or receiver,
# a safety's 2 to the defender credited with it. The number is read from the play's own text ("4-J.Love").
import pandas as pd, numpy as np, re, json, sys
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
p=pd.read_csv(f'{S}/nfl/pbp2026.csv.gz',low_memory=False)
p=p[(p.season_type=='REG')&(p.week<=12)]
def num(desc,name):
    if not isinstance(name,str) or not isinstance(desc,str): return None
    m=re.search(r'(\d{1,2})-'+re.escape(name)+r'\b',desc)
    return int(m.group(1)) if m else None
rows=[]; miss=[]
for r in p.itertuples():
    ev=[]
    if r.touchdown==1 and isinstance(r.td_player_name,str): ev.append(('TD',6,r.td_player_name,r.td_team))
    if r.field_goal_result=='made': ev.append(('FG',3,r.kicker_player_name,r.posteam))
    if r.extra_point_result=='good': ev.append(('XP',1,r.kicker_player_name,r.posteam))
    if r.two_point_conv_result=='success': ev.append(('2PT',2,r.rusher_player_name if isinstance(r.rusher_player_name,str) else r.receiver_player_name,r.posteam))
    if r.safety==1: ev.append(('SAF',2,r.safety_player_name,r.defteam))
    if r.defensive_two_point_conv==1: ev.append(('D2PT',2,None,r.defteam))
    for kind,pts,name,team in ev:
        n=num(r.desc,name)
        rec=dict(game=r.game_id,week=int(r.week),team=team,kind=kind,pts=pts,name=name,num=n,desc=r.desc)
        (rows if n is not None else miss).append(rec)
T=pd.DataFrame(rows); M=pd.DataFrame(miss)
# reconcile against the final scores
g=p.groupby('game_id').agg(h=('home_score','first'),a=('away_score','first'))
official=int(g.h.sum()+g.a.sum()); credited=int(T.pts.sum()); lost=int(M.pts.sum()) if len(M) else 0
print('official points',official,'| credited to a number',credited,'| scored but no number',lost,'| gap',official-credited-lost)
if len(M): print(M[['kind','pts','name','desc']].to_string()[:2000])
T.to_csv(f'{S}/jn/points.csv',index=False)
by=T.groupby('num').agg(pts=('pts','sum'),td=('kind',lambda k:(k=='TD').sum()),kick=('kind',lambda k:k.isin(['FG','XP']).sum()),players=('name','nunique')).reindex(range(100),fill_value=0)
by.to_csv(f'{S}/jn/by_number.csv')
print('numbers with points:',(by.pts>0).sum(),'of 100'); print(by.sort_values('pts',ascending=False).head(15).to_string())
print('zero:',list(by.index[by.pts==0]))
