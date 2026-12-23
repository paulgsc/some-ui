#!/bin/bash
S=/tmp/claude-0/-home-user-some-ui/d9516fe1-5e15-587b-8708-6e33141da641/scratchpad
for i in 0 1 2 3 4 5; do node $S/ipep/shoot.js $S/fe/frames $((i*1210)) $(((i+1)*1210)) 2 & done; wait; ls $S/fe/frames/*.png | wc -l
