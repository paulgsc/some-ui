# Guard, level and assemble the three editorial cuts.
import json, subprocess, os, re, numpy as np, soundfile as sf
R=48000
sc=json.load(open('scripts.json')); T=sc['tin']; sl={s['id']:s for s in json.load(open('slices.json'))}
# 1) Tin Bird: level each line, then transcribe it back (the short-line guard)
for k in T:
    if os.path.exists(f'tin/{k}_raw.wav'):
        subprocess.run(['ffmpeg','-v','error','-y','-i',f'tin/{k}_raw.wav','-af','loudnorm=I=-15:TP=-1.0:LRA=11','-ar','48000','-ac','1','-c:a','pcm_s16le',f'tin/{k}.wav'],check=True)
if os.environ.get('GUARD'):
    os.environ['HF_HUB_OFFLINE']='1'
    from faster_whisper import WhisperModel
    m=WhisperModel('../../wmodel',device='cpu',compute_type='int8')
    def words(s): return re.sub(r'[^a-z ]',' ',s.lower()).split()
    for k,txt in T.items():
        if not os.path.exists(f'tin/{k}.wav'): continue
        a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'tin/{k}.wav','-f','f32le','-ac','1','-ar','16000','-'],capture_output=True).stdout,np.float32)
        seg,_=m.transcribe(a,language='en'); heard=' '.join(s.text for s in seg)
        want=[w for w in words(txt) if not re.search(r'(one|two|three|four|five|six|seven|eight|nine|ten|ty|teen|hundred|percent)',w)]
        got=set(words(heard)); miss=[w for w in want if w not in got]
        print(('OK  ' if len(miss)<=1 else 'LOOK')+f' {k:12s} missing {miss[:6]} | heard: {heard[:150]}')
# 2) the cuts
def load(f):
    a,sr=sf.read(f,dtype='float32'); a=a if a.ndim==1 else a.mean(1)
    if sr!=R: raise SystemExit(f'{f} at {sr}')
    return a
sil=lambda s: np.zeros(int(s*R),np.float32)
for cut,items in sc['cuts'].items():
    out=[sil(0.3)]; t=0.3; marks=[]
    for i,x in enumerate(items):
        f=f"{x['id']}.wav" if x['who']=='mochi' else f"tin/{x['id']}.wav"
        a=load(f); marks.append({**x,'text':sl[x['id']]['text'] if x['who']=='mochi' else T[x['id']],'start':round(t,2),'end':round(t+len(a)/R,2)}); out.append(a); t+=len(a)/R
        if i<len(items)-1:
            nx=items[i+1]; g=0.35 if (x['who']==nx['who']=='mochi') else 0.5
            if x['who']=='mochi' and nx['who']=='verdict': g=0.9
            if x.get('mark'): g=1.1
            if x['id'] in ('seam','v_catch'): g=0.9
            out.append(sil(g)); t+=g
    out.append(sil(0.6)); full=np.concatenate(out)
    sf.write(f'podcast-{cut}.wav',full,R,subtype='PCM_16'); json.dump(marks,open(f'podcast-{cut}.json','w'),indent=1)
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'podcast-{cut}.wav','-c:a','libmp3lame','-b:a','96k',f'podcast-{cut}.mp3'],check=True)
    print(cut, f'{int(len(full)/R//60)}:{int(len(full)/R%60):02d}', 'bets', sum(1 for x in items if x.get('mark')))
