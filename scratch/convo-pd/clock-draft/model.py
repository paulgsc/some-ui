# The board: each clock second's projected points over weeks 1-12, from maximum-likelihood estimates on past seasons.
# A score event is one scoring play together with its try (a touchdown and its extra point land on the same second).
#   N    expected score events in weeks 1-12 of a season (the MLE of a Poisson mean: the average over past seasons)
#   p_s  the share of score events that land on second s (the MLE of a multinomial: count_s / total)
#   mu_s, sigma_s  the mean and standard deviation of an event's points at s (the MLE of a normal: the sample mean and the
#                  population standard deviation)
# Projection: E_s = N p_s mu_s. Its spread, from the compound Poisson: SD_s = sqrt(N p_s (sigma_s^2 + mu_s^2)).
import pandas as pd, numpy as np, json, sys
from scipy.stats import spearmanr
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
def events(season, w1=18):
    f=f'{S}/nfl/pbp2026.csv.gz' if season==2026 else f'{S}/fm/pbp/pbp_{season}.csv.gz'
    p=pd.read_csv(f,low_memory=False,usecols=['game_id','week','season_type','qtr','quarter_seconds_remaining','play_type','touchdown','field_goal_result','extra_point_result','two_point_conv_result','safety','defensive_two_point_conv','home_score','away_score','order_sequence'])
    p=p[(p.season_type=='REG')&(p.week<=w1)].sort_values(['game_id','order_sequence']).reset_index(drop=True)
    s=p[p.play_type.notna()].copy(); s['nxt']=s.groupby(['game_id','qtr']).quarter_seconds_remaining.shift(-1).fillna(0)
    E=[]
    for r in s.itertuples():
        g=(r.game_id,int(r.week),int(r.qtr))
        if r.touchdown==1: E.append((*g,r.nxt,6))
        if r.field_goal_result=='made': E.append((*g,r.nxt,3))
        if r.safety==1: E.append((*g,r.nxt,2))
        if r.extra_point_result=='good': E.append((*g,r.quarter_seconds_remaining,1))
        if r.two_point_conv_result=='success': E.append((*g,r.quarter_seconds_remaining,2))
        if r.defensive_two_point_conv==1: E.append((*g,r.quarter_seconds_remaining,2))
    E=pd.DataFrame(E,columns=['game','week','qtr','t','pts']); E['t']=E.t.astype(int); E['sec']=E.t%60
    ev=E.groupby(['game','week','qtr','t','sec'],as_index=False).pts.sum()     # a play and its try: one event
    g=p.groupby('game_id').agg(h=('home_score','first'),a=('away_score','first'))
    return ev, int(g.h.sum()+g.a.sum())
def fit(seasons):
    all_ev=pd.concat([events(y)[0].assign(season=y) for y in seasons])
    N=all_ev[all_ev.week<=12].groupby('season').size().mean()
    st=all_ev.groupby('sec').pts.agg(n='size',mu='mean',sigma=lambda x:x.std(ddof=0)).reindex(range(60))
    st['p']=st.n/st.n.sum(); st['E']=N*st.p*st.mu; st['SD']=np.sqrt(N*st.p*(st.sigma**2+st.mu**2))
    return st, N, len(all_ev)
if __name__=='__main__':
    train=list(range(2019,2025)); st,N,n=fit(train)
    ev,off=events(2025,12); act=ev.groupby('sec').pts.sum().reindex(range(60),fill_value=0)
    print(f'fit on {train[0]}-{train[-1]}: {n} score events; N (weeks 1-12) = {N:.0f}')
    print('test on 2025 weeks 1-12: official',off,'| on the clock',act.sum(),'| projected total',round(st.E.sum()))
    z=(act-st.E)/st.SD
    print(f'rank agreement rho={spearmanr(st.E,act)[0]:.2f} (without :00 {spearmanr(st.E.drop(0),act.drop(0))[0]:.2f}) | inside 1 SD {np.mean(abs(z)<1):.0%}, inside 2 SD {np.mean(abs(z)<2):.0%} (a calibrated model: about 68% and 95%)')
    print(st.sort_values('E',ascending=False).head(8).round(3).to_string())
    print('the 2025 actual for those:',act[st.sort_values('E',ascending=False).head(8).index].to_dict())
