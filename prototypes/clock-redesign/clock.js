const $ = (id) => document.getElementById(id)
const demoNow = 19 * 60 + 35
const initial = [
  { id: 1, kind: "Driving", start: 18 * 60 + 40, end: 19 * 60 + 4 },
  { id: 2, kind: "Eating", start: 19 * 60 + 12, end: 19 * 60 + 23 },
  { id: 3, kind: "Korean study", start: 19 * 60 + 25, end: null },
]
const car = { start: 18 * 60 + 35, end: 19 * 60 + 4 }
const home = { start: 19 * 60 + 10 }
const allowed = [
  "Korean study",
  "Driving",
  "Eating",
  "Break",
  "Interview practice",
  "Something else",
]
let entries = initial.map((x) => ({ ...x })),
  nextId = 4,
  tab = "now",
  draft = null
const endOf = (x) => x.end ?? demoNow
const guard = (t) => Number.isInteger(t) && t >= 0 && t <= demoNow
const fromValue = (s) =>
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
    ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
    : NaN
const val = (t) =>
  String(Math.floor(t / 60)).padStart(2, "0") +
  ":" +
  String(t % 60).padStart(2, "0")
const fmt = (t) =>
  !Number.isFinite(t)
    ? ""
    : (Math.floor(t / 60) % 12 || 12) +
      ":" +
      String(t % 60).padStart(2, "0") +
      " " +
      (t >= 720 ? "PM" : "AM")
const range = (x) => fmt(x.start) + "–" + fmt(endOf(x))
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]
  )
const badge = (str, cls = "") =>
  '<span class="badge ' + cls + '">' + esc(str) + "</span>"
const visible = (html) => {
  $("receipt").textContent = html
  $("receipt").hidden = !html
}
const point = (angle, r) =>
  [112 + Math.cos(angle) * r, 112 + Math.sin(angle) * r].map((x) =>
    x.toFixed(2)
  )
