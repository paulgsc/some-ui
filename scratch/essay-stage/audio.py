"""Each piece cut from its source, the owner's through RNNoise (conditionTake's model), stretched
pitch-preserving by its voice's factor, then laid on one track per voice at its essay time: the
owner's take (ow), each agent, the asides and narration (tb), and each of the owner's phone clips
(ph-<name>), which run.sh levels on its own since each comes from another mic.
Usage: python audio.py <essay.json> <cut.json> <rnnoise model> <out dir>   (run from the essay's folder)"""
import json, sys, subprocess, os
import numpy as np, soundfile as sf
cfg, cut, rnnn, out = sys.argv[1:5]
E = json.load(open(cfg))
take = E["take"]["raw"]
PHONE = {name: p["audio"] for name, p in E["phone"].items()}
os.makedirs(out + "/p", exist_ok=True)
C = json.load(open(cut)); SR = 48000
tracks = {k: np.zeros(int((C["dur"] + 1) * SR), np.float32) for k in ["ow", "tb", *E["take"]["agents"], *(f"ph-{p}" for p in PHONE)]}
for tt in C["turns"]:
    if tt["who"] == "demo": continue
    src = PHONE.get(tt["src"]) or (tt["file"] if tt["src"] == "tin" else take)
    for k, p in enumerate(tt["pieces"]):
        f = f"{out}/p/{str(tt['n']).zfill(2)}_{k:02d}.wav"
        chain = [f"atrim={p['a']}:{p['b']}", "asetpts=N/SR/TB"]
        if tt["who"] == "ow":
            chain.append(f"arnndn=m={rnnn}")
        if tt["who"] != "tb": chain += [f"rubberband=tempo={p['f']}:pitchq=quality:formant=preserved:transients=mixed", "afade=t=in:d=0.012", "areverse,afade=t=in:d=0.02,areverse"]
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-ac", "1", "-af", ",".join(chain), "-ar", str(SR), f], check=True)
        y, _ = sf.read(f, dtype="float32")
        i = int(p["t0"] * SR); tracks[f"ph-{tt['src']}" if tt["src"] in PHONE else tt["who"]][i:i + len(y)] += y
for k, v in tracks.items():
    sf.write(f"{out}/{k}.wav", v, SR, subtype="FLOAT")
print("ok")
