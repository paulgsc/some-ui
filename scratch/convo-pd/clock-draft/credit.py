# Points credited to jersey numbers, play by play, under each rule for a passing touchdown.
#   scorer: the 6 go to the player who scored (the receiver); the passer gets nothing. The league's total equals the real points.
#   both:   the receiver and the passer each get 6 (a passing TD counts twice; the total exceeds the real points).
#   split:  the receiver and the passer get 3 each (the total equals the real points).
# Every other score: TD 6 to the scorer, FG 3 and XP 1 to the kicker, 2PT 2 to its runner or receiver (and its passer
# under both/split, as for a TD), safety 2 to the credited defender. The number comes from the play's own text.
import pandas as pd, re, sys
S='/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad'
def load(season):
    f=f'{S}/nfl/pbp2026.csv.gz' if season==2026 else f'{S}/fm/pbp/pbp_{season}.csv.gz'
    return pd.read_csv(f,low_memory=False)
def num(desc,name):
    if not isinstance(name,str) or not isinstance(desc,str): return None
    m=re.findall(r'(\d{1,2})-'+re.escape(name)+r'\b',desc)
    return int(m[0]) if m else None
def credits(season, w0=1, w1=18):
    p=load(season); p=p[(p.season_type=='REG')&(p.week>=w0)&(p.week<=w1)]
    out=[]
    for r in p.itertuples():
        d=r.desc; base=dict(game=r.game_id,week=int(r.week),desc=d)
        passing = isinstance(r.passer_player_name,str) and r.pass_attempt==1 and r.interception!=1 and r.td_team==r.posteam
        def add(kind,pts,name,team,role):
            out.append({**base,'kind':kind,'pts':pts,'name':name,'num':num(d,name),'team':team,'role':role})
        if r.touchdown==1 and isinstance(r.td_player_name,str):
            if passing and r.td_player_name!=r.passer_player_name:
                add('TD',6,r.td_player_name,r.td_team,'receiver'); add('TD',6,r.passer_player_name,r.posteam,'passer')
            else: add('TD',6,r.td_player_name,r.td_team,'scorer')
        if r.field_goal_result=='made': add('FG',3,r.kicker_player_name,r.posteam,'kicker')
        if r.extra_point_result=='good': add('XP',1,r.kicker_player_name,r.posteam,'kicker')
        if r.two_point_conv_result=='success':
            if isinstance(r.receiver_player_name,str): add('2PT',2,r.receiver_player_name,r.posteam,'receiver'); add('2PT',2,r.passer_player_name,r.posteam,'passer')
            else: add('2PT',2,r.rusher_player_name,r.posteam,'scorer')
        if r.safety==1: add('SAF',2,r.safety_player_name,r.defteam,'scorer')
        if r.defensive_two_point_conv==1: add('D2PT',2,None,r.defteam,'scorer')
    C=pd.DataFrame(out)
    g=p.groupby('game_id').agg(h=('home_score','first'),a=('away_score','first'))
    return C, int(g.h.sum()+g.a.sum())
def under(C, rule):
    """Each credit's points under a rule; passer credits are 0 (scorer), 6/2 (both), and receiver/passer halve (split)."""
    x=C.copy()
    if rule=='scorer': x.loc[x.role=='passer','pts']=0
    if rule=='split':
        x.loc[x.role.isin(['receiver','passer']),'pts']=x.loc[x.role.isin(['receiver','passer']),'pts']/2
    return x
