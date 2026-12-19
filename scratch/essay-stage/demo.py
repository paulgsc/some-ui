"""The demo day: a promo recording, chapter by chapter, each played as fast as its narration allows (at
most maxSpeed, never under 1x; where lines need more room than the chapter has at 1x, its last frame
holds; a chapter in trimToNarration ends with its narration instead of on silent footage). Writes the
demo clip and where each narration line lands in it.
Usage: python demo.py <essay.json>   (run from the essay's folder; writes demo.clip and demo.plan)"""
import json, os, subprocess, sys
import soundfile as sf
E = json.load(open(sys.argv[1]))["demo"]
LEAD_S, GAP_S, TAIL_S = 0.5, 0.4, 0.8  # before the first line, between lines, after the last
work = os.path.splitext(E["clip"])[0] + "_parts"
os.makedirs(work, exist_ok=True)
plan, t, parts = [], 0.0, []
for k, (name, a, b, ids) in enumerate(E["chapters"]):  # [chapter, promo from, promo to, narration line numbers]
    durs = [sf.info(f"{E['lines']}/t{i:03d}.wav").duration for i in ids]
    need = LEAD_S + sum(durs) + GAP_S * (len(durs) - 1) + TAIL_S
    speed = min(E["maxSpeed"], max(1.0, (b - a) / need))
    played = (b - a) / speed
    if name in E.get("trimToNarration", []) and played > need:
        b = round(a + need * speed, 2)
        played = (b - a) / speed
    hold = max(0.0, need - played)
    c = {"chapter": name, "promo": [a, b], "speed": round(speed, 3), "t0": round(t, 3), "dur": round(played + hold, 3), "hold": round(hold, 3), "lines": []}
    lt = t + LEAD_S
    for i, d in zip(ids, durs):
        c["lines"].append({"id": i, "file": f"{E['lines']}/t{i:03d}.wav", "t0": round(lt, 3), "t1": round(lt + d, 3)})
        lt += d + GAP_S
    plan.append(c)
    t += played + hold
    seg = os.path.abspath(f"{work}/{k}.mp4")
    vf = f"trim={a}:{b},setpts=(PTS-STARTPTS)/{speed},fps=25" + (f",tpad=stop_mode=clone:stop_duration={hold:.3f}" if hold > 0 else "")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", E["promo"], "-an", "-vf", vf, "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", seg], check=True)
    parts.append(seg)
lst = f"{work}/list.txt"
open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", E["clip"]], check=True)
real = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", E["clip"]], capture_output=True, text=True).stdout)
json.dump({"dur": round(real, 3), "chapters": plan}, open(E["plan"], "w"), indent=1)
for c in plan:
    print(f"{c['chapter']:15s} {c['speed']}x hold {c['hold']}s {c['dur']}s")
print("demo", round(real, 2), "s")
