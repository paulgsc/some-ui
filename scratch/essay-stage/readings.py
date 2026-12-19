"""Each speaker's raw voice, read on its own: the take's spans for one diarized label, joined end to end
from the raw 48 kHz mix (no cleanup, no gain: VOICE-LAB's thresholds are relative to the take's own
level), written as mono f32 for lab-read.js, with the map back to take time that stagedata.js reads.
Usage: python readings.py <raw48.wav> <spans.json> <label> <out-prefix>   (writes <prefix>.f32, <prefix>.map.json)"""
import json, sys
import numpy as np, soundfile as sf
raw, spans, label, prefix = sys.argv[1:5]
x, sr = sf.read(raw)
x = (x.mean(axis=1) if x.ndim > 1 else x).astype(np.float32)
S = json.load(open(spans))[label]
parts, m, t = [], [], 0.0
for a, b in S:
    parts.append(x[int(a * sr):int(b * sr)])
    m.append([round(t, 3), a, b])
    t += b - a
np.concatenate(parts).tofile(prefix + ".f32")
json.dump(m, open(prefix + ".map.json", "w"))
print(label, round(t, 1), "s")
