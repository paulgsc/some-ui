# The forcing-moments video's timeline (cut B): title, the conversation, a ceremony after each call, the end card.
import json, re, sys, numpy as np, soundfile as sf
sys.path.insert(0, '/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/ipep')
from align import timed
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
R=48000; FPS=24; T0=6.0; MOM=4.0; END=8.0
lines=json.load(open(f'{S}/fm/ed/podcast-B.json')); W=json.load(open(f'{S}/fe/words.json'))
pod,_=sf.read(f'{S}/fm/ed/podcast-B.wav',dtype='float32')
MOMENT={'v_long':'td-run','v_flag':'flag-stomp','v_disc':'fumble','v_niners':'backflip','v_clock':'goalpost'}
# captions in digits where Tin Bird's script spells numbers for the voice
CAP={'v_niners':"Touchdown! This season the Niners have the 2nd fewest drives per game in the league, and still score almost 29 points a game. In 2023, 5th fewest drives, and 1st in scoring.",
 'v_clock':"Touchdown! Down two scores with two minutes left, teams came back 1 time in 100. With one minute left, 0 times in 169. The game is over before it ends.",
 'v_catch':"Upon further review. For deciding, it is probability: the best choice is the one that wins most often, and a good model already reasons over your shrinking tree. But for how coaches actually decide, the shape matters. At the same edge, they go for it 94% of the time when everything else is dead, and about 40% otherwise. They read the tree as how many times better, not how much better.",
 'seam':"Mochi brought the intuition. I brought the data: eight seasons of play-by-play, every fourth down graded. Let's go to the tape.",
 'f_b':"Final: three touchdowns, two flags."}
cuts=[l['end']+0.3 for l in lines if l.get('mark')]
parts=[np.zeros(int(T0*R),np.float32)]; prev=0.0
for c in cuts: parts+=[pod[int(prev*R):int(c*R)],np.zeros(int(MOM*R),np.float32)]; prev=c
parts+=[pod[int(prev*R):],np.zeros(int(END*R),np.float32)]
audio=np.concatenate(parts); sf.write(f'{S}/fe/episode.wav',audio,R,subtype='PCM_16')
shift=lambda t: T0+t+MOM*sum(1 for c in cuts if c<=t)
L=[]
for l in lines:
    who='mochi' if l['who']=='mochi' else 'tin'
    text=CAP.get(l['id'],l['text'])
    s=shift(l['start']); e=shift(l['end'])
    L.append({'id':l['id'],'who':who,'kind':l['who'],'mark':l.get('mark'),'text':text,'start':round(s,3),'end':round(e,3),'words':timed(W[l['id']],text,s)})
score=[0,0]; sec='THE INTUITION'; scenes=[{'kind':'title','start':0,'end':T0}]
for l in L:
    if l['id']=='seam': sec='THE BETS'
    m=re.match(r'k(\d)$',l['id'])
    if m: sec=f'BET {m.group(1)} OF 5'
    if l['id']=='q_catch': sec='UPON FURTHER REVIEW'
    if l['id']=='f_b': sec='FINAL'
    l['section']=sec; l['scoreBefore']=list(score)
    if l.get('mark'): score[{'right':0,'wrong':1}[l['mark']]]+=1
    l['score']=list(score)
for l in L:
    if l['kind']=='verdict' and l['mark']:
        scenes.append({'kind':'verdict','id':l['id'],'start':l['start']-0.2,'end':l['end']+0.3,'mark':l['mark'],'score':l['score'],'scoreBefore':l['scoreBefore'],'section':l['section']})
        scenes.append({'kind':'moment','id':l['id'],'moment':MOMENT[l['id']],'start':l['end']+0.3,'end':l['end']+0.3+MOM,'mark':l['mark'],'score':l['score'],'section':l['section']})
    elif l['id']=='v_catch': scenes.append({'kind':'review','id':l['id'],'start':l['start']-0.2,'end':l['end']+0.45,'score':l['score'],'section':l['section']})
    elif l['id']=='f_b': scenes.append({'kind':'final','id':l['id'],'start':l['start']-0.2,'end':l['end']+1.0,'score':l['score'],'section':l['section']})
total=len(audio)/R
scenes.append({'kind':'endcard','start':total-END+1.0,'end':total,'score':score,'section':'FINAL'})
scenes.sort(key=lambda s:s['start'])
full=[]; t=0.0
for s in scenes:
    if s['start']>t+0.01: full.append({'kind':'talk','start':round(t,3),'end':round(s['start'],3)})
    full.append({**s,'start':round(s['start'],3),'end':round(s['end'],3)}); t=s['end']
json.dump({'total':round(total,3),'fps':FPS,'lines':L,'scenes':full},open(f'{S}/fe/timeline.json','w'))
print('total',round(total,2),'scenes',len(full),'score',score)
for s in full: print(s['kind'],s['start'],s['end'],s.get('id',''))
