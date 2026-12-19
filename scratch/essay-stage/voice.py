"""Voice the turns: Tin Bird in Chatterbox-Turbo as pinned (git ab55923,
weights 749d1c1, seed 0), Mochi's stand-in in Kokoro (af_heart, the podcast
policy's voice). Only turns whose file is missing are said, so a re-voice is
`rm` the turn's file and run again.

Usage: python voice.py <ep-dir> [only-ids...]
"""
import os, sys

import numpy as np
import soundfile as sf
import torch

EP = sys.argv[1]
ONLY = set(sys.argv[2:])
sys.path.insert(0, EP)
from turns import TURNS  # noqa: E402
REWORD = {}
if os.path.exists(os.path.join(EP, "reword.py")):
    from reword import REWORD  # noqa: E402

lines = os.path.join(EP, "lines")
takes = os.path.join(EP, "takes")
os.makedirs(lines, exist_ok=True)
os.makedirs(takes, exist_ok=True)

rows = []
n = 0
for row in TURNS:
    if row[0] == "chapter":
        continue
    n += 1
    tid = f"t{n:03d}"
    said = REWORD.get(tid, row[1])
    rows.append((tid, row[0], said))

def path_of(r):
    return os.path.join(takes, f"m{r[0][1:]}.wav") if r[1] == "mo" else os.path.join(lines, f"{r[0]}.wav")


todo = [r for r in rows if (not ONLY or r[0] in ONLY) and not os.path.exists(path_of(r))]
print(f"{len(todo)} to say")

tb = [r for r in todo if r[1] == "tb"]
mo = [r for r in todo if r[1] in ("mo", "sp")]
KOKORO = {"mo": "af_heart", "sp": "am_michael"}

if tb:
    from huggingface_hub import snapshot_download
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    path = snapshot_download(repo_id="ResembleAI/chatterbox-turbo", revision="749d1c1a46eb10492095d68fbcf55691ccf137cd",
                             allow_patterns=["*.safetensors", "*.json", "*.txt", "*.pt", "*.model", "*.yaml"])
    model = ChatterboxTurboTTS.from_local(path, "cpu")
    for tid, _, said in tb:
        torch.manual_seed(0)
        wav = model.generate(said)
        sf.write(os.path.join(lines, f"{tid}.wav"), wav.squeeze(0).cpu().numpy(), model.sr)
        print("said", tid, flush=True)

if mo:
    from kokoro import KPipeline
    pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    for r in mo:
        tid, who, said = r
        # am_michael says "Machi": a pronunciation hint, in the voice only (the
        # captions show the script's words).
        spoken = said.replace("Mochi", "[Mochi](/mˈOʧi/)") if who == "sp" else said
        parts = [np.asarray(a) for _, _, a in pipe(spoken, voice=KOKORO[who], speed=1.0)]
        sf.write(path_of(r), np.concatenate(parts), 24000)
        print("said", tid, flush=True)
