"""The speakers in one mixed track: the owner (mic) and each agent (steady synthetic voices). An ECAPA embedding per 1.5 s window (0.5 s hop)
over the voiced parts, two clusters, then each heard word takes the label of
the windows it overlaps. Writes words.json: [{text, startMs, endMs, who}].

Usage: python diarize.py <mono16.wav> <whisper.json> <out.json> [speakers, default 2]
Which cluster is whom is read off the transcript afterwards; a synthetic voice is usually the tighter cluster.
"""
import json, sys

import numpy as np
import soundfile as sf
import torch
from sklearn.cluster import AgglomerativeClustering
from speechbrain.inference.speaker import EncoderClassifier

wav, wjson, out = sys.argv[1:4]
SPEAKERS = int(sys.argv[4]) if len(sys.argv) > 4 else 2  # the owner and each agent
x, sr = sf.read(wav)
assert sr == 16000
raw = json.load(open(wjson))
words = [{"text": w["word"].strip(), "startMs": round(w["start"] * 1000), "endMs": round(w["end"] * 1000)}
         for s in raw["segments"] for w in s.get("words", []) if w["word"].strip()]

enc = EncoderClassifier.from_hparams(source="speechbrain/spkrec-ecapa-voxceleb", savedir="ecapa", run_opts={"device": "cpu"})
WIN, HOP = int(1.5 * sr), int(0.5 * sr)
# windows only where speech was heard
spans = [(w["startMs"] * 16, w["endMs"] * 16) for w in words]
speech = np.zeros(len(x), bool)
for a, b in spans:
    speech[a:b] = True
starts = [i for i in range(0, len(x) - WIN, HOP) if speech[i:i + WIN].mean() > 0.6]
embs = []
with torch.no_grad():
    for k in range(0, len(starts), 64):
        batch = torch.tensor(np.stack([x[i:i + WIN] for i in starts[k:k + 64]]), dtype=torch.float32)
        embs.append(enc.encode_batch(batch).squeeze(1).numpy())
E = np.concatenate(embs)
E = E / np.linalg.norm(E, axis=1, keepdims=True)
lab = AgglomerativeClustering(n_clusters=SPEAKERS, metric="cosine", linkage="average").fit_predict(E)
# per sample, the label of covering windows (vote)
votes = np.zeros((len(x) // HOP + 2, 2))
for i, l in zip(starts, lab):
    for h in range(i // HOP, (i + WIN) // HOP):
        votes[h, l] += 1
for w in words:
    a, b = w["startMs"] * 16 // HOP, max(w["startMs"] * 16 // HOP + 1, w["endMs"] * 16 // HOP)
    v = votes[a:b + 1].sum(0)
    w["who"] = int(v.argmax()) if v.sum() > 0 else -1
# the cluster whose windows are tighter (a steady synthetic voice) is the interviewer
spread = [float(np.mean(1 - E[lab == c] @ E[lab == c].mean(0) / np.linalg.norm(E[lab == c].mean(0)))) for c in (0, 1)]
json.dump({"words": words, "clusterSpread": spread, "windows": len(starts)}, open(out, "w"))
print("windows", len(starts), "per cluster", np.bincount(lab), "spread", spread)
