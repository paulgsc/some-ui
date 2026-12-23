# The board's fit rule: one line at the largest size that fits; else two balanced lines; else refused. Measured, not guessed.
import json, subprocess, sys
import os; D=os.environ['D']
INNER = 288 - 2 * 14          # the board's width less its padding, in the frame's units
ONE, TWO = [20, 18, 16], [16, 15, 14]
items = json.load(open(f'{D}/board_items.json'))
def splits(s):
    w = s.split(); out = []
    for i in range(1, len(w)):
        a, b = ' '.join(w[:i]), ' '.join(w[i:])
        if a.endswith('·'): a = a[:-1].rstrip()
        if b.startswith('·'): b = b[1:].lstrip()
        out.append((a, b))
    return out
need = set()
for it in items:
    need.add(it['text']); need.add(it['tag']) if it['tag'] else None
    for a, b in splits(it['text']): need |= {a, b}
json.dump(sorted(need), open(f'{D}/measure_in.json', 'w'))
subprocess.run(['node', f'/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/ipep/measure.js', f'{D}/measure_in.json', f'{D}/measure_out.json'], check=True)
W = json.load(open(f'{D}/measure_out.json'))
fit = {}; refused = []
for it in items:
    s = it['text']; got = next(([s], z) for z in ONE if W[s][str(z)] <= INNER) if any(W[s][str(z)] <= INNER for z in ONE) else None
    if not got:
        best = None
        for z in TWO:
            ok = [(a, b) for a, b in splits(s) if W[a][str(z)] <= INNER and W[b][str(z)] <= INNER]
            if ok: best = (list(min(ok, key=lambda p: (f'{p[0]} · {p[1]}' != s, abs(W[p[0]][str(z)] - W[p[1]][str(z)])))), z); break
        got = best
    if not got: refused.append(s); continue
    fit[s] = {'lines': got[0], 'size': got[1], 'widest': max(W[l][str(got[1])] for l in got[0])}
json.dump(fit, open(f'{D}/board_fit.json', 'w'), indent=1)
for s, f in fit.items(): print(f"{f['size']}px {len(f['lines'])} line(s), widest {f['widest']:.0f}/{INNER}: {' / '.join(f['lines'])}")
if refused: print('REFUSED (no allowed size fits):', refused); sys.exit(1)
