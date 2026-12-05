# Sound A/B on one stretch of the IP essay: the same voice, four treatments.
import json, numpy as np, soundfile as sf, subprocess
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
R=48000; A0,A1=79.0,142.0
TL=json.load(open(f'{S}/ipep/timeline.json'))
v,_=sf.read(f'{S}/ipep/episode.wav',dtype='float64'); v=v[int(A0*R):int(A1*R)]; n=len(v); t=np.arange(n)/R+A0
def load(f):
    a,sr=sf.read(f,dtype='float64'); a=a if a.ndim==1 else a.mean(1)
    if sr!=R: a=np.interp(np.arange(int(len(a)*R/sr))/R, np.arange(len(a))/sr, a)
    return a
bed=load('bed.wav'); bed=np.tile(bed,int(np.ceil((A1)*R/len(bed)))+1)[int(A0*R):int(A0*R)+n]
db=lambda x:10**(x/20)
def window(spans,rin,rout):
    w=np.zeros(n)
    for a,b in spans: w=np.maximum(w,np.minimum(np.clip((t-(a-rin))/rin,0,1),np.clip(((b+rout)-t)/rout,0,1)))
    return w
lines=[(l['start'],l['end']) for l in TL['lines']]
moments=[(s['start'],s['end']) for s in TL['scenes'] if s['kind']=='moment']
stamps=[(s['start']+0.2,s['mark']) for s in TL['scenes'] if s['kind']=='verdict']
BIG={'td-run':1.75,'backflip':1.45,'goalpost':0.2,'fumble':1.05,'laptop':1.18,'flag-stomp':0.85,'offset':0.9}
big=[(s['start']+BIG[s['moment']],s['mark']) for s in TL['scenes'] if s['kind']=='moment']
cuts=[s['start'] for s in TL['scenes']]
def place(out,sound,at,gain,fade=0.015,lp=None):
    x=load(f'{sound}.wav')
    if lp: x=np.convolve(x,np.ones(lp)/lp,'same')
    f=int(fade*R); x[:f]*=np.linspace(0,1,f)
    i=int((at-A0)*R)
    if 0<=i<n: m=min(len(x),n-i); out[i:i+m]+=x[:m]*db(gain)
def write(name,mix):
    pk=np.abs(mix).max()
    if pk>0.97: mix=mix*0.97/pk
    sf.write(f'{name}.wav',mix,R,subtype='PCM_16')
# A: as delivered
write('A',v.copy())
# B: a quiet bed: under the voice it sits far back; between lines it rises a little; in the moments a little more
duck=window(lines,0.25,0.6); mom=window(moments,0.4,0.6)
g=db(-20)*(1-duck*(1-db(-10)))*(1+mom*(db(5)-1))
write('B',v+bed*g)
# C: B, plus one soft cue per call, where the ceremony lands (a ding for a touchdown, a thud for a flag), never on transitions
c=np.zeros(n)
for at,mk in big: place(c,{'right':'ding','wrong':'thud','split':'pop'}[mk],at,-17,lp=4 if mk=='right' else None)
write('C',v+bed*g+c)
# D: main's series defaults as the vertical essays used them: bed -14 dB, up between lines (+6, -16 under), cues at -8 incl. a whoosh on every cut
gD=db(-14+6)*(1-duck*(1-db(-16)))
d=np.zeros(n)
for at,mk in stamps: place(d,'ding' if mk=='right' else 'thud',at,-8,fade=0.0005)
for x in cuts:
    if A0<x<A1: place(d,'whoosh',x-0.3,-8,fade=0.0005)
write('D',v+bed*gD+d)
for k in 'ABCD':
    o=subprocess.run(['ffmpeg','-hide_banner','-i',f'{k}.wav','-af','ebur128','-f','null','-'],capture_output=True,text=True).stderr
    I=[l for l in o.split('\n') if l.strip().startswith('I:')][-1].strip()
    print(k,I)
# the bed's own level where it sits (between lines and under the voice), for the notes
seg=lambda m,w: 20*np.log10(np.sqrt(np.mean((bed*m)[w]**2))+1e-12)
between=(duck<0.01)&(mom<0.01); under=duck>0.99
print('B bed RMS dBFS: between lines',round(seg(g,between),1),' under voice',round(seg(g,under),1),' in moments',round(seg(g,mom>0.99),1))
print('D bed RMS dBFS: between lines',round(seg(gD,between),1),' under voice',round(seg(gD,under),1))
print('voice RMS dBFS while speaking', round(20*np.log10(np.sqrt(np.mean(v[under]**2))),1))
