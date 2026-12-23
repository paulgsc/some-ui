# A win-probability model of our own (LightGBM, monotone where football is), so any hypothetical state can be scored.
import pandas as pd, numpy as np, lightgbm as lgb, pickle, sys
d=pd.read_pickle('pbp.pkl')
d=d[d.posteam.notna()&d.down.notna()&d.yardline_100.notna()&d.game_seconds_remaining.notna()&d.score_differential.notna()].copy()
home=d.posteam==d.home_team
d['win']=np.where(d.result==0,np.nan,np.where(home,(d.result>0),(d.result<0)).astype(float))
d=d[d.win.notna()]
FEATS=['score_differential','game_seconds_remaining','half_seconds_remaining','half2','ot','down','ydstogo','yardline_100','pos_to','def_to','receive_2h','spread','diff_time']
def feats(x):
    f=pd.DataFrame(index=x.index)
    f['score_differential']=x.score_differential; f['game_seconds_remaining']=x.game_seconds_remaining; f['half_seconds_remaining']=x.half_seconds_remaining
    f['half2']=(x.game_half=='Half2').astype(int); f['ot']=(x.game_half=='Overtime').astype(int)
    f['down']=x.down; f['ydstogo']=x.ydstogo; f['yardline_100']=x.yardline_100
    f['pos_to']=x.posteam_timeouts_remaining; f['def_to']=x.defteam_timeouts_remaining
    hok=x.home_opening_kickoff==1; ishome=x.posteam==x.home_team
    f['receive_2h']=np.where((x.game_half=='Half1'),(ishome!=hok).astype(int),0)   # the team that didn't open with the ball gets the second half
    f['spread']=np.where(ishome,x.spread_line,-x.spread_line)
    f['diff_time']=x.score_differential*np.exp(4*(3600-x.game_seconds_remaining.clip(lower=0))/3600)
    return f
if __name__=='__main__':
    X=feats(d); y=d.win.values
    mono=[1,0,0,0,0,0,-1,-1,1,-1,1,1,1]
    params=dict(objective='binary',learning_rate=0.05,num_leaves=63,min_data_in_leaf=200,feature_fraction=0.9,bagging_fraction=0.8,bagging_freq=1,monotone_constraints=mono,verbose=-1,seed=7)
    tr=d.season!=2025; te=d.season==2025
    m=lgb.train(params,lgb.Dataset(X[tr],y[tr]),num_boost_round=900)
    p=m.predict(X[te]); yt=y[te]
    ll=-np.mean(yt*np.log(p+1e-9)+(1-yt)*np.log(1-p+1e-9)); br=np.mean((p-yt)**2)
    nf=d.loc[te,'wp'].values; ok=~np.isnan(nf); brn=np.mean((nf[ok]-yt[ok])**2)
    print(f'held-out 2025: log loss {ll:.4f}, Brier {br:.4f}  (nflverse wp Brier on the same plays {brn:.4f})')
    bins=np.linspace(0,1,11); idx=np.digitize(p,bins)-1
    print('calibration (predicted -> actual):',[(round(p[idx==i].mean(),2),round(yt[idx==i].mean(),2),int((idx==i).sum())) for i in range(10)])
    mfull=lgb.train(params,lgb.Dataset(X,y),num_boost_round=900)
    pickle.dump(mfull,open('wp_model.pkl','wb')); print('saved; plays',len(d))
