# Writes fixture/log.js from a GitHub Actions job's public log.
# usage: gh api repos/paulgsc/some-ui/actions/jobs/<job>/logs > job.txt
#        python3 -I make-log.py job.txt log.js [max-lines-in-largest-step]
import json, re, sys
src, out = sys.argv[1], sys.argv[2]
cap = int(sys.argv[3]) if len(sys.argv) > 3 else 30000
ts = re.compile(r'^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ')
steps, cur = [], {'name': 'Set up job', 'lines': []}
for l in open(src, encoding='utf-8', errors='replace').read().split('\n'):
    l = ts.sub('', l)
    if l.startswith('##[group]'):
        if cur['lines']: steps.append(cur)
        cur = {'name': l[9:][:120], 'lines': []}
    elif not l.startswith('##[endgroup]'):
        cur['lines'].append(l[:400])
steps.append(cur)
big = max(steps, key=lambda s: len(s['lines'])); big['lines'] = big['lines'][:cap]
open(out, 'w').write('window.LOG=' + json.dumps(steps) + ';')
print(len(steps), 'steps,', sum(len(s['lines']) for s in steps), 'lines; largest:', big['name'])
