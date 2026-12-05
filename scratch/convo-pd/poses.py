# Hide-and-peek pose machine (session-side). Loudness guides; dwell, debounce and a seeded temperature decide.
import json, sys, math, random, numpy as np, soundfile as sf
S=sys.argv[1]; SEED=int(sys.argv[2]) if len(sys.argv)>2 else 7
TL=json.load(open(f'{S}/ipep/timeline.json')); FPS=TL['fps']
a,R=sf.read(f'{S}/ipep/episode.wav',dtype='float32'); N=int(len(a)/R*FPS)
T={'turns':[{'atMs':int(l['start']*1000),'words':[{'startMs':int(w['s']*1000),'endMs':int(w['e']*1000)} for w in l['words']]} for l in TL['lines'] if l['who']=='mochi']}
rng=random.Random(SEED)
P=dict(  # policy, every number a preference
  smoothMs=600, outAbove=0.62, peekBelow=0.38, temp=0.08,       # hysteresis band, each threshold jittered by +-temp per decision
  dwell={'hide':0.9,'peek':1.3,'out':1.7}, dwellJitter=0.25,     # least time in a pose before it may change
  debounce=0.3, react=(0.05,0.3),                                 # a wish must last this long; then a human reaction delay
  reveal=0.48, retreat=0.8, endHideAfter=0.25, silenceHide=0.9,   # transition times (s); hide after the last word / a long silence
  glanceP=0.25, glanceLen=0.7)                                    # in a long peek, a chance to glance out halfway
X={'hide':0.0,'peek':0.42,'out':1.0}
# loudness envelope per frame, smoothed, normalized per turn
env=np.full(N,-90.0)
for k in range(N):
    c=int(k/FPS*R); x=a[max(0,c-int(0.15*R)):c+int(0.15*R)]
    env[k]=10*np.log10(np.mean(x**2)+1e-12) if len(x) else -90
env=np.maximum(env,-42)
al=1-math.exp(-1/FPS/(P['smoothMs']/1000)); sm=np.copy(env)
for k in range(1,N): sm[k]=sm[k-1]+(env[k]-sm[k-1])*al
lev=np.zeros(N); inturn=np.zeros(N,bool); lastword=np.zeros(N)
for t in T['turns']:
    f0=int((t['atMs']-300)/1000*FPS); f1=int(t['words'][-1]['endMs']/1000*FPS)
    seg=sm[f0:f1]; hi=np.percentile(seg,95); lo=hi-12
    lev[f0:f1]=np.clip((seg-lo)/(hi-lo),0,1); inturn[f0:f1]=True
    for w in t['words']: lastword[int(w['startMs']/1000*FPS):int(w['endMs']/1000*FPS)+1]=w['endMs']/1000
# the ceremony: in a moment Mochi comes out to react (a forced, loud "turn" with no words)
for sc in TL['scenes']:
    if sc['kind']=='moment':
        f0=int((sc['start']+0.2)*FPS); f1=int((sc['end']-0.3)*FPS)
        lev[f0:f1]=1.0; inturn[f0:f1]=True; lastword[f0:f1]=np.arange(f0,f1)/FPS
# silence tracker
pose='hide'; since=0.0; dwell=P['dwell']['hide']; wish=None; wishSince=0; pending=None
segs=[(0.0,'hide')]; lastSpoke=-9
for k in range(N):
    t=k/FPS
    if lastword[k]>0: lastSpoke=t
    if not inturn[k]: want='hide'
    elif t-lastSpoke>P['silenceHide'] and lastSpoke>0 and lev[k]<0.2: want='hide'
    else:
        up=P['outAbove']+rng.uniform(-P['temp'],P['temp']); dn=P['peekBelow']+rng.uniform(-P['temp'],P['temp'])
        want='out' if lev[k]>up else 'peek' if (lev[k]<dn or pose=='hide') else pose
        if pose=='peek' and want=='peek' and t-since>2.2 and rng.random()<P['glanceP']/FPS: want='glance'
    if want!=wish: wish, wishSince = want, t
    endish = (want=='hide' and inturn[k]==False)
    least = 0.5 if endish else dwell
    if wish!=pose and t-wishSince>=P['debounce'] and t-since>=least and pending is None:
        pending=(t+rng.uniform(*P['react']), wish)
    if pending and t>=pending[0]:
        pose=pending[1]; pending=None; since=t
        dwell=(P['glanceLen'] if pose=='glance' else P['dwell'][pose])*(1+rng.uniform(-P['dwellJitter'],P['dwellJitter']))
        segs.append((round(t,3),pose))
    if pose=='glance' and t-since>=dwell: pose='peek'; since=t; dwell=P['dwell']['peek']; segs.append((round(t,3),'peek'))
# animate x through segments: reveal eases out with a small overshoot (a pop), retreat eases in-out (a slink)
def back(p): c=1.5; p-=1; return 1+p*p*((c+1)*p+c)
def inout(p): return p*p*(3-2*p)
xs=np.zeros(N); cur=0.0; frm=0.0; t0=0.0; to=0.0; dur=1
seg_i=0; target={'hide':0,'peek':X['peek'],'out':X['out'],'glance':0.7}
for k in range(N):
    t=k/FPS
    while seg_i<len(segs) and segs[seg_i][0]<=t:
        frm=cur; to=target[segs[seg_i][1]]; t0=segs[seg_i][0]; dur=P['reveal'] if to>frm else P['retreat']; seg_i+=1
    p=min(1,(t-t0)/dur); cur=frm+(to-frm)*(back(p) if to>frm else inout(p)); xs[k]=cur
# ghost: hidden-ness, slow; tremor: seeded bursts while mostly hidden
ghost=np.clip(1-xs/0.8,0,1); g=np.copy(ghost)
for k in range(1,N): g[k]=g[k-1]+(ghost[k]-g[k-1])*(1-math.exp(-1/FPS/0.35))
trem=np.zeros(N); k=0
while k<N:
    if g[k]>0.45 and rng.random()<0.9/FPS:
        L=int(rng.uniform(0.18,0.35)*FPS); amp=rng.uniform(1.2,2.4)
        for j in range(L):
            if k+j<N: trem[k+j]=amp*math.sin(2*math.pi*17*j/FPS)*math.sin(math.pi*j/L)
        k+=L+int(0.6*FPS)
    else: k+=1
json.dump({'x':[round(float(v),3) for v in xs],'ghost':[round(float(v),3) for v in g],'tremor':[round(float(v),2) for v in trem],'segs':segs,'policy':P,'seed':SEED},open(f'{S}/ipep/poses.json','w'))
print(len(segs),'pose changes;',sum(1 for x in segs if x[1]=='out'),'outs;',sum(1 for x in segs if x[1]=='glance'),'glances')
