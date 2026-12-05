# Edge-fragment scan (session): judged from a slice's audio alone, never the transcript.
# At each edge, the first voiced stretch (runs closer than 50 ms merged), if a gap of >= 150 ms
# separates it from the rest: >= 60 ms is a FRAGMENT of a neighbouring word, shorter is a click.
import sys, glob, numpy as np, soundfile as sf
def runs(v):
    out=[];s=None
    for i,x in enumerate(list(v)+[False]):
        if x and s is None: s=i
        if not x and s is not None: out.append([s,i]); s=None
    m=[]
    for r in out:
        if m and r[0]-m[-1][1] < 5: m[-1][1]=r[1]
        else: m.append(r)
    return m
def scan(f):
    a,sr=sf.read(f,dtype='float32'); a=a if a.ndim==1 else a.mean(1)
    n=int(sr*0.01); db=np.array([10*np.log10(np.mean(a[k:k+n]**2)+1e-12) for k in range(0,len(a)-n,n)])
    v=db>np.percentile(db,95)-30; out=[]
    for side,vv in (('head',v),('tail',v[::-1])):
        r=runs(vv[:90])
        if len(r)>=2 and (r[1][0]-r[0][1])>=15:
            ms=(r[0][1]-r[0][0])*10
            out.append(f"{side} {'FRAGMENT' if ms>=60 else 'click'} {ms} ms, gap {(r[1][0]-r[0][1])*10} ms")
    return out
for f in sys.argv[1:]:
    r=scan(f)
    if r: print(f, r)
print('scanned', len(sys.argv)-1)