function face(x) {
  const ticks = Array.from({ length: 48 }, (_, i) => {
    const a = (i * Math.PI) / 24 - Math.PI / 2,
      [x1, y1] = point(a, i % 4 === 0 ? 86 : 91),
      [x2, y2] = point(a, 96)
    return (
      '<line x1="' +
      x1 +
      '" y1="' +
      y1 +
      '" x2="' +
      x2 +
      '" y2="' +
      y2 +
      '" stroke="' +
      (i % 4 === 0 ? "#867561" : "#52483b") +
      '" />'
    )
  }).join("")
  const title = x?.kind ?? "No activity logged"
  const secs = x ? demoNow - x.start : 0
  return (
    '<div class="clockface"><svg viewBox="0 0 224 224" aria-hidden="true"><circle cx="112" cy="112" r="81" fill="none" stroke="#483c30" stroke-width="2"/><circle cx="112" cy="112" r="105" fill="none" stroke="#40372e"/>' +
    ticks +
    (x
      ? '<circle cx="112" cy="112" r="81" fill="none" stroke="#e5ad76" stroke-linecap="round" stroke-width="5" pathLength="100" stroke-dasharray="' +
        Math.max(4, Math.min(94, secs * 2)) +
        ' 100" transform="rotate(-90 112 112)"/>'
      : "") +
    '</svg><div class="face-text"><small>' +
    (x ? "CURRENT ACTIVITY" : "ACTIVITY") +
    "</small><h2>" +
    esc(title) +
    "</h2>" +
    (x ? "<small>Since " + fmt(x.start) + "</small>" : "") +
    "</div></div>"
  )
}
function row({
  kind,
  time,
  source,
  cls = "",
  note = "",
  edit = null,
  gap = null,
}) {
  return (
    '<div class="entry"><div class="entry-name"><time>' +
    esc(time) +
    "</time><strong>" +
    esc(kind) +
    "</strong>" +
    (note ? "<small>" + esc(note) + "</small>" : "") +
    '</div><div class="tag-stack">' +
    badge(source, cls) +
    (edit !== null
      ? '<br><button class="link" type="button" data-edit="' +
        edit +
        '" aria-label="Edit ' +
        esc(kind) +
        '">Edit</button>'
      : gap
        ? '<br><button type="button" class="link" data-gap="' +
          gap.start +
          '" data-gap-end="' +
          gap.end +
          '">Add activity</button>'
        : "") +
    "</div></div>"
  )
}
function render() {
  for (const name of ["now", "today"]) {
    if (name === tab) $("go-" + name).setAttribute("aria-current", "page")
    else $("go-" + name).removeAttribute("aria-current")
  }
  const active = entries.findLast((x) => x.end === null && x.start <= demoNow)
  const entryRow = (x) =>
    row({
      kind: x.kind,
      time: range(x) + (x.end === null ? " · ongoing" : ""),
      source: "You said",
      edit: x.id,
    })
  if (tab === "now") {
    $("view").innerHTML =
      '<div class="hero"><div class="hero-top"><span>Now · ' +
      fmt(demoNow) +
      "</span>" +
      badge(active ? "You said" : "Not logged", active ? "" : "empty") +
      "</div>" +
      face(active) +
      '<div class="hero-foot"><strong>At home</strong> · sensed from home link</div>' +
      (active
        ? '<button class="link active-edit" type="button" data-edit="' +
          active.id +
          '" aria-label="Edit start for ' +
          esc(active.kind) +
          '">Edit start</button>'
        : "") +
      "</div>" +
      '<div class="actions"><button data-log class="primary">Log activity</button><button data-today class="secondary">View Today</button></div><button data-dial class="secondary short">Quick dial · recent activities</button>' +
      '<div class="section-head"><h2>Recently logged</h2><button class="link" data-today>See today</button></div>' +
      entries.slice(-2).toReversed().map(entryRow).join("")
  } else {
    const count = entries.filter(
      (x) => x.kind === "Korean study" || x.kind === "Interview practice"
    ).length
    const gaps = entries.reduce(
      (gaps, x) =>
        gaps.flatMap((g) => {
          if (x.start >= g.end || endOf(x) <= g.start) return [g]
          const pieces = []
          if (x.start > g.start) pieces.push({ start: g.start, end: x.start })
          if (endOf(x) < g.end) pieces.push({ start: endOf(x), end: g.end })
          return pieces
        }),
      [{ start: 19 * 60 + 5, end: 19 * 60 + 10 }]
    )
    const ink = [
      ...entries.map((x) => ({ time: x.start, html: entryRow(x) })),
      {
        time: car.start,
        html: row({
          kind: "In the car",
          time: range(car),
          source: "Bluetooth",
          cls: "sensor",
          note: "Place detected. Not a driving entry.",
        }),
      },
      {
        time: home.start,
        html: row({
          kind: "At home",
          time: fmt(home.start) + " onward",
          source: "Home link",
          cls: "sensor",
          note: "Place detected. Activity is separate.",
        }),
      },
      ...gaps.map((gap) => ({
        time: gap.start,
        html: row({
          kind: "No activity logged",
          time: range(gap),
          source: "Not logged",
          cls: "empty",
          gap,
        }),
      })),
      {
        time: 20 * 60,
        html: row({
          kind: "Interview practice",
          time: "8:00–9:00 PM",
          source: "Planned",
          cls: "plan",
        }),
      },
      {
        time: 22 * 60,
        html: row({
          kind: "Winding down",
          time: "Around 10:00 PM",
          source: "Clock guessed",
          cls: "guess",
          note: "Not confirmed",
        }),
      },
    ].sort((a, b) => a.time - b.time)
    $("view").innerHTML =
      '<h2 class="today-title">Today’s record</h2><p class="subline" id="count">' +
      count +
      " practice " +
      (count === 1 ? "entry" : "entries") +
      ' logged · 1 planned</p><div class="strip" aria-hidden="true">' +
      Array.from({ length: 12 }, () => "<span></span>").join("") +
      '</div><div class="scale" aria-hidden="true"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>12 AM</span></div>' +
      '<button data-log class="primary short">Log activity</button><div class="timeline">' +
      ink.map((x) => x.html).join("") +
      "</div>"
  }
}
function openEditor(id = null, quick = false, gap = null) {
  visible("")
  const original = entries.find((x) => x.id === id)
  draft = { id, original }
  $("editor-kicker").textContent = original
    ? "EDIT A SAVED ENTRY"
    : "ADD TO TODAY"
  $("editor-title").textContent = original ? "Edit activity" : "Log activity"
  $("editor-intro").textContent = original
    ? "Change this entry, not the number of entries."
    : "Choose what you did and when it started."
  $("kind").value = original?.kind ?? ""
  $("start").value = val(original?.start ?? gap?.start ?? demoNow)
  $("end").value =
    original?.end == null ? (gap ? val(gap.end) : "") : val(original.end)
  $("commit").textContent = original ? "Save correction" : "Save activity"
  $("dial-shortcut").hidden = !!original
  $("dial-shortcut").open = quick
  preview()
  $("editor").showModal()
}
function proposal() {
  const kind = $("kind").value,
    start = fromValue($("start").value)
  const end = $("end").value ? fromValue($("end").value) : null
  const effective = end ?? demoNow
  return {
    kind,
    start,
    end,
    conflicts: entries.filter(
      (x) =>
        x.id !== draft?.id &&
        ((x.start < effective && endOf(x) > start) ||
          (end === null && x.end === null))
    ),
    valid:
      allowed.includes(kind) &&
      guard(start) &&
      (end === null || (guard(end) && end > start)),
  }
}
function preview() {
  const p = proposal(),
    el = $("preview")
  $("place-hint").textContent =
    p.start >= home.start
      ? "Place already sensed: At home."
      : p.start >= car.start && p.start < car.end
        ? "Bluetooth gives the place, not the activity."
        : "Place is optional."
  el.className = "preview" + (p.conflicts.length ? " warn" : "")
  if (!p.valid) {
    el.textContent = "Choose an activity and a valid time, no later than Now."
    $("commit").disabled = true
    return
  }
  if (p.conflicts.length) {
    const text = p.conflicts
      .map((x) =>
        p.start === demoNow && p.end === null && x.end === null
          ? esc(x.kind) + " would end at " + fmt(p.start)
          : esc(x.kind) +
            " · " +
            fmt(Math.max(x.start, p.start)) +
            "–" +
            fmt(Math.min(endOf(x), endOf(p)))
      )
      .join("<br>")
    el.innerHTML =
      "<strong>Overlaps a saved entry</strong><br>" +
      text +
      '<label><input id="confirm" type="checkbox">Apply only the changes above</label>'
    $("commit").disabled = true
    $("confirm").addEventListener("change", (e) => {
      $("commit").disabled = !e.target.checked
    })
  } else {
    const before = draft?.original ? fmt(draft.original.start) + " → " : ""
    el.textContent =
      "Will " +
      (draft?.original ? "update" : "save") +
      ": " +
      p.kind +
      " · Start " +
      before +
      fmt(p.start) +
      (p.end === null ? " · ongoing" : " · End " + fmt(p.end)) +
      (draft?.original ? " · No new entry." : "")
    $("commit").disabled = false
  }
}
function cancel() {
  if ($("editor").open) $("editor").close()
  draft = null
}
$("form").addEventListener("submit", (e) => {
  e.preventDefault()
  if (!draft) return
  const p = proposal()
  if (!p.valid || (p.conflicts.length && !$("confirm")?.checked)) return
  const { id } = draft,
    effective = endOf(p)
  entries = entries
    .flatMap((x) => {
      if (x.id === id) return []
      if (!p.conflicts.some((c) => c.id === x.id)) return [x]
      const keep = []
      if (x.start < p.start) keep.push({ ...x, end: p.start })
      if (endOf(x) > effective)
        keep.push({ ...x, id: keep.length ? nextId++ : x.id, start: effective })
      return keep
    })
    .concat([{ id: id ?? nextId++, kind: p.kind, start: p.start, end: p.end }])
    .sort((a, b) => a.start - b.start)
  cancel()
  render()
  visible(
    (id ? "Updated: " : "Saved: ") +
      p.kind +
      " · started " +
      fmt(p.start) +
      (p.end === null ? " · ongoing" : "")
  )
})
$("editor").addEventListener("cancel", (e) => {
  e.preventDefault()
  cancel()
})
for (const id of ["dismiss", "cancel"]) $(id).onclick = cancel
for (const id of ["kind", "start", "end"])
  $(id).addEventListener("input", preview)
$("form").addEventListener("click", (e) => {
  const b = e.target.closest("button")
  if (b?.dataset.time) {
    $("start").value = b.dataset.time
    preview()
  }
  if (b?.dataset.kind) {
    $("kind").value = b.dataset.kind
    preview()
  }
})
function setTab(t) {
  tab = t
  render()
}
$("go-now").onclick = () => setTab("now")
$("go-today").onclick = () => setTab("today")
$("view").addEventListener("click", (e) => {
  const b = e.target.closest("button")
  if (!b) return
  if (b.hasAttribute("data-today")) setTab("today")
  if (b.hasAttribute("data-log")) openEditor()
  if (b.hasAttribute("data-dial")) openEditor(null, true)
  if (b.hasAttribute("data-gap"))
    openEditor(null, false, {
      start: Number(b.dataset.gap),
      end: Number(b.dataset.gapEnd),
    })
  if (b.dataset.edit) openEditor(Number(b.dataset.edit))
})
$("reset").onclick = () => {
  entries = initial.map((x) => ({ ...x }))
  nextId = 4
  tab = "now"
  visible("Sample day reset.")
  render()
}
render()
