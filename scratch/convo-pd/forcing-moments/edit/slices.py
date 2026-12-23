# The owner's slices: each found by its first and last words in the transcript, so a cut lands on word starts.
import json, re
FM='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/fm'
W={'take':json.load(open(f'{FM}/flat.json')),'s8':json.load(open(f'{FM}/s8_flat.json'))}
norm=lambda s:re.sub(r'[^a-z0-9%]','',s.lower())
def find(take,first,last,after=0.0):
    ws=W[take]; f=[norm(x) for x in first.split()]; l=[norm(x) for x in last.split()]
    for i in range(len(ws)):
        if ws[i]['s']<after: continue
        if [norm(ws[i+k]['w']) for k in range(len(f)) if i+k<len(ws)]==f:
            for j in range(i,len(ws)):
                if [norm(ws[j+k]['w']) for k in range(len(l)) if j+k<len(ws)]==l:
                    j2=j+len(l)-1; return dict(take=take,i0=i,i1=j2,from_=round(ws[i]['s'],2),to=round(ws[j2]['s'],2),end=round(ws[j2]['e'],2),text=' '.join(x['w'].strip() for x in ws[i:j2+1]))
    raise SystemExit(f'not found: {take} | {first} ... {last}')
S=[  # id, take, first words, last words
 ('open','take','I think a lot','probability problem'),
 ('tree','take','So you can think of a game','help you win'),
 ('forcing','take','The second is a forcing','punting can\'t win'),
 ('worlds1','take','I think a game passes','hold in their head'),
 ('worlds2','take','And then the final is','not points'),
 ('long','take','and I want long','room on the clock for them'),
 ('disc','take','A disciplined team doesn\'t','to 30 points'),
 ('niners','take','Which brings back','disciplined offense'),
 ('ot','take','The team that gets the ball fast','has to guess'),
 ('double','take','So normally','an arbitrage'),
 ('b_forced','take','I bet that when a choice','far more often'),
 ('b_freeze','take','I bet that teams with a lead','are behind'),
 ('b_ot','take','I bet that in overtime','the time'),
 ('b_flag','take','I bet that when a lead','they score'),
 ('b_fg','take','I bet that early','analytics say'),
 ('b_long','take','I bet that a long scoring','other team'),
 ('b_disc','take','I bet that disciplined','they should'),
 ('b_niners','take','I bet the Niners','score 30'),
 ('b_double','take','I bet that teams who','plan for it'),
 ('b_threshold','take','I bet that teams don\'t value','them the same'),
 ('b_clock','take','I bet that a leader','before it ends'),
 ('catch','take','Here\'s the thing I want','part of the answer'),
 ('note','take','This is my intuition','where I\'m wrong'),
 ('chess','s8','If my intuition holds','engine\'s lines'),
 ('grade','s8','And if there\'s an engine','chess rating'),
 ('b_engine','s8','I bet that teams who play','anyone expects'),
]
out=[]
for sid,take,a,b in S:
    r=find(take,a,b); r['id']=sid; out.append(r); print(f"{sid:12s} {r['take']:4s} {r['from_']:7.2f}-{r['end']:7.2f} ({r['end']-r['from_']:4.1f}s) {r['text'][:110]}")
json.dump(out,open(f'{FM}/ed/slices.json','w'),indent=1)
print('total raw seconds', round(sum(r['end']-r['from_'] for r in out),1))
