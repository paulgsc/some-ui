"""Lays each cutaway into its window on the stage video, its tag over it, and puts the mix under it.
Usage: python compose.py <stage.mp4> <cuts.json> <mix.wav> <out.mp4>   (run from the essay's folder)"""
import json, subprocess, sys
stage, cuts, mix, out = sys.argv[1:5]
C = json.load(open(cuts))
WINDOW = (600, 230, 1188, 716)  # the cutaway window when a cutaway names none: right of Mochi, under the score
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
args = ["ffmpeg", "-v", "error", "-y", "-i", stage, "-i", mix]
fc, last = [], "0:v"
for k, c in enumerate(C, 2):
    d = c["dur"]
    X, Y, W, H = c.get("win", WINDOW)
    if c["kind"] == "still":
        args += ["-loop", "1", "-framerate", "25", "-t", str(d), "-i", c["file"]]
        sc = f"scale={W}:{H}"
    elif c["kind"] == "promo":
        args += ["-i", c["file"]]
        sc = f"setpts=PTS/{c['speed']},fps=25,trim=duration={d},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x05070a"
    else:
        args += ["-t", str(d), "-i", c["file"]]
        sc = f"fps=25,scale=-2:{H},pad={W}:{H}:(ow-iw)/2:0:color=0x05070a"
    fc.append(f"[{k}:v]{sc},format=yuva420p,fade=in:st=0:d=0.25:alpha=1,fade=out:st={max(0, d - 0.25):.2f}:d=0.25:alpha=1,setpts=PTS-STARTPTS+{c['at']}/TB[c{k}]")
    fc.append(f"[{last}][c{k}]overlay={X}:{Y}:eof_action=pass[o{k}]")
    last = f"o{k}"
# a cutaway's tag (a sped-up demo says so) sits over the picture, not under it
for c in C:
    if c.get("tag"):
        X, Y = c.get("win", WINDOW)[:2]
        txt = c["tag"].replace(":", "\\:").replace("'", "")
        fc.append(f"[{last}]drawtext=fontfile={FONT}:text='{txt}':fontcolor=0xf5b75b:fontsize=24:box=1:boxcolor=0x0a0e24e6:boxborderw=10:x={X + 16}:y={Y + 16}:enable='between(t,{c['at']},{c['at'] + c['dur']})'[t{last}]")
        last = f"t{last}"
args += ["-filter_complex", ";".join(fc), "-map", f"[{last}]", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out]
subprocess.run(args, check=True)
print("ok")
