# A scratch run of the jersey-number draft on LAST season: the board from 2024, the scores from 2025 weeks 1-12.
import pandas as pd, numpy as np, random, json, sys
sys.path.insert(0,'/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/jn')
from credit import credits, under
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
VALID=list(range(100))     # 0 to 99; the NFL allows 0 since 2023, never 00
ROUNDS=int(sys.argv[1]) if len(sys.argv)>1 else 10; SEED=7
prior,prior_off=credits(2024); cur,cur_off=credits(2025,1,12)
out={'rounds':ROUNDS}
for name,C,off in (('2024 full',prior,prior_off),('2025 wk1-12',cur,cur_off)):
    print(f'{name}: official {off}; scorer-rule total {under(C,"scorer").pts.sum():.0f}; both {under(C,"both").pts.sum():.0f}; split {under(C,"split").pts.sum():.0f}; no number {C[C.num.isna()].pts.sum()}')
def board(rule):
    b=under(prior,rule).groupby('num').pts.sum().reindex(VALID,fill_value=0)
    return sorted(VALID,key=lambda n:(-b[n],n)), b      # ties broken by the lower number: a rule the scratch shows we need
# three scratch managers: the board's autodraft, a theme drafter (odd numbers only, by board), and a seeded random drafter (stand-in for gut picks)
def draft(rule):
    order,b=board(rule); rng=random.Random(SEED); mgr=['AUTO','ODDS','GUT']; rng.shuffle(mgr)
    avail=list(VALID); teams={m:[] for m in mgr}; log=[]
    for r in range(ROUNDS):
        seq=mgr if r%2==0 else mgr[::-1]
        for i,m in enumerate(seq):
            if m=='AUTO': pick=next(n for n in order if n in avail)
            elif m=='ODDS': pick=next((n for n in order if n in avail and n%2==1), None) or next(n for n in order if n in avail)
            else: pick=rng.choice(avail)
            avail.remove(pick); teams[m].append(pick); log.append((r+1,len(log)+1,m,pick,len(avail)))
    return mgr,teams,log,avail,b
for rule in ('scorer','both','split'):
    mgr,teams,log,avail,b=draft(rule)
    x=under(cur,rule); wk=x.groupby(['week','num']).pts.sum().unstack(fill_value=0).reindex(columns=VALID,fill_value=0)
    tot={m:float(wk[teams[m]].sum().sum()) for m in mgr}
    weekly=pd.DataFrame({m:wk[teams[m]].sum(axis=1) for m in mgr})
    wins={m:int((weekly.idxmax(axis=1)==m).sum()) for m in mgr}; ties=int((weekly.max(axis=1).values[:,None]==weekly.values).sum(axis=1).__gt__(1).sum())
    undrafted=float(wk[avail].sum().sum())
    print(f'\nRULE {rule}: order {mgr}')
    if rule=='scorer':
        for l in log[:9]: print('  round %d pick %d %s takes %d (%d left)'%l)
        print('  ...'); print('  board top 15:',[(n,int(b[n])) for n in board(rule)[0][:15]])
    for m in mgr: print(f'  {m}: {sorted(teams[m])} -> {tot[m]:.0f} pts, top in {wins[m]} of 12 weeks')
    print(f'  weeks with a tie for top: {ties}; points scored by undrafted numbers: {undrafted:.0f} of {x.pts.sum():.0f}')
