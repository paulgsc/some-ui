#!/bin/sh
# One essay, end to end, from its folder's essay.json: cut list, audio, stage data, cutaways, the stage
# page, frames, the composed video. Each step's inputs are named in README.md.
# Usage: sh run.sh <essay folder>   with LAB (VOICE-LAB's lab/, built) and RNNOISE (video-render's sh.rnnn) set.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$1"
PY=${PY:-python3}
: "${LAB:?set LAB to VOICE-LAB's lab folder (python3 build.py lab writes lab/out/index.html)}"
: "${RNNOISE:?set RNNOISE to packages/video-render/src/rnnoise/sh.rnnn}"
mkdir -p build final
AGENTS=$($PY -c "import json;print(' '.join(json.load(open('essay.json'))['take']['agents']))")
PHONES=$($PY -c "import json;print(' '.join(json.load(open('essay.json')).get('phone', {})))")
grep -q '"demo"' essay.json && $PY "$HERE/demo.py" essay.json
# pull-quote cards, from essay.json "quotes", drawn into the essay's folder (never into git)
grep -q '"quotes"' essay.json && $PY "$HERE/quotes.py" essay.json quotes
$PY "$HERE/cut.py" essay.json build/cut.json
rm -rf build/p && $PY "$HERE/audio.py" essay.json build/cut.json "$RNNOISE" build
# Each voice to -16 LUFS: the owner's take and each phone clip through a gentle compressor, the agents
# and Tin Bird lighter; then one mix under a limiter.
CMP="acompressor=threshold=-30dB:ratio=2.5:attack=8:release=160:knee=4"
cd build
MIX=""
sh "$HERE/level.sh" ow.wav l_ow.wav "highpass=f=75,$CMP"; MIX="$MIX l_ow.wav"
for p in $PHONES; do f="ph-$p.wav"; sh "$HERE/level.sh" "$f" "l_$f" "highpass=f=90,$CMP"; MIX="$MIX l_$f"; done
for who in $AGENTS; do sh "$HERE/level.sh" "$who.wav" "l_$who.wav" "highpass=f=60,acompressor=threshold=-24dB:ratio=2:attack=8:release=160"; MIX="$MIX l_$who.wav"; done
sh "$HERE/level.sh" tb.wav l_tb.wav "highpass=f=60"; MIX="$MIX l_tb.wav"
set -- $MIX; IN=""; for f in "$@"; do IN="$IN -i $f"; done
ffmpeg -v error -y $IN -filter_complex "amix=inputs=$#:normalize=0,alimiter=limit=0.89" -ar 48000 -c:a pcm_s16le mix.wav
cd ..
node "$HERE/stagedata.js" "$LAB" essay.json build build/stage.json
$PY "$HERE/cuts.py" essay.json build/cut.json build/cuts.json
# No monologue (C2453): one voice with an unchanged screen, or one speaker's long run, fails the build here.
$PY "$HERE/monologue.py" build/cut.json build/cuts.json
$PY "$HERE/mkstage.py" "$LAB/out/index.html" essay.json build/stage.json build/cuts.json build/essay.html
[ -n "$STOP_BEFORE_RENDER" ] && exit 0
N=$($PY -c "import json,math;print(math.ceil(json.load(open('build/stage.json'))['dur']*25))")
A=$((N / 3)); B=$((2 * N / 3))
node "$HERE/render.mjs" "$PWD/build/essay.html" 0 $A build/s0.mp4 &
node "$HERE/render.mjs" "$PWD/build/essay.html" $A $B build/s1.mp4 &
node "$HERE/render.mjs" "$PWD/build/essay.html" $B $N build/s2.mp4 &
wait
printf "file 's0.mp4'\nfile 's1.mp4'\nfile 's2.mp4'\n" > build/s.txt
ffmpeg -v error -y -f concat -safe 0 -i build/s.txt -c copy build/stage.mp4
$PY "$HERE/compose.py" build/stage.mp4 build/cuts.json build/mix.wav "final/${OUT:-essay}.mp4"
