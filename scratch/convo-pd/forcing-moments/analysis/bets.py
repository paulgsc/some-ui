import pandas as pd, numpy as np
from math import erf, sqrt
dr=pd.read_pickle('drives.pkl').sort_values(['game_id','fixed_drive'])
d=pd.read_pickle('pbp.pkl')
def wilson(k,n,z=1.96):
    if n==0: return (np.nan,np.nan)
    p=k/n; c=(p+z*z/(2*n))/(1+z*z/n); h=z*sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n); return (round(c-h,3),round(c+h,3))
print('===== BET: overtime, the team that knows the target =====')
ot=dr[dr.half=='Overtime'].copy()
games=ot.groupby('game_id')
rows=[]
for gid,x in games:
    x=x.sort_values('fixed_drive'); first=x.iloc[0].posteam; season=x.iloc[0].season; stype=x.iloc[0].stype
    res=x.iloc[0].result; home=x.iloc[0].home
    winner=None if res==0 else (home if res>0 else (x.iloc[0].away))
    both=x.posteam.nunique()>=2
    rows.append(dict(gid=gid,season=season,stype=stype,first=first,winner=winner,both=both,tie=res==0))
o=pd.DataFrame(rows)
o['rule']=np.where(((o.season>=2025)&(o.stype=='REG'))|((o.season>=2022)&(o.stype=='POST')),'both teams possess','old (sudden death after a first-drive TD)')
for rule,x in o.groupby('rule'):
    dec=x[~x.tie]; k=(dec.winner!=dec['first']).sum(); n=len(dec)
    print(f'  {rule}: games {len(x)}, ties {int(x.tie.sum())}; second-possession team won {k}/{n} = {k/max(n,1):.3f}  95% CI {wilson(k,n)}')
print('===== BET: flagging. Leader up 1-8 in the 4th, the trailing team scores a TD: long drive vs quick =====')
q=dr[(dr.half=='Half2')&(dr.t0<=900)&(dr.margin0<0)&(dr.margin0>=-8)&(dr.res=='Touchdown')].copy()  # posteam is trailing
q['leader_won']=1-q.won
q['tb']=pd.cut(q.t0,[0,300,600,900]); q['long']=q.dur>=q.groupby('tb',observed=True).dur.transform('median')
print(q.groupby(['tb','long'],observed=True).leader_won.agg(['mean','size']).round(3))
q['t_end']=q.t1; q['eb']=pd.cut(q.t_end,[0,120,240,420,900])
print('  by time left when the TD drive ended (leader win rate):'); print(q.groupby('eb',observed=True).leader_won.agg(['mean','size']).round(3))
print('===== BET: the double possession at halftime =====')
h=dr[dr.half.isin(['Half1','Half2'])]
last1=h[h.half=='Half1'].groupby('game_id').tail(1)[['game_id','posteam','pts','dur','t1']].rename(columns={'posteam':'team','pts':'pts_last','dur':'dur_last'})
first2=h[h.half=='Half2'].groupby('game_id').head(1)[['game_id','posteam','pts']].rename(columns={'posteam':'team2','pts':'pts_open'})
hh=last1.merge(first2,on='game_id')
gi=dr.groupby('game_id').agg(home=('home','first'),away=('away','first'),hok=('hok','first'),result=('result','first'),spread=('spread','first')).reset_index()
hh=hh.merge(gi,on='game_id')
hh['double']=hh.team==hh.team2
hh['deferred_team']=np.where(hh.hok==1,hh.away,hh.home)    # the team that didn't take the opening kickoff gets the second half
hh['double_by_deferrer']=hh.double&(hh.team==hh.deferred_team)
print(f'  games {len(hh)}; a double possession happened in {hh.double.mean():.3f} of them; by the deferring team {hh.double_by_deferrer.mean():.3f}')
dd=hh[hh.double].copy(); dd['is_home']=dd.team==dd.home
dd['won']=np.where(dd.result==0,np.nan,np.where(dd.is_home,dd.result>0,dd.result<0).astype(float))
dd['exp']=np.where(dd.is_home,dd.spread,-dd.spread)   # points expected for the team, from the spread
dd['both_scored']=(dd.pts_last>0)&(dd.pts_open>0); dd['pts2']=dd.pts_last+dd.pts_open
from scipy.stats import norm
dd['p_spread']=norm.cdf(dd.exp/13.5)
for lab,s in [('both drives scored',dd.both_scored),('one scored',(dd.pts2>0)&~dd.both_scored),('neither',dd.pts2==0)]:
    x=dd[s]; print(f'  {lab}: n={len(x)}, won {x.won.mean():.3f} vs expected from the spread {x.p_spread.mean():.3f}  (+{x.won.mean()-x.p_spread.mean():.3f})')
# who plans for it: among deferring teams, how often do they get the last first-half drive vs chance
print(f'  the deferring team had the last drive of the first half in {(hh.team==hh.deferred_team).mean():.3f} of games')
print('===== BET: points that cross a possession threshold =====')
f=pd.read_pickle('fourth.pkl')
late=f[(f.qtr==4)&(f.score_differential>0)&f.wp_fg.notna()&(f.yardline_100<=35)].copy()
late['crosses']=late.score_differential.between(6,8)    # +3 makes it a two-score game (9-11)
late['nocross']=late.score_differential.between(1,5)|late.score_differential.between(9,13)
late['fg_gain']=late.wp_fg-np.maximum(late.wp_go,late.wp_punt)
for lab,s in [('crosses (up 6-8 -> 9-11)',late.crosses),('does not cross',late.nocross)]:
    x=late[s]; print(f'  {lab}: n={len(x)}, kicked {x.choice.eq("fg").mean():.3f}, model value of a made FG over 0 (wp_make - wp_now proxy) {(x.w_make-x.wp_best).mean():+.3f}')
print('===== BET: a long scoring drive is worth more than a quick one =====')
s=dr[(dr.res=='Touchdown')&dr.wp0.notna()&dr.half.isin(['Half1','Half2'])].copy()
s['db']=pd.qcut(s.dur,4,labels=['quickest','quick','long','longest'])
s['resid']=s.won-s.wp0
print(s.groupby('db',observed=True).agg(n=('won','size'),won=('won','mean'),wp_at_start=('wp0','mean'),beat_expectation=('resid','mean')).round(3))
print('  leading at the start of the drive:'); print(s[s.margin0>0].groupby('db',observed=True).resid.agg(['mean','size']).round(3))
