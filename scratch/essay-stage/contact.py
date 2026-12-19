"""Contact sheets of an edit for the review panel: the stage frames frames.mjs drew (one every 10 s,
named f<seconds>.jpg), each cutaway laid into its window, 30 to a sheet.
Usage: python contact.py cuts.json frames-dir out-prefix"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw
K = json.load(open(sys.argv[1])); F = sys.argv[2]; out = sys.argv[3]
def frame(t):
    im = Image.open(f"{F}/f{t}.jpg").convert("RGB")
    for c in K:
        if c["at"] <= t < c["at"] + c["dur"]:
            X, Y, W, H = c.get("win", (600, 230, 1188, 716))
            if c["kind"] == "still":
                p = Image.open(c["file"]).convert("RGB")
            else:
                png = os.path.join(F, "_cut.png")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(max(0, (t - c["at"]) * c.get("speed", 1))), "-i", c["file"], "-frames:v", "1", png], check=True)
                p = Image.open(png).convert("RGB")
            p.thumbnail((W, H)); bg = Image.new("RGB", (W, H), (5, 7, 10)); bg.paste(p, ((W - p.width) // 2, (H - p.height) // 2)); im.paste(bg, (X, Y))
    d = ImageDraw.Draw(im); d.rectangle((0, 0, 230, 70), fill=(0, 0, 0)); d.text((12, 12), "%d:%02d" % (t // 60, t % 60), fill=(255, 255, 0), font_size=48)
    return im.resize((640, 360))
ts = sorted(int(f[1:-4]) for f in os.listdir(F) if f.startswith("f") and f.endswith(".jpg"))  # the frames frames.mjs drew
for s in range(0, len(ts), 30):
    part = ts[s:s + 30]; sheet = Image.new("RGB", (640 * 5, 360 * 6))
    for i, t in enumerate(part): sheet.paste(frame(t), ((i % 5) * 640, (i // 5) * 360))
    sheet.save(f"{out}{s // 30 + 1}.jpg", quality=85)
print("ok")
