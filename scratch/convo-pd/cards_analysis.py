# The IP essay's cards, from the same definitions the narration's numbers came from.
# nflverse play-by-play + FTN charting, 2026 regular season (weeks 1-12).
import pandas as pd, numpy as np, json
f=pd.read_csv('ftn2026.csv',dtype={'read_thrown':str})
d=pd.read_csv('pbp2026.csv.gz',low_memory=False); d=d[(d.season_type=='REG')&d.posteam.notna()]
m=d.merge(f,left_on=['game_id','play_id'],right_on=['nflverse_game_id','nflverse_play_id'],how='left',suffixes=('','_ftn'))
out={'weeks':[int(d.week.min()),int(d.week.max())]}
top=lambda s,asc,n=5: [[k,round(float(v),4)] for k,v in s.sort_values(ascending=asc).head(n).items()]
# v1: deep share (air yards >= 20) and 20+ yard passes per attempt
pa=m[(m.pass_attempt==1)&(m.sack!=1)&m.cp.notna()&m.air_yards.notna()]
deep=pa.groupby('posteam').air_yards.apply(lambda s:(s>=20).mean()); ex=pa.groupby('posteam').yards_gained.apply(lambda s:(s>=20).mean())
out['v1']={'deep':top(deep,True),'deep_SF':round(float(deep['SF']),4),'deep_rank':int(deep.rank(method='min')['SF']),'expl':top(ex,False),'expl_SF':round(float(ex['SF']),4),'expl_rank':int(ex.rank(ascending=False,method='min')['SF'])}
# v2: pre-snap motion share of plays
pl=m[m.play_type.isin(['pass','run'])&m.epa.notna()]
mo=pl.groupby('posteam').is_motion.apply(lambda s:s.astype(float).mean())
out['v2']={'motion':top(mo,False),'SF':round(float(mo['SF']),4),'rank':int(mo.rank(ascending=False,method='min')['SF'])}
# v3/v5: per QB (>= 200 dropbacks): the tail (scramble or scramble drill) and EPA when thrown in structure
db=m[(m.qb_dropback==1)&m.epa.notna()].copy()
rt=db.read_thrown.fillna('0'); db['tail']=(db.qb_scramble==1)|(rt=='SD'); db['structure']=(db.pass_attempt==1)&(db.sack!=1)&~db['tail']
q=db.groupby('passer_player_name').agg(n=('epa','size'),tl=('tail','mean'),team=('posteam','first'))
q['epa_struct']=db[db.structure].groupby('passer_player_name').epa.mean(); q=q[q.n>=200]
out['qb']=[[i,r.team,round(float(r['tl']),4),round(float(r.epa_struct),4)] for i,r in q.iterrows()]
out['v3']={'purdy':round(float(q.loc['B.Purdy','tl']),4),'rank':int(q['tl'].rank(method='min')['B.Purdy']),'of':len(q),'stafford':round(float(q.loc['M.Stafford','tl']),4),'low':top(q['tl'],True)}
out['v5']={'top':top(q.epa_struct,False,6),'rank':int(q.epa_struct.rank(ascending=False,method='min')['B.Purdy'])}
# v4: offensive TDs from unattributable plays (scramble, scramble drill, off-script throw outside the pocket)
pl=pl.copy(); rt2=pl.read_thrown.fillna('0'); oop=pl.is_qb_out_of_pocket.fillna(False).astype(bool); pa_=pl.is_play_action.fillna(False).astype(bool)
pl['sl']=(pl.qb_scramble==1)|(rt2=='SD')|(oop&~pa_&(pl.pass_attempt==1)&(pl.sack!=1))
td=pl[pl.touchdown==1]; sh=td.groupby('posteam').sl.mean(); ct=td.groupby('posteam').sl.agg(['sum','size'])
out['v4']={'SF':[int(ct.loc['SF','sum']),int(ct.loc['SF','size'])],'share_SF':round(float(sh['SF']),4),'league':round(float(td.sl.mean()),4),'rank':int(sh.rank(method='min')['SF']),'rank_max':int(sh.rank(method='max')['SF']),'high':top(sh,False),'zero':int((sh==0).sum()),'teams':len(sh)}
# v6: target share; touches (targets + rushes) in 100-yard scrimmage games
tp=d[(d.pass_attempt==1)&d.receiver_player_id.notna()]; tg=tp.groupby(['posteam','receiver_player_name']).size(); share=tg/tg.groupby(level=0).transform('sum')
rec=tp.groupby(['posteam','game_id','receiver_player_name']).agg(tg=('play_id','size'),yds=('receiving_yards','sum')).reset_index().rename(columns={'receiver_player_name':'p'})
ru=d[(d.rush_attempt==1)&d.rusher_player_name.notna()].groupby(['posteam','game_id','rusher_player_name']).agg(ru=('play_id','size'),ryd=('rushing_yards','sum')).reset_index().rename(columns={'rusher_player_name':'p'})
pg=rec.merge(ru,on=['posteam','game_id','p'],how='outer').fillna(0); pg['touches']=pg.tg+pg.ru; pg['yds']=pg.yds+pg.ryd; big=pg[pg.yds>=100]
out['v6']={'top_SF':[[k,round(float(v),4)] for k,v in share.loc['SF'].sort_values(ascending=False).head(4).items()],'touches_SF':float(big[big.posteam=='SF'].touches.median()),'touches_league':float(big.touches.median()),'big_SF':int((big.posteam=='SF').sum())}
json.dump(out,open('ipcards.json','w'),indent=1)
for k in ['weeks','v1','v2','v3','v4','v5','v6']: print(k, out[k] if k=='weeks' else {a:b for a,b in out[k].items() if a not in ('low','high','top','motion','deep','expl')})
