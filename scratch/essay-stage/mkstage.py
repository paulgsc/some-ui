"""The essay's stage page: VOICE-LAB's built "Keep it alive" page with its controls hidden, the canvas
fixed at 1920x1080, and drawAt(t) drawing one frame of the essay from the stage data: Ember on the
owner's raw reading, Mochi speaking the owner's syllables, Tin Bird by the fire speaking the agents'
(in the presenter's costume) and its own lines (bare), each beak and mouth following its own voice;
then captions, the voice label, the title and end cards (their words from essay.json "cards") and
each cutaway's frame (compose.py lays the picture in).
Usage: python mkstage.py <VOICE-LAB lab/out/index.html> <essay.json> <stage.json> <cuts.json> <out.html>
(run from the essay's folder: Tin Bird's frames are read from cast/, made by cast.mjs)
"""
import json, sys
src, cfg, stage, cuts, out = sys.argv[1:6]
E = json.load(open(cfg))
# The essay's own words on screen: its cards and the voice label (essay.json "cards"); none in this code.
CARDS = E["cards"]
s = open(src).read()
def rep(a, b):
    global s
    assert a in s, a[:80]
    s = s.replace(a, b, 1)
rep("</style>", "html,body{margin:0;background:#0a0e24} main>*:not(.stage){display:none!important} main{padding:0!important;margin:0!important;max-width:none!important} .stage{position:fixed!important;left:0;top:0;width:1920px!important;height:1080px!important;margin:0!important;border-radius:0!important} .busy{display:none!important}</style>")
rep('const head = COND[f.c].say;', 'const head = f.c === "agent" ? (inSpan(D.iv, chip.t) ? "Tin Bird asks" : inSpan(D.tin, chip.t) ? (inSpan(D.demo, chip.t) ? "Tin Bird walks the demo day" : "Tin Bird\'s aside") : inSpan(D.demo, chip.t) ? "A demo day" : "Resting") : COND[f.c].say;')
rep("const T = motion(t, fx), cx = W*0.6", "const T = motion(t, fx), cx = W*0.5")
rep("const x = W*0.14 - sz/2, y = gy - sz*0.92", "const x = W*0.3 - sz/2, y = gy - sz*0.92")
t0 = s.index("function tin(W,Ht,t,f,at,acts){"); t1 = s.index("function chip(W,Ht,f,acts){")
s = s[:t0] + "function tin(W,Ht,t,f,at,acts){ tinAt(W,Ht,t,f,at,acts); }\n" + s[t1:]
tail = s.index('read(Float32Array.from(sample.data), sample.sr, "Reading the sample')
end = s.index("requestAnimationFrame(draw);\n}", tail)
inject = r"""
const D = __DATA__;
const CUTS = __CUTS__;
const CARDS = __CARDS__;
const inSpan = (S, t) => S.some(([a, b]) => t >= a && t < b);
const TIMG = __TIMG__;
const TINSPOKEN = D.tinSpoken.map(([t, prom], i, a) => ({startMs: Math.round((t-0.06)*1000), endMs: Math.round(Math.min(t+0.1, i+1 < a.length ? a[i+1][0]-0.06 : t+0.1)*1000), stress: clamp((prom-3)/15)}));
// Tin Bird by the fire, right of Ember: in the presenter's costume as the interviewer (Claude's voice mode),
// bare for its own synthetic asides, its beak following whichever voice is its own (the owner's call).
function tinAt(W, Ht, t, f, at, acts){
  const inIv = inSpan(D.iv, t), inTb = inSpan(D.tin, t);
  const bare = inTb || t < D.iv[0][0] || t >= D.end[0];
  const live = HostLive.livenessAt("tin-owlet", TINSPOKEN, 11, t*1000), b = live.body;
  const m = inIv || inTb ? live.mouth : 0, k = Math.max(0, Math.min(3, Math.round(m*3)));
  const img = TIMG[bare ? "bare" : "presenter"][k], sz = Ht*0.24, gy = Ht*0.86;
  const x = W*0.7 - sz/2, y = gy - sz*0.92 + Math.sin(t*1.9)*Ht*0.005;
  g.save(); g.translate(x + sz/2 + (b.dx||0)*sz/96, y + sz*0.875 + (b.dy||0)*sz/96); g.rotate((b.rot||0)*Math.PI/180); g.scale(b.sx||1, b.sy||1);
  g.drawImage(img, -sz/2, -sz*0.875, sz, sz); g.restore();
  const rx = W - W*0.03;
  g.fillStyle = "#eef0ff"; g.font = `600 ${Math.round(Ht*0.045)}px Fredoka, sans-serif`; g.textAlign = "right";
  g.fillText(`${f.score} pts  ×${f.mult}`, rx, Ht*0.08);
  g.font = `600 ${Math.round(Ht*0.03)}px Nunito, sans-serif`; g.fillStyle = "#a9b0d8";
  g.fillText(`${f.comebacks} comeback${f.comebacks===1?"":"s"} · ${f.outs} out${f.outs===1?"":"s"} · ${f.ums} um${f.ums===1?"":"s"} · kept by Tin Bird`, rx, Ht*0.13);
  const dry = acts.find(a => a.e.kind === "dryOut");
  if (dry){ g.font = `700 ${Math.round(Ht*0.05)}px Fredoka, sans-serif`; g.fillStyle = "#ff5d73"; g.textAlign = "center"; g.fillText(`${Math.min(dry.age, dry.e.len).toFixed(1)} s`, at[0], at[1] + at[2]*2.3 + Ht*0.03); }
}
take = {F: D.F, pops: D.pops, evs: D.evs, dur: D.dur, agent: D.agent, popDone: new Set(), ret: {curve: D.ret}};
take.spoken = D.spoken.map(([t, prom], i, a) => ({startMs: Math.round((t-0.06)*1000), endMs: Math.round(Math.min(t+0.1, i+1 < a.length ? a[i+1][0]-0.06 : t+0.1)*1000), stress: clamp((prom-3)/15)}));
stage.width = 1920; stage.height = 1080;
const CAPCOL = {ow: "#fff1cf", iv: "#d9c8ff", tb: "#a8f0dc"};
function wrap(txt, maxW){ const out = []; let line = ""; for (const w of txt.split(" ")){ const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line){ out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function band(lines, col, W, Ht){
  if (!lines.length) return;
  g.font = "700 46px Nunito, sans-serif"; g.textAlign = "center";
  const lh = 58, h = lines.length*lh + 26, y0 = Ht - 34 - h;
  const w = Math.max(...lines.map(l => g.measureText(l).width)) + 60;
  g.fillStyle = "rgba(6,9,28,.78)"; g.beginPath(); g.roundRect(W/2 - w/2, y0, w, h, 18); g.fill();
  g.fillStyle = col; lines.forEach((l, i) => g.fillText(l, W/2, y0 + 13 + lh*(i+0.78)));
}
function captions(t, W, Ht){
  for (const [k, [a, b]] of D.tin.entries()) if (t >= a && t < b){
    const sents = D.tinText[k].match(/[^.:!?]+[.:!?]*/g).map(x => x.trim()).filter(Boolean);
    const tot = sents.reduce((n, x) => n + x.length, 0); let acc = 0, u = (t - a)/(b - a)*tot;
    for (const x of sents){ if (u < acc + x.length){ g.font = "700 46px Nunito, sans-serif"; band(wrap(x, 1500), CAPCOL.tb, W, Ht); return; } acc += x.length; }
    return;
  }
  let c = null; for (const x of D.caps) if (t >= x.a - 0.05 && t < x.b + 0.4) c = x;
  if (c){ g.font = "700 46px Nunito, sans-serif"; band(wrap(c.text, 1500), CAPCOL[c.who] || CAPCOL.iv, W, Ht); }
}
function card(t, [a, b], draw){
  if (b <= a || t < a - 0.4 || t >= b + 0.4) return;
  const u = Math.min(1, (t - (a - 0.4))/0.4, (b + 0.4 - t)/0.4);
  g.globalAlpha = 0.86*u; g.fillStyle = "#070a1c"; g.fillRect(0, 0, 1920, 1080); g.globalAlpha = u; draw(); g.globalAlpha = 1;
}
function essay(t, W, Ht){
  // the cutaway's frame: the clip or still is laid into it afterwards
  for (const c of CUTS) if (t >= c.at && t < c.at + c.dur){
    const u = Math.min(1, (t - c.at)/0.25, (c.at + c.dur - t)/0.25);
    const [wx, wy, ww, wh] = c.win || [600, 230, 1188, 716];
    g.globalAlpha = u; g.fillStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.roundRect(wx - 16, wy - 16, ww + 32, wh + 32, 24); g.fill();
    g.strokeStyle = "#f5b75b"; g.lineWidth = 4; g.beginPath(); g.roundRect(wx - 6, wy - 6, ww + 12, wh + 12, 18); g.stroke();
    g.globalAlpha = 1;
  }
  // who voices the costumed Tin Bird, the first time it speaks
  const m0 = D.iv[0];
  if (t >= m0[0] - 0.2 && t < m0[1] + 2.5){
    const u = Math.min(1, (t - m0[0] + 0.2)/0.3, (m0[1] + 2.5 - t)/0.4);
    g.globalAlpha = u; g.font = "700 30px Nunito, sans-serif"; g.textAlign = "left";
    const txt = CARDS.voiceLabel, w = g.measureText(txt).width + 40, x = Math.min(1920 - w - 40, 1344 - w/2), y = 560;
    g.fillStyle = "rgba(10,14,36,.85)"; g.beginPath(); g.roundRect(x, y, w, 52, 26); g.fill();
    g.strokeStyle = "#c3a6ff"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#e6dcff"; g.fillText(txt, x + 20, y + 35); g.globalAlpha = 1;
  }
  captions(t, W, Ht);
  card(t, D.title, () => {
    const T = CARDS.title;
    g.textAlign = "center"; g.fillStyle = "#f5b75b"; g.font = "600 30px Fredoka, sans-serif"; g.fillText(T.kicker, 960, 400);
    g.fillStyle = "#fff"; g.font = "600 96px Fredoka, sans-serif"; g.fillText(T.title, 960, 510);
    g.fillStyle = "#a9b0d8"; g.font = "600 34px Nunito, sans-serif"; g.fillText(T.sub, 960, 590);
    g.font = "600 26px Nunito, sans-serif"; g.fillText(`Both voices sped up, pitch kept: the owner ${D.speed.ow}×, the interviewer ${D.speed.iv}×`, 960, 650);
  });
  card(t, D.end, () => {
    const pct = Math.round(D.ret[Math.min(D.ret.length - 1, Math.floor(D.end[0]))]*100);
    g.textAlign = "left"; g.fillStyle = "#f5b75b"; g.font = "600 30px Fredoka, sans-serif"; g.fillText("WHO MADE THIS", 220, 250);
    g.fillStyle = "#fff"; g.font = "600 34px Nunito, sans-serif";
    const L = CARDS.credits;
    L.forEach(([a, b], i) => { g.fillStyle = "#fff"; g.font = "700 32px Nunito, sans-serif"; g.fillText(a, 220, 320 + i*84); g.fillStyle = "#a9b0d8"; g.font = "600 28px Nunito, sans-serif"; g.fillText(b, 220, 356 + i*84); });
    g.fillStyle = "#7fe0c3"; g.font = "700 34px Nunito, sans-serif"; g.fillText(`Still listening at the end, by Tin Bird's model: ${pct}%. A model, not a measurement.`, 220, 900);
    g.fillStyle = "#a9b0d8"; g.font = "600 26px Nunito, sans-serif"; g.fillText(`Both voices sped up, pitch kept: the owner ${D.speed.ow}×, the interviewer ${D.speed.iv}×. Pauses shortened.`, 220, 950);
  });
}
function drawAt(t){
  const f = frameAt(t), acts = f.c === "agent" ? [] : acting(t), fx = effects(acts), W = 1920, Ht = 1080;
  g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,W,Ht);
  const gy = sky(W,Ht,t,f,fx); const at = ember(W,Ht,t,f,fx,gy);
  mochi(W,Ht,t,f,gy,at,acts); tin(W,Ht,t,f,at,acts); chip.t = t; chip(W,Ht,f,acts); pops(W,Ht,t,at); essay(t, W, Ht);
}
window.__essay = {drawAt, dur: D.dur, ready: () => Object.values(mImg).concat(Object.values(tImg), TIMG.bare, TIMG.presenter).every(i => i.complete) && document.fonts.status === "loaded",
  frame: (t, q) => { drawAt(t); return stage.toDataURL("image/jpeg", q); }};
"""
def timgs(kind):
    return "[" + ",".join("img(%s)" % json.dumps(open(f"cast/tin-{kind}-{k}.svg").read()) for k in range(4)) + "]"
inject = inject.replace("__TIMG__", "{bare: %s, presenter: %s}" % (timgs("bare"), timgs("presenter")))
inject = inject.replace("__DATA__", open(stage).read()).replace("__CUTS__", open(cuts).read()).replace("__CARDS__", json.dumps(CARDS))
s = s[:tail] + inject + s[end + len("requestAnimationFrame(draw);"):]
# the first draw loop call at the top level is gone with the tail; draw() itself is never started
open(out, "w").write(s)
print(len(s))
