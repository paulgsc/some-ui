"""An edit as a timed transcript for the time-wasting review panel: every turn with its time, length,
speaker and words, and what is on screen while it plays.
Usage: python panel.py <essay.json> <cut.json> <cuts.json> <demo plan.json or -> <out.md>"""
import json, sys
E = json.load(open(sys.argv[1]))
C = json.load(open(sys.argv[2])); K = json.load(open(sys.argv[3])); D = json.load(open(sys.argv[4])) if sys.argv[4] != "-" else None
mm = lambda x: "%d:%02d" % (int(x) // 60, int(x) % 60)
WHO = {"ow": "OWNER (their own voice)", "iv": "INTERVIEWER (Claude voice mode, drawn as a robot bird in a bow tie)",
       "tb": E.get("cast", {}).get("asides", {}).get("panel", "NARRATOR (synthetic voice, drawn as a robot bird)"), "demo": "(no voice)"}
SHOWS = E["panel"]["shows"]  # what each cutaway shows, in words a reviewer can follow
def screen(t0, t1):
    out = []
    for c in K:
        if c["at"] < t1 and c["at"] + c["dur"] > t0:
            if c["name"] == "demo":
                chs = [ch["chapter"] for ch in D["chapters"] if C_demo0 + ch["t0"] < t1 and C_demo0 + ch["t0"] + ch["dur"] > t0]
                out.append("the app's demo-day screen recording, chapter(s): " + ", ".join(chs))
            else:
                q = E.get("quotes", {}).get(c["name"])
                what = SHOWS.get(c["name"]) or (f"a pull-quote card ({q[0]}): \"{q[1]}\"" if q else c["name"])
                out.append(f"{what} from {mm(c['at'])} for {c['dur']:.0f} s")
    return "; ".join(out) or "the stage only: a small flame creature (it reacts to how the owner's voice sounds) between a round orange character (lip-syncs the owner) and the robot bird; a 'still listening %' score"
C_demo0 = next((t["pieces"][0]["t0"] for t in C["turns"] if t["who"] == "demo"), None)
L = ["# The essay's edit, as timed turns", "",
     f"Running time {mm(C['dur'])}. Voices are sped up (owner {C['speed']['ow']}x). Captions show the words on screen. The last 6 s are an end card.", ""]
k = 0
for t in sorted(C["turns"], key=lambda t: t["pieces"][0]["t0"]):
    t0, t1 = t["pieces"][0]["t0"], t["pieces"][-1]["t1"]
    k += 1
    words = t.get("text") or " ".join(w[0] for p in t["pieces"] for w in p["words"])
    if t["who"] == "demo": words = "(the app's screen recording of a made-up day plays; the NARRATOR lines below play over it)"
    L += [f"**T{k}** {mm(t0)}–{mm(t1)} ({t1 - t0:.1f} s) · {WHO[t['who']]}", f"On screen: {screen(t0, t1)}", f"> {words}", ""]
L += [f"**End card** {mm(C['end'][0])}–{mm(C['end'][1])}: who made what, the listener score, the speeds."]
open(sys.argv[5], "w").write("\n".join(L)); print(k, "turns")
