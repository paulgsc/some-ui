# Every 4th down since 2019: the win probability of going, kicking and punting, how robust the best choice is, and what the team did.
import pandas as pd, numpy as np, pickle
from wp import feats
d=pd.read_pickle('pbp.pkl').sort_values(['game_id','play_id']).reset_index(drop=True)
m=pickle.load(open('wp_model.pkl','rb'))
WP=lambda rows: m.predict(feats(rows))
# ---- the rates, fitted from the data ----
att=d[(d.down==4)&d.play_type.isin(['pass','run'])&(d.qb_kneel!=1)&(d.qb_spike!=1)]
conv=(att.fourth_down_converted==1).astype(float)
k=att.ydstogo.clip(1,15)
p_conv_tab=conv.groupby(k).mean().reindex(range(1,16)).interpolate().rolling(3,center=True,min_periods=1).mean()
fg=d[d.play_type=='field_goal'].copy(); fg['dist']=fg.yardline_100+18; fg['made']=(fg.field_goal_result=='made').astype(float)
fg_tab=fg.groupby(fg.dist.clip(18,66)).made.mean().reindex(range(18,67)).interpolate().rolling(5,center=True,min_periods=1).mean()
# punts: where the opponent snaps next, by the punting spot
nxt=d[['game_id','posteam','yardline_100','game_seconds_remaining']].shift(-1)
pu=d[(d.play_type=='punt')&(nxt.game_id==d.game_id)&(nxt.posteam==d.defteam)].copy(); pu['opp_yl']=nxt.loc[pu.index,'yardline_100']
punt_tab=pu.groupby(pu.yardline_100.clip(30,99)).opp_yl.median().reindex(range(30,100)).interpolate().rolling(5,center=True,min_periods=1).mean()
# kickoffs: where the receiving team snaps first, by season (the kickoff rules changed in 2024)
ko=d[(d.play_type=='kickoff')&(nxt.game_id==d.game_id)].copy(); ko['opp_yl']=nxt.loc[ko.index,'yardline_100']
ko_tab=ko.groupby('season').opp_yl.median().to_dict()
print('4th-down conversion by distance:',{int(i):round(v,2) for i,v in p_conv_tab.items()})
print('FG make at 30/40/50/55 yd:',[round(fg_tab[x],2) for x in (30,40,50,55)],' kickoff start (own yardline_100) by season:',ko_tab)
# ---- the decisions ----
f4=d[(d.down==4)&d.play_type.isin(['pass','run','punt','field_goal'])&(d.qb_kneel!=1)&(d.qb_spike!=1)&d.posteam.notna()&(d.game_half!='Overtime')].copy()
f4['choice']=np.where(f4.play_type.isin(['pass','run']),'go',np.where(f4.play_type=='punt','punt','fg'))
def state(base, **kw):
    s=base.copy()
    for a,b in kw.items(): s[a]=b
    return s
def flip(b, yl, margin, dt=6):
    """the opponent's first down: swap sides"""
    o=b.copy(); o['posteam'],o['defteam']=b.defteam.values,b.posteam.values
    o['posteam_timeouts_remaining'],o['defteam_timeouts_remaining']=b.defteam_timeouts_remaining.values,b.posteam_timeouts_remaining.values
    o['score_differential']=-margin; o['down']=1; o['ydstogo']=10; o['yardline_100']=yl
    o['game_seconds_remaining']=(b.game_seconds_remaining-dt).clip(lower=0); o['half_seconds_remaining']=(b.half_seconds_remaining-dt).clip(lower=0)
    o['spread_line']=b.spread_line  # spread_line is from the home team's side; feats() turns it with posteam
    return o
b=f4.copy(); yl=b.yardline_100.values; sd=b.score_differential.values; ytg=b.ydstogo.values
td=ytg>=yl
succ=state(b,down=1,ydstogo=10,yardline_100=np.maximum(1,yl-ytg-1),game_seconds_remaining=(b.game_seconds_remaining-6).clip(lower=0),half_seconds_remaining=(b.half_seconds_remaining-6).clip(lower=0))
kyl=b.season.map(ko_tab).values
w_succ=np.where(td,1-WP(flip(b,kyl,sd+7)),WP(succ))
w_fail=1-WP(flip(b,100-yl,sd))
w_make=1-WP(flip(b,kyl,sd+3))
w_miss=1-WP(flip(b,np.minimum(80,100-(yl+7)),sd))
opp=punt_tab.reindex(np.clip(yl,30,99).astype(int)).values; opp=np.where(np.isnan(opp),80,opp)
w_punt=1-WP(flip(b,opp,sd,dt=10))
pc=p_conv_tab.reindex(np.clip(ytg,1,15).astype(int)).values; pm=fg_tab.reindex(np.clip(yl+18,18,66).astype(int)).values
pm=np.where(yl+18>66,0,pm)
f4['p_conv'],f4['p_make']=pc,pm
for a,v in [('w_succ',w_succ),('w_fail',w_fail),('w_make',w_make),('w_miss',w_miss),('w_punt',w_punt)]: f4[a]=v
def best(dc,dm):
    go=np.clip(pc+dc,0.01,0.99)*w_succ+(1-np.clip(pc+dc,0.01,0.99))*w_fail
    fgv=np.where(pm>0,np.clip(pm+dm,0,0.99)*w_make+(1-np.clip(pm+dm,0,0.99))*w_miss,-1)
    return go,fgv,w_punt
go,fgv,pt=best(0,0); f4['wp_go'],f4['wp_fg'],f4['wp_punt']=go,np.where(fgv<0,np.nan,fgv),pt
opts=np.vstack([go,fgv,pt]); names=np.array(['go','fg','punt'])
f4['best']=names[opts.argmax(0)]; f4['wp_best']=opts.max(0)
f4['wp_chosen']=np.select([f4.choice=='go',f4.choice=='fg'],[go,np.where(fgv<0,np.nan,fgv)],pt)
# robustness: the best choice across a grid of conversion and kick rates
votes=np.zeros((3,len(f4)))
for dc in (-0.10,-0.05,0,0.05,0.10):
    for dm in (-0.08,-0.04,0,0.04,0.08):
        g,fv,p=best(dc,dm); votes[np.vstack([g,fv,p]).argmax(0),np.arange(len(f4))]+=1
f4['share_best']=votes.max(0)/25; f4['robust_choice']=names[votes.argmax(0)]
alt_best=np.where(f4.best=='go',np.maximum(np.nan_to_num(f4.wp_fg,nan=-1),f4.wp_punt),go)
f4['wp_alt']=alt_best
# tree-forced: the best option is go, and kicking or punting leaves almost no path to winning
f4['cls']=np.where((f4.best=='go')&(np.maximum(np.nan_to_num(f4.wp_fg,nan=0),f4.wp_punt)<0.02)&(f4.share_best==1),'tree-forced',
          np.where(f4.share_best==1,'robust','ambiguous'))
f4['agree']=(f4.choice==f4.best)
f4['lead']=np.sign(f4.score_differential)
f4.to_pickle('fourth.pkl')
print('4th downs:',len(f4)); print(f4.groupby('cls').agg(n=('agree','size'),agree=('agree','mean'),go_rate=('choice',lambda s:(s=='go').mean())).round(3))
