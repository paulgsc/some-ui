# What was optimal in the clock draft? Greedy vs actual, win probabilities under the model, and the cost of drafting by feel.
import json, random, numpy as np
R=json.load(open('result2026.json')); d=json.load(open('draft2026.json')); Bd={r[0]:r for r in json.load(open('board2026.json'))['board']}
act=np.array(R['act']); E=np.array([Bd[s][1] for s in range(60)]); SD=np.array([Bd[s][2] for s in range(60)])
M=['Agent B','Agent A','You']; order=sorted(range(1,60),key=lambda s:(-E[s],s))
def snake(choose):
    avail=list(order); team={m:[] for m in M}; seq=[]
    for r in range(20):
        rm=M if r%2==0 else M[::-1]
        for m in rm:
            if r==19 and m=='Agent B': continue
            s=choose(m,avail); avail.remove(s); team[m].append(s)
    return team
greedy=snake(lambda m,av: av[0])
actual={m:[p['second'] for p in d['picks'] if p['manager']==m] for m in M}
zero=E[0]/3
def proj(t): return {m:round(E[t[m]].sum()+zero) for m in M}
def real(t): return {m:int(act[t[m]].sum()+R['Z'][m]) for m in M}
print('all three greedy: projected',proj(greedy),'| 2026 actual',real(greedy))
print('as drafted:       projected',proj(actual),'| 2026 actual',real(actual))
print('your seat, greedy vs your draft: same seconds?',sorted(greedy['You'])==sorted(actual['You']), '| greedy You',sorted(greedy['You']))
# win probability under the model: each second's 12-week total ~ normal(E,SD), independent; :00 a third each
rng=np.random.default_rng(1)
def pwin(t,n=200000):
    sims={m:rng.normal(E[t[m]].sum()+zero, np.sqrt((SD[t[m]]**2).sum()+ (SD[0]**2)/3),n) for m in M}
    w=np.argmax(np.vstack([sims[m] for m in M]),axis=0); return {m:round(float(np.mean(w==i)),3) for i,m in enumerate(M)}
print('P(win) under the model, as drafted:',pwin(actual)); print('P(win) under the model, all greedy:',pwin(greedy))
# the 19-pick seat: worth of one pick
print('the 20th pick worth (last seconds on the board):',[(s,round(E[s])) for s in order[-3:]])
# variance as a lever: biggest and smallest possible team SD among 20 seconds
sds=np.sort(SD[1:]); print('team SD range for 20 seconds: low',round(np.sqrt((sds[:20]**2).sum())),'high',round(np.sqrt((sds[-20:]**2).sum())),'| spread of team projections, greedy:',proj(greedy))
# the naive drafter: random picks in your seat vs two greedy agents, scored on 2026
res=[];P=[]
for k in range(2000):
    rr=random.Random(k); t=snake(lambda m,av: av[0] if m!='You' else rr.choice(av))
    x=real(t); res.append(sorted(M,key=lambda m:-x[m]).index('You')+1); P.append(x['You']-max(x['Agent A'],x['Agent B']))
print('a random drafter in your seat vs two greedy agents, 2026 scoring, 2000 drafts: wins',np.mean(np.array(res)==1).round(3),'| mean rank',np.mean(res).round(2))
# hindsight ceiling for your seat
print('hindsight: best possible for your seat vs greedy agents if you knew 2026:',end=' ')
t=snake(lambda m,av: av[0] if m!='You' else max(av,key=lambda s:act[s])); print(real(t))
