"""The owner's pickups: one phone recording holding several clips, each spoken after its label ("abstract",
"answer one" …), split into one phone clip per label for essay.json's "phone". Each clip is 48 kHz mono
from the raw recording (no cleanup: audio.py runs the owner's chain on it), with its words re-timed to
the clip, the way the pipeline reads any phone clip. A label the recording doesn't hold just isn't made.
Usage: python pickups.py <recording> <out dir> <label>=<name> ...   e.g. "answer one"=a1
Writes <out dir>/<name>.48k.wav and <name>.json (whisper's segments with words), and prints each clip."""
import json
import os
import re
import subprocess
import sys

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

src, out = sys.argv[1:3]
LABELS = [a.split("=", 1) for a in sys.argv[3:]]
os.makedirs(out, exist_ok=True)
mono = os.path.join(out, "_all.48k.wav")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "48000", mono], check=True)
x, sr = sf.read(mono, dtype="float32")
x16 = x[:: 3]  # 48 kHz to 16 kHz for the transcriber, by an exact factor
m = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=4)
segs, _ = m.transcribe(x16, beam_size=5, word_timestamps=True, vad_filter=False, condition_on_previous_text=False)
W = [(w.word.strip(), w.start, w.end) for s in segs for w in s.words]
n = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
toks = [n(w[0]) for w in W]
NUM = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6"}


def find(label):
    """Where the label is said: the index after its last word, matching "one" and "1" alike."""
    want = [NUM.get(t, t) for t in (n(x) for x in label.split())]
    have = [NUM.get(t, t) for t in toks]
    hits = [i for i in range(len(have)) if have[i : i + len(want)] == want]
    return hits[0] + len(want) if hits else None


marks = sorted((i, name) for label, name in LABELS if (i := find(label)) is not None)
starts = {i - len(l.split()) for l, _ in LABELS if (i := find(l)) is not None}
for k, (i, name) in enumerate(marks):
    j = marks[k + 1][0] - len([l for l, nm in LABELS if nm == marks[k + 1][1]][0].split()) if k + 1 < len(marks) else len(W)
    words = W[i:j]
    if not words:
        continue
    a, b = max(0.0, words[0][1] - 0.25), words[-1][2] + 0.4
    sf.write(os.path.join(out, f"{name}.48k.wav"), x[int(a * sr) : int(b * sr)], sr)
    doc = {"segments": [{"start": 0.0, "end": b - a, "text": " ".join(w[0] for w in words),
                         "words": [{"word": " " + w[0], "start": w[1] - a, "end": w[2] - a} for w in words]}]}
    json.dump(doc, open(os.path.join(out, f"{name}.json"), "w"))
    print(f"{name}: {b - a:.1f} s · {' '.join(w[0] for w in words)[:160]}")
missing = [name for label, name in LABELS if find(label) is None]
if missing:
    print("not in the recording:", ", ".join(missing))
