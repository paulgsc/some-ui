import sys, json, subprocess, numpy as np, soundfile as sf
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
def lufs(path, ss=None, t=None):
    a=['ffmpeg','-hide_banner']+(['-ss',str(ss),'-t',str(t)] if ss is not None else [])+['-i',path,'-af','ebur128','-f','null','-']
    o=subprocess.run(a,capture_output=True,text=True).stderr
    return float([l for l in o.split('\n') if l.strip().startswith('I:')][-1].split()[1])
v,R=sf.read(f'{S}/ipep/episode.wav',dtype='float64')
TL=json.load(open(f'{S}/ipep/timeline.json')); L={l['id']:l for l in TL['lines']}
for name in sys.argv[1:]:
    m,_=sf.read(f'{name}.music.wav',dtype='float64'); n=min(len(v),len(m))
    I=lufs(f'{name}.music.wav',0,5.5); g=10**((-17-I)/20)       # the intro at -17 LUFS, a breath under the voice's -16
    mix=v[:n]+m[:n]*g
    pk=np.abs(mix).max(); 
    if pk>0.98: mix=np.tanh(mix/0.98*1.0)*0.98                    # a soft limit on the rare peak
    sf.write(f'{name}.mix.wav',mix,R,subtype='PCM_16')
    mm=m[:n]*g; seg=lambda a,b: 20*np.log10(np.sqrt(np.mean(mm[int(a*R):int(b*R)]**2))+1e-12)
    vs=20*np.log10(np.sqrt(np.mean(v[int(L['h2a']['start']*R):int(L['h2a']['end']*R)]**2)))
    gaps=[(L['h2b']['end']+0.15,L['m1']['start']-0.06),(L['dmid']['end']+0.15,L['m6']['start']-0.06)]
    print(name,'mix',lufs(f'{name}.mix.wav'),'LUFS | voice rms',round(vs,1),'| music: intro',round(seg(0,5.5),1),'under speech',round(seg(L['h2a']['start']+0.2,L['h2a']['end']-0.2),1),
          'gap',round(np.mean([seg(a,b) for a,b in gaps]),1),'into v1',round(seg(L['v1']['start']-2,L['v1']['start']),1),'ceremony v1',round(seg(L['v1']['end']+0.5,L['v1']['end']+4),1))

def spikes(mm, R, t_ok):
    """A spike: the music's 400 ms level jumping 8 dB within 0.5 s and dropping 8 dB within the next second.
    t_ok(t) says where a swell is allowed (the intro and the outro); everywhere else, none may happen."""
    hop=int(0.05*R); win=int(0.4*R)
    lv=np.array([20*np.log10(np.sqrt(np.mean(mm[i:i+win]**2))+1e-9) for i in range(0,len(mm)-win,hop)])
    out=[]
    for i in range(len(lv)-30):
        t=i*0.05
        if t_ok(t): continue
        up=lv[i:i+10].max()-lv[i]; j=i+int(np.argmax(lv[i:i+10]))
        if up>=8 and lv[j]-lv[j:j+20].min()>=8: out.append(round(t,2))
    return out
if __name__=='__main__':
    for name in sys.argv[1:]:
        m,_=sf.read(f'{name}.music.wav',dtype='float64'); I=lufs(f'{name}.music.wav',0,5.5); mm=m*10**((-17-I)/20)
        intro_end=L['m0']['start']; outro=L['t10']['end']
        sp=spikes(mm,R,lambda t: t<intro_end+1 or t>outro)
        print(name,'spikes (outside the intro and outro):',len(sp),sp[:8])
