# The numbers each card in the forcing-moments video draws (cut B). Recomputed from the analysis pickles.
import pandas as pd, numpy as np, json, sys
from scipy.stats import norm
A=sys.argv[1]; OUT=sys.argv[2]
dr=pd.read_pickle(f'{A}/drives.pkl').sort_values(['game_id','fixed_drive']).reset_index(drop=True)
C={}
# long: TD drives, beat expectation by drive length quartile, leaders vs others
s=dr[(dr.res=='Touchdown')&dr.wp0.notna()&dr.half.isin(['Half1','Half2'])].copy()
s['db']=pd.qcut(s.dur,4,labels=['QUICKEST','QUICK','LONG','LONGEST']); s['resid']=s.won-s.wp0
C['long']={'lead':[[k,round(float(v),4)] for k,v in s[s.margin0>0].groupby('db',observed=True).resid.mean().items()],
 'other':[[k,round(float(v),4)] for k,v in s[s.margin0<=0].groupby('db',observed=True).resid.mean().items()],
 'mins':[round(float(x)/60,1) for x in s.groupby('db',observed=True).dur.median()]}
# flag: trailing team's 4th-quarter TD while down 1-8; leader win rate by time left when it ended
q=dr[(dr.half=='Half2')&(dr.t0<=900)&(dr.margin0<0)&(dr.margin0>=-8)&(dr.res=='Touchdown')].copy(); q['lw']=1-q.won
q['eb']=pd.cut(q.t1,[0,120,240,420,900],labels=['UNDER 2:00','2:00-4:00','4:00-7:00','7:00+'])
C['flag']=[[k,round(float(v),4),int(n)] for (k,v),n in zip(q.groupby('eb',observed=True).lw.mean().items(),q.groupby('eb',observed=True).size())]
# disc
h=dr[dr.half.isin(['Half1','Half2'])&(dr.res!='End of half')]
ts=h.groupby(['season','posteam']).agg(mu=('pts','mean'),sd=('pts','std')); ts['steady']=ts.mu/ts.sd
gp=h.groupby(['game_id','posteam']).size().rename('poss').reset_index(); g2=gp.groupby('game_id').poss.mean().rename('poss_game')
G=dr.groupby('game_id').agg(season=('season','first'),home=('home','first'),away=('away','first'),result=('result','first'),spread=('spread','first')).join(g2).dropna()
G=G[G.result!=0].join(ts.steady.rename('sh'),on=['season','home']).join(ts.steady.rename('sa'),on=['season','away'])
G['hw']=G.sh>G.sa; G['w']=np.where(G.hw,G.result>0,G.result<0).astype(float); G['e']=norm.cdf(np.where(G.hw,G.spread,-G.spread)/13.5)
G['pb']=pd.qcut(G.poss_game,3,labels=['FEWEST DRIVES','MIDDLE','MOST DRIVES'])
C['disc']=[[k,round(float(x.w.mean()-x.e.mean()),4)] for k,x in G.groupby('pb',observed=True)]
C['disc_halves']=round(float(h.groupby(['game_id','posteam','half']).size().mean()),2)
# niners: 2026 drives per game, fewest six + SF, with points
tg=h.groupby(['season','game_id','posteam']).agg(poss=('pts','size'),pts=('pts','sum')).reset_index()
tm=tg.groupby(['season','posteam']).agg(poss=('poss','mean'),pts=('pts','mean')).reset_index()
t26=tm[tm.season==tm.season.max()].sort_values('poss')
C['niners']={'season':int(tm.season.max()),'fewest':[[r.posteam,round(r.poss,1),round(r.pts,1)] for r in t26.head(6).itertuples()],
 'sf':[float(round(t26[t26.posteam=='SF'].poss.iloc[0],1)),float(round(t26[t26.posteam=='SF'].pts.iloc[0],1))],
 'sf_rank':int(t26.poss.rank(method='min')[t26.posteam=='SF'].iloc[0]),'sf_pts_rank':int(t26.pts.rank(ascending=False,method='min')[t26.posteam=='SF'].iloc[0]),
 'league_poss':round(float(t26.poss.mean()),1),'league_pts':round(float(t26.pts.mean()),1)}
# clock
p=pd.read_pickle(f'{A}/pbp.pkl'); p=p[(p.game_half=='Half2')&p.posteam.notna()&p.score_differential.notna()]
home=p.posteam==p.home_team; p['won']=np.where(p.result==0,np.nan,np.where(home,p.result>0,p.result<0).astype(float))
two=p[(p.score_differential<=-9)&(p.score_differential>=-16)].sort_values('game_seconds_remaining').groupby(['game_id','posteam']).head(1)
two['tb']=pd.cut(two.game_seconds_remaining,[0,60,120,180,300,600,900],labels=['0-1','1-2','2-3','3-5','5-10','10-15'])
C['clock']=[[k,round(float(x.won.mean()),4),int(x.won.notna().sum()),int(x.won.sum())] for k,x in two.groupby('tb',observed=True)]
# catch: 4th downs where going gains 5-10 points; go rate by what the alternatives leave
f=pd.read_pickle(f'{A}/fourth.pkl'); alt=f[['wp_fg','wp_punt']].max(axis=1); edge=f.wp_go-alt
x=f[(edge>=0.05)&(edge<0.10)].copy(); x['alt']=pd.cut(alt[x.index],[-1,0.05,0.15,0.30,2],labels=['UNDER 5%','5-15%','15-30%','OVER 30%'])
C['catch']=[[k,round(float((y.choice=='go').mean()),4),int(len(y))] for k,y in x.groupby('alt',observed=True)]
json.dump(C,open(OUT,'w'),indent=1); print(json.dumps(C))
