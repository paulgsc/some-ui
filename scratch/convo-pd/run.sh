#!/bin/bash
# usage: run.sh FROM TO [OUTDIR]  (env ONLY=k1,k2 for samples)
set -e
cd /home/user/some-ui
python3 /tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/ep/patch.py >/dev/null
python3 - <<'PY'
p='/home/user/some-ui/packages/some-styles/src/brand/host-role.ts'; s=open(p).read()
a='anxious: { toward: "#eef1f4", amount: 0.45 }'; assert a in s; open(p,'w').write(s.replace(a,'anxious: { toward: "#fff1a0", amount: 0.6 }'))
PY
cp /tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/ipep/ipep.ts packages/video-render/src/__ipep.ts; cp /tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad/ipep/moments-lib.ts packages/video-render/src/__moments-lib.ts
(cd packages/video-render && S=/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad npx tsx src/__ipep.ts "$@" 2>&1 | grep -v npm | tail -3) || true
rm -f packages/video-render/src/__ipep.ts packages/video-render/src/__moments-lib.ts
git checkout -q packages/some-styles/src/brand/host-role.ts
