# Word times for a synthetic line whose engine gives none (Chatterbox), and the short-line guard.
# Session code (CONVO-PD), as run for the IP essay. faster-whisper medium.en, CPU int8.
#
# 1. Transcribe each rendered line with word timestamps (a prompt of the essay's proper nouns helps).
# 2. Captions show the SCRIPT's words, not whisper's spellings ("9 %" vs "nine percent"), so map the
#    script's tokens onto whisper's word times by character position (`timed` below, also in build.py).
# 3. The short-line guard: transcribe each line back and compare with the script, ignoring case and
#    punctuation. On a mismatch, re-word the line (Chatterbox said "That one" / "Fat number one" for
#    "Bet one", and "Here's but five"), re-render with the same seed, and check again. Lines of two to
#    four sentences came back clean; very short lines are where it fails.
import json, re, subprocess, sys, numpy as np
from faster_whisper import WhisperModel

def decode16k(path):  # the system faster-whisper 1.2.1 + PyAV here fails on paths (metadata_errors), so feed arrays
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',path,'-f','f32le','-ac','1','-ar','16000','-'],capture_output=True,check=True).stdout,np.float32)

def words_of(model, path, prompt=''):
    seg,_=model.transcribe(decode16k(path),word_timestamps=True,language='en',initial_prompt=prompt or None)
    return [{'w':w.word.strip(),'s':round(w.start,3),'e':round(w.end,3)} for s in seg for w in s.words]

def norm(s): return re.sub(r'[^a-z0-9 ]','',s.lower()).split()

def guard(script_text, heard_words):
    """True when what came back is the script. As run, I compared by eye; this exact match flags whisper's digit renderings ("9 %" for "nine percent"), so normalise numbers before relying on it."""
    return norm(script_text)==norm(' '.join(w['w'] for w in heard_words))

def timed(ws, text, t0):
    """The script's tokens on the video clock (t0 = the line's start), each given whisper's times by character position."""
    toks=[w for w in text.split() if w]
    if not ws: return []
    wc=np.cumsum([len(w['w'])+1 for w in ws]); wc=wc/wc[-1]
    tc=np.cumsum([len(t)+1 for t in toks]); tc=tc/tc[-1]
    out=[]
    for i,t in enumerate(toks):
        lo=(tc[i-1] if i else 0); j0=int(np.searchsorted(wc,lo+1e-9)); j1=int(np.searchsorted(wc,tc[i]-1e-9))
        j0=min(j0,len(ws)-1); j1=min(max(j1,j0),len(ws)-1)
        out.append({'w':t,'s':round(t0+ws[j0]['s'],3),'e':round(t0+ws[j1]['e'],3)})
    for i in range(1,len(out)):  # keep them monotone
        if out[i]['s']<out[i-1]['s']: out[i]['s']=out[i-1]['s']
        if out[i]['e']<out[i]['s']: out[i]['e']=out[i]['s']+0.05
    return out

if __name__=='__main__':
    # usage: align.py <model dir> <script.json> <wav dir> <out.json>
    model=WhisperModel(sys.argv[1],device='cpu',compute_type='int8')
    script=json.load(open(sys.argv[2])); out={}
    for x in script:
        ws=words_of(model,f"{sys.argv[3]}/{x['id']}.wav",'The Niners, 49ers, IP, Purdy, Kittle, Stafford, play caller, sandlot, in structure.')
        out[x['id']]=ws
        if x.get('text') and x['who']!='mochi' and not guard(x['text'],ws): print('GUARD', x['id'], '|', ' '.join(w['w'] for w in ws))
    json.dump(out,open(sys.argv[4],'w'))
