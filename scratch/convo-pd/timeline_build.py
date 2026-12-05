# The IP essay's landscape timeline: title, the conversation, a moment after each call, the end card.
import json, math, random, re, numpy as np, soundfile as sf
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
R=48000; FPS=24; T0=3.0; MOM=3.2; END=8.0
lines=json.load(open(f'{S}/ip/podcast-v3.json')); W=json.load(open(f'{S}/ipep/words.json'))
turns={t['id']:t for t in json.load(open(f'{S}/ip/turns.json'))}
pod,_=sf.read(f'{S}/ip/podcast-v3.wav',dtype='float32')
MOMENT={'v1':'td-run','v2':'backflip','v3':'fumble','v4':'laptop','v5':'goalpost','v6':'offset'}
# splice: title silence, then the podcast with a moment's silence after each marked verdict
cuts=[l['end']+0.3 for l in lines if l.get('mark')]
parts=[np.zeros(int(T0*R),np.float32)]; prev=0.0
for c in cuts: parts+=[pod[int(prev*R):int(c*R)],np.zeros(int(MOM*R),np.float32)]; prev=c
parts+=[pod[int(prev*R):],np.zeros(int(END*R),np.float32)]
audio=np.concatenate(parts); sf.write(f'{S}/ipep/episode.wav',audio,R,subtype='PCM_16')
shift=lambda t: T0+t+MOM*sum(1 for c in cuts if c<=t)
def tokens(text): return [w for w in text.split() if w]
def timed(lid, text, t0):
    ws=W[lid]; toks=tokens(text)
    if not ws: return []
    # map script tokens onto whisper's word times by character position
    wc=np.cumsum([len(w['w'])+1 for w in ws]); wc=wc/wc[-1]
    tc=np.cumsum([len(t)+1 for t in toks]); tc=tc/tc[-1]
    out=[]
    for i,t in enumerate(toks):
        lo=(tc[i-1] if i else 0); j0=int(np.searchsorted(wc,lo+1e-9)); j1=int(np.searchsorted(wc,tc[i]-1e-9))
        j0=min(j0,len(ws)-1); j1=min(max(j1,j0),len(ws)-1)
        out.append({'w':t,'s':round(t0+ws[j0]['s'],3),'e':round(t0+ws[j1]['e'],3)})
    for i in range(1,len(out)):  # monotone
        if out[i]['s']<out[i-1]['s']: out[i]['s']=out[i-1]['s']
        if out[i]['e']<out[i]['s']: out[i]['e']=out[i]['s']+0.05
    return out
L=[]
for l in lines:
    who='mochi' if l['who']=='mochi' else 'tin'
    text=turns[l['id']]['text'] if who=='mochi' else l['text']
    s=shift(l['start']); e=shift(l['end'])
    L.append({'id':l['id'],'who':who,'kind':l['who'],'mark':l.get('mark'),'text':text,'start':round(s,3),'end':round(e,3),'words':timed(l['id'],text,s)})
# sections and score
score=[0,0,0]; sec='THE INTUITION'; scenes=[{'kind':'title','start':0,'end':T0}]
for i,l in enumerate(L):
    if l['id']=='m6': sec='THE BETS'
    m=re.match(r'k(\d)',l['id'])
    if m: sec=f'BET {m.group(1)} OF 6'
    if l['id']=='t9': sec='UPON FURTHER REVIEW'
    if l['id']=='t10': sec='FINAL'
    l['section']=sec; l['scoreBefore']=list(score)
    if l.get('mark'):
        score[{'right':0,'wrong':1,'split':2}[l['mark']]]+=1
    l['score']=list(score)
# scenes: verdicts get a card; after each, a moment
for l in L:
    if l['kind']=='verdict' and l['mark']:
        scenes.append({'kind':'verdict','id':l['id'],'start':l['start']-0.2,'end':l['end']+0.3,'mark':l['mark'],'score':l['score'],'scoreBefore':l['scoreBefore'],'section':l['section']})
        scenes.append({'kind':'moment','id':l['id'],'moment':MOMENT[l['id']],'start':l['end']+0.3,'end':l['end']+0.3+MOM,'mark':l['mark'],'score':l['score'],'section':l['section']})
    elif l['id']=='t9': scenes.append({'kind':'review','id':'t9','start':l['start']-0.2,'end':l['end']+0.45,'score':l['score'],'section':l['section']})
    elif l['id']=='t10': scenes.append({'kind':'final','id':'t10','start':l['start']-0.2,'end':l['end']+1.0,'score':l['score'],'section':l['section']})
total=len(audio)/R
scenes.append({'kind':'endcard','start':total-END+1.0,'end':total,'score':score,'section':'FINAL'})
scenes.sort(key=lambda s:s['start'])
# fill the gaps with talk scenes
full=[]; t=0.0
for s in scenes:
    if s['start']>t+0.01: full.append({'kind':'talk','start':round(t,3),'end':round(s['start'],3)})
    full.append({**s,'start':round(s['start'],3),'end':round(s['end'],3)}); t=s['end']
json.dump({'total':round(total,3),'fps':FPS,'lines':L,'scenes':full},open(f'{S}/ipep/timeline.json','w'))
print('total',round(total,2),'scenes',len(full),'score',score)
for s in full: print(s['kind'],s['start'],s['end'],s.get('id',''))
