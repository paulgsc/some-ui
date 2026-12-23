# Do roster slots by kind of number make a draft closer when every manager follows the same board?
import sys, random
sys.path.insert(0,'/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/jn')
from credit import credits, under
P={2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89,97}
def kinds(n): return ['PRIME'] if n in P else (['ODD'] if n%2 else ['EVEN'])
prior,_=credits(2024); cur,_=credits(2025,1,12)
b=under(prior,'scorer').groupby('num').pts.sum().reindex(range(100),fill_value=0); order=sorted(range(100),key=lambda n:(-b[n],n))
wk=under(cur,'scorer').groupby('num').pts.sum().reindex(range(100),fill_value=0)
def run(slots, rounds=10):
    mgr=['M1','M2','M3']; avail=set(range(100)); team={m:[] for m in mgr}; left={m:dict(slots) for m in mgr} if slots else None
    for r in range(rounds):
        for m in (mgr if r%2==0 else mgr[::-1]):
            def fits(n):
                if not slots: return True
                return any(left[m].get(k,0)>0 for k in kinds(n)) or left[m].get('FLEX',0)>0
            n=next(n for n in order if n in avail and fits(n)); avail.discard(n); team[m].append(n)
            if slots:
                k=next((k for k in kinds(n) if left[m].get(k,0)>0),'FLEX'); left[m][k]-=1
    return {m:int(wk[team[m]].sum()) for m in mgr}, team
print('three board-followers, no slots:', run(None)[0])
r,t=run({'PRIME':3,'ODD':3,'EVEN':3,'FLEX':1}); print('slots 3 prime, 3 odd, 3 even, 1 flex:', r); print(t)
