# Word times for every line of cut B (whisper, then the script's tokens mapped onto them in build.py).
import json, sys
sys.path.insert(0, sys.argv[1] + '/ipep')
from align import words_of, guard
from faster_whisper import WhisperModel
S = sys.argv[1]; m = WhisperModel(f'{S}/wmodel', device='cpu', compute_type='int8')
out = {}
for l in json.load(open(f'{S}/fm/ed/podcast-B.json')):
    f = f"{S}/fm/ed/{l['id']}.wav" if l['who'] == 'mochi' else f"{S}/fm/ed/tin/{l['id']}.wav"
    out[l['id']] = words_of(m, f, 'Niners, 49ers, play by play, fourth down, overtime.')
    if l['who'] != 'mochi' and not guard(l['text'], out[l['id']]): print('CHECK', l['id'], '|', ' '.join(w['w'] for w in out[l['id']]))
json.dump(out, open(f'{S}/fe/words.json', 'w')); print(len(out), 'lines')
