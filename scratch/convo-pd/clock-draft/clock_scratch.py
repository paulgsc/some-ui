# Scratch: 20-round snake draft of the 60 clock seconds on the 2019-2024 board, scored on 2025 weeks 1-12.
import sys, json, random, numpy as np, pandas as pd
sys.path.insert(0,'/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/jn')
from model import fit, events
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
P={2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59}
st,N,_=fit(range(2019,2025)); order=sorted(range(60),key=lambda s:(-st.E[s],s))
ev,_=events(2025,12); wk=ev.groupby(['week','sec']).pts.sum().unstack(fill_value=0).reindex(columns=range(60),fill_value=0)
def draft(kinds,seed=7):
    rng=random.Random(seed); mgr=list(kinds); rng.shuffle(mgr); avail=list(range(60)); team={m:[] for m in mgr}; log=[]
    for r in range(20):
        for m in (mgr if r%2==0 else mgr[::-1]):
            k=kinds[m]
            if k=='board': n=next(s for s in order if s in avail)
            elif k=='primes': n=next((s for s in order if s in avail and s in P),None)
            elif k=='random': n=rng.choice(avail)
            if n is None: n=next(s for s in order if s in avail)
            avail.remove(n); team[m].append(n); log.append([r+1,len(log)+1,m,n,sorted(avail)])
    tot={m:int(wk[team[m]].sum().sum()) for m in mgr}; weekly={m:[int(v) for v in wk[team[m]].sum(axis=1)] for m in mgr}
    wins={m:int(sum(1 for w in range(12) if max(weekly,key=lambda x:weekly[x][w])==m)) for m in mgr}
    proj={m:round(float(st.E[team[m]].sum())) for m in mgr}
    return dict(order=mgr,team=team,log=log,tot=tot,weekly=weekly,wins=wins,proj=proj)
A=draft({'BOARD':'board','PRIMES':'primes','GUT':'random'})
B=draft({'M1':'board','M2':'board','M3':'board'})
for name,X in (('board vs primes vs gut',A),('three board followers',B)):
    print(name,'order',X['order'],'| totals',X['tot'],'| weeks won',X['wins'],'| projected',X['proj'])
print('first 6 picks:',[(l[2],l[3]) for l in A['log'][:6]])
# seed spread: how much the gut drafter's result varies by luck
g=[draft({'BOARD':'board','PRIMES':'primes','GUT':'random'},seed=s)['tot'] for s in range(200)]
gt=np.array([x['GUT'] for x in g]); bt=np.array([x['BOARD'] for x in g])
print(f'over 200 random drafts: the random drafter beat the board follower {np.mean(gt>bt):.0%} of the time')
json.dump({'A':A,'B':B,'board':[[s,round(float(st.E[s]),1),round(float(st.SD[s]),1),round(float(st.p[s]),4),round(float(st.mu[s]),2),round(float(st.sigma[s]),2)] for s in order],
 'actual':[int(v) for v in wk.sum().values]},open(f'{S}/jn/clock_scratch.json','w'))
# the real board, for the 2026 draft: fit on 2019-2025 (2026 never read)
st2,N2,n2=fit(range(2019,2026)); o2=sorted(range(60),key=lambda s:(-st2.E[s],s))
json.dump({'N':round(float(N2)),'events':int(n2),'board':[[s,round(float(st2.E[s]),1),round(float(st2.SD[s]),1),round(float(st2.p[s]),4),round(float(st2.mu[s]),2),round(float(st2.sigma[s]),2)] for s in o2]},open(f'{S}/jn/board2026.json','w'))
print('2026 board top 10:',[(s,round(float(st2.E[s]))) for s in o2[:10]])
