import pandas as pd, numpy as np
from scipy.stats import norm
dr=pd.read_pickle('drives.pkl').sort_values(['game_id','fixed_drive']).reset_index(drop=True)
gi=dr.groupby('game_id').agg(home=('home','first'),result=('result','first'),spread=('spread','first'))
print('===== the double possession, against a fair baseline =====')
# the same team scoring on two of its drives in a row, with one opponent drive between that scored nothing
dr['nx_team']=dr.groupby('game_id').posteam.shift(-1); dr['nx_pts']=dr.groupby('game_id').pts.shift(-1); dr['nx_half']=dr.groupby('game_id').half.shift(-1)
dr['nx2_team']=dr.groupby('game_id').posteam.shift(-2); dr['nx2_pts']=dr.groupby('game_id').pts.shift(-2)
def outcome(x,team_col='posteam'):
    x=x.join(gi,on='game_id',rsuffix='_g'); ih=x[team_col]==x.home_g
    won=np.where(x.result_g==0,np.nan,np.where(ih,x.result_g>0,x.result_g<0).astype(float)); pe=norm.cdf(np.where(ih,x.spread_g,-x.spread_g)/13.5)
    return np.nanmean(won),np.mean(pe),len(x)
dbl=dr[(dr.half=='Half1')&(dr.nx_half=='Half2')&(dr.nx_team==dr.posteam)&(dr.pts>0)&(dr.nx_pts>0)]
base=dr[(dr.half!='Overtime')&(dr.nx_team!=dr.posteam)&(dr.nx_pts<=0)&(dr.nx2_team==dr.posteam)&(dr.pts>0)&(dr.nx2_pts>0)]
for lab,x in [('halftime double, both scored',dbl),('two scores with a scoreless opponent drive between',base)]:
    w,e,n=outcome(x); print(f'  {lab}: n={n}, won {w:.3f}, expected {e:.3f}, beat it by {w-e:+.3f}')
print('===== early field goal vs going for it (first half, field-goal range, the model says go) =====')
f=pd.read_pickle('fourth.pkl')
e=f[(f.qtr<=2)&(f.yardline_100<=35)&f.wp_fg.notna()&(f.best=='go')&(f.share_best==1)].copy()
e['won']=np.nan
home=e.posteam==e.home_team; e['won']=np.where(e.result==0,np.nan,np.where(home,e.result>0,e.result<0).astype(float))
for c in ('go','fg'):
    x=e[e.choice==c]; print(f'  chose {c}: n={len(x)}, won {x.won.mean():.3f}; the model expected {x.wp_chosen.mean():.3f} for that choice (realised minus expected {x.won.mean()-x.wp_chosen.mean():+.3f})')
print('===== discipline and short games =====')
h=dr[dr.half.isin(['Half1','Half2'])&(dr.res!='End of half')]
ts=h.groupby(['season','posteam']).agg(mu=('pts','mean'),sd=('pts','std'),to=('to','mean'),pen=('off_pen','mean'),neg=('neg','mean'),n=('pts','size'))
ts['steady']=ts.mu/ts.sd
gp=h.groupby(['game_id','posteam']).size().rename('poss').reset_index()
g2=gp.groupby('game_id').poss.mean().rename('poss_game')
G=dr.groupby('game_id').agg(season=('season','first'),home=('home','first'),away=('away','first'),result=('result','first'),spread=('spread','first')).join(g2).dropna()
G=G[G.result!=0]
G=G.join(ts.steady.rename('st_home'),on=['season','home']).join(ts.steady.rename('st_away'),on=['season','away'])
G['steadier_home']=G.st_home>G.st_away
G['steadier_won']=np.where(G.steadier_home,G.result>0,G.result<0).astype(float)
G['steadier_exp']=norm.cdf(np.where(G.steadier_home,G.spread,-G.spread)/13.5)
G['pb']=pd.qcut(G.poss_game,3,labels=['fewest drives','middle','most drives'])
print(G.groupby('pb',observed=True).agg(games=('steadier_won','size'),steadier_won=('steadier_won','mean'),spread_expected=('steadier_exp','mean')).assign(beat=lambda t:t.steadier_won-t.spread_expected).round(3))
print('  (steadiness = a team-season\'s mean points per drive / its sd; same-season, so it partly measures the result itself)')
print('===== the Niners: drives per game and points =====')
tg=h.groupby(['season','game_id','posteam']).agg(poss=('pts','size'),pts=('pts','sum')).reset_index()
tm=tg.groupby(['season','posteam']).agg(poss=('poss','mean'),pts=('pts','mean')).reset_index()
tm['poss_rank']=tm.groupby('season').poss.rank(method='min'); tm['pts_rank']=tm.groupby('season').pts.rank(ascending=False,method='min')
print(tm[tm.posteam=='SF'].round(2).to_string(index=False))
print(ts.loc[ts.index.get_level_values(1)=='SF',['mu','sd','steady','to','pen']].round(3))
print('  SF steadiness rank by season:',{s:int(ts.loc[s].steady.rank(ascending=False)['SF']) for s in ts.index.get_level_values(0).unique()})
print('===== the clock lock: trailing by two scores late, how often the trailing team still wins =====')
p=pd.read_pickle('pbp.pkl'); p=p[(p.game_half=='Half2')&p.posteam.notna()&p.score_differential.notna()]
home=p.posteam==p.home_team; p['won']=np.where(p.result==0,np.nan,np.where(home,p.result>0,p.result<0).astype(float))
two=p[(p.score_differential<=-9)&(p.score_differential>=-16)]
two=two.sort_values('game_seconds_remaining').groupby(['game_id','posteam']).head(1)   # the last snap the trailing team had while two scores down
two['tb']=pd.cut(two.game_seconds_remaining,[0,60,120,180,240,300,420,600,900])
print(two.groupby('tb',observed=True).won.agg(['mean','size']).round(3).rename(columns={'mean':'came back'}))
print('===== timeouts before the half: a defense with timeouts left, the opponent has the ball inside 2:00 =====')
end1=p[(p.game_half=='Half1')] if False else None
q=pd.read_pickle('pbp.pkl'); q=q[(q.game_half=='Half1')&q.posteam.notna()]
last=q.sort_values('half_seconds_remaining').groupby('game_id').head(1)    # the last snap of the first half
# drives that began with 2:00-4:00 left and ended in a punt: did the defense use its timeouts?
dd=dr[(dr.half=='Half1')&(dr.h0<=240)&(dr.h0>=120)&(dr.res=='Punt')].copy()
to_used=q[(q.timeout==1)].groupby(['game_id','timeout_team']).size().rename('n_to')
dd=dd.join(to_used,on=['game_id','defteam']); dd['n_to']=dd.n_to.fillna(0)
nx=dr[['game_id','fixed_drive','posteam','pts','half','h0']].copy(); nx['fixed_drive']=nx.fixed_drive-1
dd=dd.merge(nx.rename(columns={'posteam':'nx_team','pts':'nx_pts','half':'nx_half','h0':'nx_h0'}),on=['game_id','fixed_drive'],how='left')
dd=dd[dd.nx_half=='Half1']
dd['used_any']=dd.n_to>0
print(dd.groupby('used_any').agg(n=('nx_pts','size'),time_left_for_next_drive=('nx_h0','mean'),scored_before_half=('nx_pts',lambda s:(s>0).mean()),pts=('nx_pts','mean')).round(3))
