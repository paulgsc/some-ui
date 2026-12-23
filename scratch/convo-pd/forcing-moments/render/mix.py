# The final mix: the voice as rendered, the music set so the intro sits at -17 LUFS (a breath under the voice's -16).
import subprocess, numpy as np, soundfile as sf, json, sys
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
def lufs(path, ss=None, t=None):
    a=['ffmpeg','-hide_banner']+(['-ss',str(ss),'-t',str(t)] if ss is not None else [])+['-i',path,'-af','ebur128','-f','null','-']
    o=subprocess.run(a,capture_output=True,text=True).stderr
    return float([l for l in o.split('\n') if l.strip().startswith('I:')][-1].split()[1])
v,R=sf.read(f'{S}/fe/episode.wav',dtype='float64'); m,_=sf.read(f'{S}/fe/softer.music.wav',dtype='float64'); n=min(len(v),len(m))
g=10**((-17-lufs(f'{S}/fe/softer.music.wav',0,5.5))/20); mix=v[:n]+m[:n]*g
if np.abs(mix).max()>0.98: mix=np.tanh(mix/0.98)*0.98
sf.write(f'{S}/fe/final.wav',mix,R,subtype='PCM_16')
TL=json.load(open(f'{S}/fe/timeline.json')); L={l['id']:l for l in TL['lines']}; mm=m[:n]*g
seg=lambda a,b: round(20*np.log10(np.sqrt(np.mean(mm[int(a*R):int(b*R)]**2))+1e-12),1)
vs=round(20*np.log10(np.sqrt(np.mean(v[int(L['tree']['start']*R):int(L['tree']['end']*R)]**2))),1)
print('mix',lufs(f'{S}/fe/final.wav'),'LUFS | voice rms',vs,'| music intro',seg(0,5.5),'under speech',seg(L['tree']['start']+0.3,L['tree']['end']-0.3),'ceremony 1',seg(L['v_long']['end']+0.5,L['v_long']['end']+4))
