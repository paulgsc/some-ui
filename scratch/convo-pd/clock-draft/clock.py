# Points by the game clock: each score lands on the clock when it happened (the scoring summary's convention):
# the end of the scoring play, which is the clock on the next snap in that quarter (the extra point or the kickoff), or 0:00.
# An extra point or two-point try lands on its own snap's clock, which is the touchdown's.
import pandas as pd, numpy as np, sys
from scipy.stats import chisquare, spearmanr
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
def events(season,w1):
    p=pd.read_csv(f'{S}/fm/pbp/pbp_{season}.csv.gz',low_memory=False,usecols=['game_id','week','season_type','qtr','quarter_seconds_remaining','play_type','touchdown','field_goal_result','extra_point_result','two_point_conv_result','safety','defensive_two_point_conv','home_score','away_score','order_sequence'])
    p=p[(p.season_type=='REG')&(p.week<=w1)].sort_values(['game_id','order_sequence']).reset_index(drop=True)
    snaps=p[p.play_type.notna()].copy()
    snaps['nxt']=snaps.groupby(['game_id','qtr']).quarter_seconds_remaining.shift(-1).fillna(0)
    E=[]
    for r in snaps.itertuples():
        if r.touchdown==1: E.append((r.week,r.qtr,r.nxt,6,'TD'))
        if r.field_goal_result=='made': E.append((r.week,r.qtr,r.nxt,3,'FG'))
        if r.safety==1: E.append((r.week,r.qtr,r.nxt,2,'SAF'))
        if r.extra_point_result=='good': E.append((r.week,r.qtr,r.quarter_seconds_remaining,1,'XP'))
        if r.two_point_conv_result=='success': E.append((r.week,r.qtr,r.quarter_seconds_remaining,2,'2PT'))
        if r.defensive_two_point_conv==1: E.append((r.week,r.qtr,r.quarter_seconds_remaining,2,'D2PT'))
    E=pd.DataFrame(E,columns=['week','qtr','t','pts','kind']); E['t']=E.t.astype(int)
    g=p.groupby('game_id').agg(h=('home_score','first'),a=('away_score','first'))
    return E,int(g.h.sum()+g.a.sum())
READ={'seconds (0-59)':(lambda t:t%60,range(60)),'minute (0-15)':(lambda t:t//60,range(16)),'reading mm:ss as a number':(lambda t:(t//60)*100+t%60,[m*100+s for m in range(16) for s in range(60) if m*60+s<=900])}
prev,_=events(2024,18); cur,off=events(2025,12)
print('2025 wk1-12: official',off,'| on the clock',cur.pts.sum())
for name,(f,dom) in READ.items():
    a=prev.assign(n=prev.t.map(f)).groupby('n').pts.sum().reindex(dom,fill_value=0)
    b=cur.assign(n=cur.t.map(f)).groupby('n').pts.sum().reindex(dom,fill_value=0)
    chi=chisquare(b.values) if b.sum() else None
    rho=spearmanr(a.values,b.values)[0]
    print(f'\n{name}: {len(dom)} numbers | 2025 points per number: mean {b.mean():.1f}, max {b.max()} at {b.idxmax()}, zero for {(b==0).sum()} | spread vs even: chi2 p={chi.pvalue:.2g} | 2024 ranking predicts 2025: rho={rho:.2f}')
    print('   top 6:',[(int(k),int(v)) for k,v in b.sort_values(ascending=False).head(6).items()])
# within seconds: is :00 special? (end of quarter scores at 0:00)
z=cur[cur.t==0]; print('\nscores landing at exactly 0:00 (end of a quarter):',z.pts.sum(),'points', z.kind.value_counts().to_dict())
