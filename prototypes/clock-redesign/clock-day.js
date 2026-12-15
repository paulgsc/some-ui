const $ = (id) => document.getElementById(id)
const shapes = {
  home: '<path d="M3 11 12 4l9 7v9H3z M9 20v-6h6v6"/>',
  car: '<path d="M4 11l2-5h12l2 5v6H4z M4 13H2m20 0h-2M6 17v2m12-2v2 M7 13h2m6 0h2"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 13h18m-10 0v2h2v-2"/>',
  wake: '<path d="M3 17h18m-15-3a6 6 0 0 1 12 0m-6-9V2M5 8 3 6m16 2 2-2M7 21h10"/>',
  bed: '<path d="M3 18V8m18 10v-5a2 2 0 0 0-2-2H9v5m-6 0h18M6 11h3M3 19v2m18-2v2"/>',
  bath: '<path d="M3 13h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zm3 0V6a3 3 0 0 1 6 0v1m-2 1h4M7 20l-1 2m11-2 1 2"/>',
  dress: '<path d="m8 5 4 2 4-2 5 4-3 4-2-1v8H8v-8l-2 1-3-4z"/>',
  moon: '<path d="M21 14a9 9 0 1 1-11-11 8 8 0 0 0 11 11Z"/>',
  book: '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14"/>',
  korean: '<path d="M4 5h7v8m4-8v8m0-4h5M7 16h10v4H7z"/>',
  code: '<path d="m8 6-5 6 5 6m8-12 5 6-5 6m-3-14-2 16"/>',
  chat: '<path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h6"/>',
  cup: '<path d="M4 7h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 2h2a2 2 0 0 1 0 4h-2M8 4h5"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',
  drive: '<circle cx="12" cy="12" r="9"/><path d="m4 10 8 2 8-2m-8 2v8"/>',
  wait: '<circle cx="12" cy="12" r="9"/><path d="M10 8v8m4-8v8"/>',
  food: '<path d="M4 12h16a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z M7 8l1-3m4 3 1-5m4 5 1-3"/>',
  screen:
    '<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M9 21h6m-3-3v3"/>',
}
const tree = {
  Home: {
    icon: "home",
    modes: {
      "Waking up": {
        icon: "wake",
        steps: { "In bed": "bed", Bathing: "bath", Dressing: "dress" },
      },
      Sleep: {
        icon: "moon",
        steps: { Asleep: "moon", "Getting ready": "bed" },
      },
      Study: {
        icon: "book",
        steps: {
          "Korean study": "korean",
          "Rust practice": "code",
          "Interview prep": "chat",
        },
      },
      Rest: {
        icon: "cup",
        steps: {
          "On a break": "cup",
          "Watching a show": "screen",
          Eating: "food",
        },
      },
    },
  },
  "In the car": {
    icon: "car",
    modes: {
      Travel: {
        icon: "drive",
        steps: { Driving: "drive", "Waiting parked": "wait" },
      },
      Rest: {
        icon: "cup",
        steps: { "Parked on lunch": "cup", Eating: "food" },
      },
    },
  },
  Work: {
    icon: "work",
    modes: {
      Working: {
        icon: "work",
        steps: { "On shift": "work", "Getting started": "wake" },
      },
      Break: { icon: "cup", steps: { "On a break": "cup", Eating: "food" } },
    },
  },
  Out: {
    icon: "pin",
    modes: {
      Walk: { icon: "pin", steps: { Walking: "pin" } },
      Errands: { icon: "pin", steps: { Shopping: "pin", Waiting: "wait" } },
      Rest: { icon: "cup", steps: { "On a break": "cup", Eating: "food" } },
    },
  },
}
const samples = {
  morning: {
    at: 455,
    signal: "Home",
    via: "Home link",
    from: 360,
    path: ["Home", "Waking up", "In bed"],
    why: "Home link responded. In this sample, waking up usually follows the usual sleep window; being in bed is a guess, not a sensor reading.",
    prior: [{ id: 1, path: ["Home", "Sleep", "Asleep"], start: 360, end: 430 }],
  },
  car: {
    at: 745,
    signal: "In the car",
    via: "Bluetooth",
    from: 735,
    breakEnd: 760,
    path: ["In the car", "Travel", "Driving"],
    why: "The chosen adapter is connected. That only supplies the place. Clock guesses Driving from the sample commute pattern; it cannot tell whether the car is moving.",
    prior: [
      { id: 1, path: ["Work", "Working", "On shift"], start: 540, end: 725 },
    ],
  },
  evening: {
    at: 1175,
    signal: "Home",
    via: "Home link",
    from: 1150,
    path: ["Home", "Study", "Korean study"],
    why: "The home link supplies the place. The sample often moves from eating to Korean study around this time, so study is a guess.",
    prior: [
      { id: 1, path: ["Home", "Rest", "Eating"], start: 1152, end: 1163 },
    ],
  },
}
const dayStages = [
  [420, "Waking up", ["Home", "Waking up", "In bed"], "Home", "Home link"],
  [435, "Getting ready", ["Home", "Waking up", "Bathing"], "Home", "Home link"],
  [
    450,
    "Getting dressed",
    ["Home", "Waking up", "Dressing"],
    "Home",
    "Home link",
  ],
  [
    480,
    "Morning commute",
    ["In the car", "Travel", "Driving"],
    "In the car",
    "Bluetooth",
  ],
  [515, "Start work", ["Work", "Working", "On shift"]],
  [645, "Morning break", ["Work", "Break", "On a break"]],
  [
    745,
    "Parked lunch",
    ["In the car", "Rest", "Parked on lunch"],
    "In the car",
    "Bluetooth",
    760,
  ],
  [765, "Lunch window passed", ["Out", "Walk", "Walking"]],
  [780, "Back at work", ["Work", "Working", "On shift"]],
  [
    1025,
    "Drive home",
    ["In the car", "Travel", "Driving"],
    "In the car",
    "Bluetooth",
  ],
  [
    1065,
    "Home and unwinding",
    ["Home", "Rest", "Watching a show"],
    "Home",
    "Home link",
  ],
  [
    1140,
    "Evening practice",
    ["Home", "Study", "Korean study"],
    "Home",
    "Home link",
  ],
  [
    1305,
    "Getting ready for bed",
    ["Home", "Sleep", "Getting ready"],
    "Home",
    "Home link",
  ],
  [1350, "Bedtime", ["Home", "Sleep", "Asleep"], "Home", "Home link"],
]
function daySample(i) {
  const [at, label, path, signal, via, breakEnd] = dayStages[i]
  return {
    at,
    label,
    path,
    signal,
    via,
    breakEnd,
    from: at,
    prior: [],
    why: signal
      ? "The sample supplied " +
        via.toLowerCase() +
        " for the place. The activity is still only a guess."
      : "This activity is a routine forecast. No place signal was supplied for this moment.",
  }
}
const levels = ["Place", "Mode", "Step"],
  zone = ["place", "mode", "step"]
const labels = ["Sensed", "Clock guessed", "You changed", "You said"]
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]
  )
const fmt = (t) =>
  (Math.floor(t / 60) % 12 || 12) +
  ":" +
  String(t % 60).padStart(2, "0") +
  " " +
  (t % 1440 >= 720 ? "PM" : "AM") +
  (t >= 1440 ? " next day" : "")
const val = (t) =>
  String(Math.floor(t / 60)).padStart(2, "0") +
  ":" +
  String(t % 60).padStart(2, "0")
const min = (s) =>
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
    ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
    : NaN
const icon = (i) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true">' + shapes[i] + "</svg>"
const named = (p, i) =>
  i === 0
    ? tree[p[0]].icon
    : i === 1
      ? tree[p[0]].modes[p[1]].icon
      : tree[p[0]].modes[p[1]].steps[p[2]]
const order = (p, i) =>
  i === 0
    ? Object.keys(tree)
    : i === 1
      ? Object.keys(tree[p[0]].modes)
      : Object.keys(tree[p[0]].modes[p[1]].steps)
const badge = (s, c = "") =>
  '<span class="badge ' + c + '">' + esc(s) + "</span>"
const goals = [
  ["topik", "TOPIK Korean", "Short reading or vocabulary", "korean"],
  ["rust", "Rust Rounds", "A longer block at a desk", "code"],
  ["interview", "Interview practice", "A block where you can speak", "chat"],
]
let enabled = new Set(["topik", "rust", "interview"])
let sample,
  path,
  source,
  entries,
  tab,
  next,
  picked,
  editing,
  sheetMode,
  opportunity,
  duration,
  elapsedGuesses,
  practiceAttempts,
  currentAttempt,
  switchDraft,
  dayIndex,
  daySignals
const note = (t) => {
  $("notice").textContent = t
  $("notice").hidden = !t
}
const endsNear = (a) => a.start + (a.expected ?? estimate(a.path))
const estimate = (p) =>
  ({
    "Parked on lunch": 15,
    Asleep: 480,
    Bathing: 15,
    "In bed": 15,
    Dressing: 10,
    Driving: 25,
    Walking: 15,
    "Korean study": 20,
    "On shift": 60,
  })[p[2]] ?? 20
const activeEntry = () =>
  entries.findLast((x) => x.end === null && !x.superseded)
function nextGuess(a) {
  if (dayIndex !== null)
    return (
      dayStages
        .slice(dayIndex + 1)
        .find((stage) => !samePath(stage[2], a.path))?.[2] ?? null
    )
  const p = a.path
  if (p[2] === "Parked on lunch") return ["Out", "Walk", "Walking"]
  if (p[2] === "Walking") return ["Work", "Working", "On shift"]
  if (p[2] === "Dressing") return ["Home", "Rest", "Eating"]
  const k = order(p, 2),
    i = k.indexOf(p[2])
  return [p[0], p[1], k[(i + 1) % k.length]]
}
function advance() {
  const previous = sample.at
  sample.at = Math.min(1439, previous + 20)
  let base = activeEntry()
  if (
    opportunity &&
    opportunity !== "completed" &&
    opportunity !== "dismissed" &&
    !practiceFits()
  )
    opportunity = "expired"
  if (base && endsNear(base) <= sample.at) {
    let at = endsNear(base),
      q = nextGuess(base)
    if (elapsedGuesses.length) {
      const last = elapsedGuesses.at(-1)
      at = last.until
      q = nextGuess({ path: last.path })
    }
    for (let i = 0; i < 4 && at < sample.at; i++) {
      const until = at + estimate(q)
      elapsedGuesses.push({ path: q, from: at, until })
      at = until
      q = nextGuess({ path: q })
    }
  }
  note("Demo time advanced. No activity was confirmed.")
  render()
}
function forecastCard(a) {
  if (!a) return ""
  const overdue = endsNear(a) <= sample.at
  const forecast = elapsedGuesses.findLast(
    (g) => g.from <= sample.at && g.until > sample.at
  )
  const q = forecast?.path ?? nextGuess(a)
  if (!q || samePath(q, a.path)) return ""
  const title = forecast ? "CLOCK’S GUESS NOW" : "CLOCK’S GUESS NEXT"
  return (
    '<section class="next-guess"><div>' +
    icon(named(q, 2)) +
    '<div><span class="micro">' +
    title +
    "</span><strong>" +
    esc(q[2]) +
    "</strong><small>" +
    fmt(forecast?.from ?? endsNear(a)) +
    ' · Not recorded</small></div></div><button type="button" class="secondary" data-next>Review guess</button></section>' +
    (overdue
      ? '<p class="subline overdue">Expected time passed. Your actual end is still unconfirmed.</p>'
      : "")
  )
}
function expectedControl(a) {
  return (
    '<div class="expected-line"><span>' +
    (a ? "Expected end" : "Expected duration") +
    '</span><button type="button" class="link" data-duration>' +
    (a ? "Around " + fmt(endsNear(a)) : duration + " min") +
    " · Change</button></div>"
  )
}
function practiceFits() {
  const a = activeEntry()
  return (
    picked &&
    a?.path[0] === "In the car" &&
    a.path[2] === "Parked on lunch" &&
    sample.signal === "In the car" &&
    Number.isFinite(sample.breakEnd) &&
    Math.min(sample.breakEnd, endsNear(a)) - sample.at >= 7 &&
    enabled.has("topik")
  )
}
function leftForPractice() {
  return Math.max(
    0,
    Math.min(sample.breakEnd, endsNear(activeEntry())) - sample.at
  )
}
function offer() {
  if (
    !practiceFits() ||
    opportunity === "dismissed" ||
    opportunity === "expired" ||
    opportunity === "completed"
  )
    return ""
  if (opportunity === null) opportunity = "shown"
  return (
    '<aside class="practice-offer" aria-label="Practice that fits now"><div class="practice-offer-top">' +
    icon("korean") +
    '<div><span class="micro">PRACTICE THAT FITS NOW</span><h3>TOPIK Korean</h3></div>' +
    badge("5 min", "plan") +
    "</div><p>You said you’re parked on lunch. In this sample, you have " +
    leftForPractice() +
    ' minutes in the estimated practice window.</p><div class="practice-actions"><button type="button" class="primary" data-practice-start>' +
    "Open TOPIK" +
    '</button><button type="button" class="secondary" data-practice-skip>Not now</button></div></aside>'
  )
}
function noOffer() {
  if (sample.signal !== "In the car" || practiceFits()) return ""
  const step = activeEntry()?.path[2]
  const reason =
    step === "Driving"
      ? "Clock doesn’t suggest exercises while you’re driving."
      : step === "Parked on lunch"
        ? !enabled.has("topik")
          ? "TOPIK suggestions are turned off in Practice."
          : "The predicted practice window ended or is too short. The lunch end is still unconfirmed."
        : step
          ? "Clock doesn’t know how much time this break leaves."
          : "Bluetooth only tells Clock you’re in the car. Log a parked lunch break to try the sample offer."
  return (
    '<div class="no-offer"><strong>No practice offer yet</strong><p>' +
    reason +
    "</p></div>"
  )
}
function renderPractice() {
  const total = practiceAttempts.filter((x) => x.completed !== undefined).length
  const status =
    opportunity === "completed"
      ? "Used · sample completed"
      : opportunity === "dismissed"
        ? "Not now"
        : opportunity === "expired" || (opportunity && !practiceFits())
          ? "Window expired"
          : practiceFits()
            ? "Available on Now"
            : "No offer yet"
  const history = practiceAttempts
    .map(
      (x) =>
        '<div class="practice-report-row"><span><strong>' +
        (x.route === "clock"
          ? "Via Clock suggestion"
          : "Opened TOPIK directly") +
        "</strong><small>" +
        esc(x.launch) +
        " · " +
        fmt(x.opened) +
        (x.offer ? " · Lunch suggestion" : "") +
        "</small></span><span>" +
        (x.completed !== undefined
          ? "Exercise completed"
          : x.started !== undefined
            ? "Exercise started"
            : "Module opened") +
        "</span></div>"
    )
    .join("")
  $("screen").innerHTML =
    '<div class="pred-head"><h2>Practice</h2>' +
    badge("Sample day", "empty") +
    '</div><p class="subline">Choose goals and review how you got to an exercise. Only module events count as practice.</p><div class="goal-list"><h3>My goals</h3>' +
    goals
      .map(
        ([key, title, desc, glyph]) =>
          '<label class="goal">' +
          icon(glyph) +
          "<span><strong>" +
          title +
          "</strong><small>" +
          desc +
          '</small></span><input type="checkbox" data-goal="' +
          key +
          '" ' +
          (enabled.has(key) ? "checked" : "") +
          ' aria-label="Suggest ' +
          title +
          '"></label>'
      )
      .join("") +
    '</div><div class="practice-report"><div class="section-head"><h3>All completed practice</h3>' +
    badge(total + " completed") +
    '</div><div class="practice-report-row offer-history"><span>Lunch suggestion</span><strong>' +
    status +
    "</strong></div>" +
    history +
    '<button type="button" class="secondary short" data-practice-direct>Open TOPIK directly</button><p class="subline">Direct opens simulate a cold launch. Clock-link opens simulate a warm launch; these are separate facts.</p></div>'
}
function showExercise(route = "clock") {
  if (
    route === "clock" &&
    (!practiceFits() ||
      opportunity === "dismissed" ||
      opportunity === "expired" ||
      opportunity === "completed")
  )
    return
  if (route === "clock") opportunity = "opened"
  currentAttempt = {
    route,
    launch: route === "clock" ? "Warm demo launch" : "Cold demo launch",
    opened: sample.at,
    offer: route === "clock" ? "lunch-demo-1" : null,
  }
  practiceAttempts.push(currentAttempt)
  render()
  sheetMode = "exercise"
  panel(
    "TOPIK MODULE · DEMO",
    "A quick reading prompt",
    '<p>Sample exercise. Opening it records an entry route, not completed practice.</p><p class="korean-prompt" lang="ko">지금 바빠요?</p><p>What does it mean?</p><div class="exercise-choices"><button class="secondary" type="button" data-answer="yes">Are you busy now?</button><button class="secondary" type="button" data-answer="no">Where are you going?</button></div><div class="preview" id="answer-feedback" role="status">Your answer starts the sample exercise.</div><div class="sheet-actions"><button type="button" class="secondary" data-cancel>Close</button><button type="button" id="finish-sample" class="primary" data-finish disabled>Finish sample</button></div>'
  )
}
function recordSampleSignal() {
  const last = daySignals.at(-1)
  if (
    last?.end === null &&
    last.place === sample.signal &&
    last.via === sample.via
  )
    return
  if (last?.end === null) last.end = sample.at
  if (sample.signal)
    daySignals.push({
      start: sample.at,
      end: null,
      place: sample.signal,
      via: sample.via,
    })
}
function stepDay() {
  if (dayIndex === null) return
  if (dayIndex + 1 >= dayStages.length) {
    tab = "today"
    note("End of the sample day. Unconfirmed moments remain separate.")
    render()
    return
  }
  const before = sample.at,
    active = activeEntry(),
    previousPath = [...sample.path]
  sample = daySample(++dayIndex)
  if (
    !active ||
    (!picked && !samePath(active.path, previousPath)) ||
    endsNear(active) < sample.at
  ) {
    const from = picked && active ? Math.max(endsNear(active), before) : before
    if (from < sample.at)
      elapsedGuesses.push({ path: previousPath, from, until: sample.at })
  }
  picked = !!(
    active &&
    endsNear(active) > sample.at &&
    samePath(active.path, sample.path)
  )
  path = [...sample.path]
  source = [sample.signal === path[0] ? 0 : 1, 1, 1]
  duration = estimate(path)
  if (opportunity === "shown" || opportunity === "opened")
    opportunity = "expired"
  recordSampleSignal()
  tab = "now"
  note("Sample time advanced. Nothing was logged automatically.")
  render()
}
function reset(key = $("scenario").value) {
  dayIndex = key === "day" ? 0 : null
  daySignals = []
  sample = dayIndex === null ? { ...samples[key] } : daySample(0)
  path = [...sample.path]
  source = [sample.signal === path[0] ? 0 : 1, 1, 1]
  entries = sample.prior.map((x) => ({ ...x }))
  tab = "now"
  next = 2
  picked = false
  editing = null
  sheetMode = null
  opportunity = null
  duration = estimate(path)
  elapsedGuesses = []
  practiceAttempts = []
  currentAttempt = null
  switchDraft = null
  if (dayIndex !== null) recordSampleSignal()
  note("")
  render()
}
function renderDayControl() {
  const el = $("day-control")
  el.hidden = dayIndex === null || tab !== "now"
  if (el.hidden) return
  const i = dayIndex,
    n = dayStages.length,
    j = i + 1
  el.innerHTML =
    '<div class="day-status"><span class="micro">MOCK DAY · ' +
    j +
    "/" +
    n +
    "</span><strong>" +
    esc(sample.label) +
    " · " +
    fmt(sample.at) +
    '</strong></div><button type="button" class="secondary" id="day-next">' +
    (j < n ? "Advance day" : "Review the day") +
    '</button><progress value="' +
    j +
    '" max="' +
    n +
    '" aria-label="Mock day progress"></progress>'
  $("day-next").onclick = stepDay
}
function lastReport(a) {
  if (!a) return ""
  const stale = endsNear(a) <= sample.at
  return (
    '<section class="last-report"><div><span class="micro">LAST REPORTED</span><strong>' +
    esc(a.path[2]) +
    "</strong><small>Started " +
    fmt(a.start) +
    " · " +
    (stale ? "actual end unconfirmed" : "no end reported yet") +
    '</small></div><button type="button" class="link" aria-label="Edit last report" data-edit="' +
    a.id +
    '">Edit</button></section>'
  )
}
function expiredNow(a) {
  const f = elapsedGuesses.findLast(
    (g) => g.from <= sample.at && g.until > sample.at
  )
  const q =
    f?.path ?? (dayIndex === null ? nextGuess(a) : sample.path) ?? a.path
  return (
    '<div class="pred-head"><h2>What’s happening now?</h2>' +
    badge("Unconfirmed", "guess") +
    '</div><div class="path-card"><div class="path-caption"><span class="micro">CLOCK’S GUESS NOW</span><time>' +
    fmt(sample.at) +
    "</time></div>" +
    renderPath(q, [1, 1, 1], false) +
    '<p class="path-note">The expected time passed. Nothing switched automatically.</p></div><div class="actions clock-demo-actions"><button class="primary" data-next>Review guess</button><button class="secondary" data-switch>Switch activity</button></div>' +
    lastReport(a) +
    noOffer() +
    (dayIndex === null
      ? '<div class="demo-tool"><button class="link" data-advance>Advance demo 20 min</button></div>'
      : "")
  )
}
function routeHasRoutine(p) {
  return p[0] === "Home" && (p[1] === "Waking up" || p[1] === "Study")
}
function renderPath(p, src, editable) {
  const routine = routeHasRoutine(p),
    indices = routine ? [0, 1, 2] : [0, 2]
  return (
    '<div class="path-grid ' +
    (routine ? "" : "two") +
    '">' +
    indices
      .map((i) => {
        const v = p[i],
          layer =
            i === 2 && !routine ? "Activity" : i === 1 ? "Routine" : levels[i]
        return (
          '<button type="button" class="part ' +
          zone[i] +
          '" data-level="' +
          i +
          '" data-depth="' +
          indices.length +
          '" data-state="' +
          labels[src[i]] +
          '" aria-label="' +
          layer +
          ": " +
          esc(v) +
          '"' +
          (editable ? "" : " disabled") +
          '><span class="layer">' +
          layer +
          "</span>" +
          icon(named(p, i)) +
          "<strong>" +
          esc(v) +
          "</strong><small>" +
          labels[src[i]] +
          "</small></button>"
        )
      })
      .join("") +
    "</div>"
  )
}
function render() {
  for (const k of ["now", "today", "practice"]) {
    const b = $(k)
    if (tab === k) b.setAttribute("aria-current", "page")
    else b.removeAttribute("aria-current")
  }
  renderDayControl()
  if (tab === "practice") {
    renderPractice()
    return
  }
  const active = activeEntry()
  if (tab === "now") {
    if (picked && active && endsNear(active) <= sample.at) {
      $("screen").innerHTML = expiredNow(active)
      return
    }
    const p = picked && active ? active.path : path,
      src = picked && active ? [3, 3, 3] : source
    $("screen").innerHTML =
      '<div class="pred-head"><h2>' +
      (picked ? "Recorded" : "What are you doing?") +
      "</h2>" +
      badge(picked ? "You said" : "Not saved", picked ? "" : "guess") +
      '</div><div class="path-card"><div class="path-caption"><span class="micro">' +
      (picked ? "ACTIVE ENTRY" : "CLOCK’S SUGGESTION") +
      "</span><time>Now · " +
      fmt(sample.at) +
      "</time></div>" +
      renderPath(p, src, !picked) +
      '<p class="path-note">' +
      (picked
        ? "Started " + fmt(active.start) + ". This is in Today."
        : "Tap only the piece that’s wrong.") +
      "</p></div>" +
      expectedControl(picked ? active : null) +
      (picked
        ? '<div class="actions clock-demo-actions"><button class="primary" data-switch>Switch activity</button><button class="secondary" data-edit="' +
          active.id +
          '">Edit start</button></div>' +
          forecastCard(active) +
          offer() +
          noOffer() +
          (dayIndex === null
            ? '<div class="demo-tool"><button class="link" data-advance>Advance demo 20 min</button></div>'
            : "")
        : '<section class="timebox" aria-label="Save start time"><h3>Save start time</h3><div class="timebar"><button class="primary" data-fast="0">Now<small>' +
          fmt(sample.at) +
          '</small></button><button class="secondary" data-fast="5">5 min ago<small>' +
          fmt(sample.at - 5) +
          '</small></button><button class="secondary" data-time>Other time…</button></div></section><details class="why"><summary>Why this guess?</summary><p>' +
          esc(sample.why) +
          "</p></details>" +
          lastReport(active) +
          noOffer())
  } else {
    const rows = [
      ...practiceAttempts
        .filter((x) => x.completed !== undefined)
        .map((x) => ({
          order: x.completed,
          html: line(
            "TOPIK Korean",
            fmt(x.completed),
            "Module recorded",
            "",
            x.route === "clock"
              ? "Via Clock suggestion"
              : "Opened TOPIK directly",
            null
          ),
        })),
      ...(dayIndex !== null
        ? daySignals.map((s) => ({
            order: s.start,
            html: line(
              s.place,
              fmt(s.start) + (s.end === null ? " onward" : "–" + fmt(s.end)),
              s.via,
              "sensor",
              "Sample place signal, not an activity",
              null
            ),
          }))
        : [
            {
              order: sample.from,
              html: line(
                sample.signal,
                fmt(sample.from) + " onward",
                sample.via,
                "sensor",
                "Place only",
                null
              ),
            },
          ]),
      ...entries.flatMap((x) => {
        const prior = entries.find((a) => a.id === x.gapAfter)
        return prior && prior.end < x.start
          ? [
              {
                order: prior.end,
                html: line(
                  "Not recorded",
                  fmt(prior.end) + "–" + fmt(x.start),
                  "Gap",
                  "empty",
                  "Previous end kept on purpose",
                  null
                ),
              },
            ]
          : []
      }),
      ...entries.map((x) => ({
        order: x.start,
        html: line(
          x.path[2],
          fmt(x.start) +
            (x.end === null
              ? x.superseded || endsNear(x) <= sample.at
                ? " · end unconfirmed"
                : " · ongoing"
              : "–" + fmt(x.end)),
          "You said",
          "",
          x.path.slice(0, 2).join(" · "),
          x.id
        ),
      })),
    ].sort((a, b) => a.order - b.order)
    $("screen").innerHTML =
      '<div class="pred-head"><h2>Today</h2>' +
      badge(entries.length + " logged") +
      '</div><p class="subline">Reported activities and place signals are separate.</p><div class="strip" aria-hidden="true">' +
      Array.from({ length: 12 }, () => "<span></span>").join("") +
      "</div>" +
      '<div class="timeline">' +
      rows.map((x) => x.html).join("") +
      "</div>" +
      renderMissed() +
      (picked
        ? ""
        : '<p class="subline">The suggestion on Now is not part of this record.</p>')
  }
}
// Forecasts stay in their own section and are trimmed only by reported spans.
function missedSegments() {
  const covered = entries
    .map((x) => ({ from: x.start, until: x.end ?? x.start + 1 }))
    .sort((a, b) => a.from - b.from)
  return elapsedGuesses.flatMap((g) => {
    let cursor = g.from
    const until = Math.min(sample.at, g.until),
      parts = []
    for (const x of covered) {
      if (x.until <= cursor || x.from >= until) continue
      if (x.from > cursor) parts.push({ ...g, from: cursor, until: x.from })
      cursor = Math.max(cursor, x.until)
    }
    if (cursor < until) parts.push({ ...g, from: cursor, until })
    return parts
  })
}
function renderMissed() {
  const gaps = missedSegments()
  if (!gaps.length) return ""
  return (
    '<section aria-label="Unconfirmed time"><h3>Unconfirmed time</h3><div class="timeline">' +
    gaps
      .map(
        (g, i) =>
          line(
            g.path[2],
            fmt(g.from) + "–" + fmt(g.until),
            "Unconfirmed guess",
            "guess",
            "Clock’s guess, not a report",
            null
          ) +
          '<button type="button" class="link guess-review" data-review="' +
          i +
          '">Review guess</button>'
      )
      .join("") +
    "</div></section>"
  )
}
function openReview(gap) {
  const options = scopedOptions(gap.path[0])
  const selected = options.findIndex((q) => samePath(q, gap.path))
  note("")
  sheetMode = "review"
  panel(
    "TODAY · UNCONFIRMED",
    "Review this gap",
    '<p>Say only what you remember. The rest stays unconfirmed.</p><form id="review-form" class="switch-form"><label for="review-what">Activity · ' +
      esc(gap.path[0]) +
      '</label><select id="review-what">' +
      options
        .map(
          (q, i) =>
            '<option value="' +
            i +
            '" ' +
            (i === selected ? "selected" : "") +
            ">" +
            esc(q[2]) +
            "</option>"
        )
        .join("") +
      '</select><label for="review-from">From</label><input id="review-from" type="time" required value="' +
      val(gap.from) +
      '" min="' +
      val(gap.from) +
      '" max="' +
      val(gap.until - 1) +
      '"><label for="review-until">To</label><input id="review-until" type="time" required value="' +
      val(gap.until) +
      '" min="' +
      val(gap.from + 1) +
      '" max="' +
      val(gap.until) +
      '"><p class="preview" id="review-preview" role="status"></p><div class="sheet-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary" id="review-save">Save this time</button></div></form>'
  )
  const selectedSpan = () => ({
    start: min($("review-from").value),
    end: min($("review-until").value),
    path: options[Number($("review-what").value)],
  })
  const validSpan = ({ start, end, path: p }) =>
    p && gap.from <= start && start < end && end <= gap.until
  const update = () => {
    const x = selectedSpan(),
      ok = validSpan(x)
    $("review-save").disabled = !ok
    $("review-preview").textContent = ok
      ? "Keep " +
        x.path[2] +
        " · " +
        fmt(x.start) +
        "–" +
        fmt(x.end) +
        ". Other reports stay as they are."
      : "Choose a start and end within this gap."
  }
  $("review-form").addEventListener("input", update)
  $("review-form").addEventListener("submit", (e) => {
    e.preventDefault()
    const x = selectedSpan()
    if (!validSpan(x)) return
    entries.push({ id: next++, ...x })
    close()
    render()
    note("Saved " + x.path[2] + " in Today.")
  })
  update()
}
function line(title, time, tag, cls, detail, id) {
  return (
    '<article class="pred-row"><div><time>' +
    esc(time) +
    "</time><strong>" +
    esc(title) +
    "</strong><small>" +
    esc(detail) +
    "</small></div><div>" +
    badge(tag, cls) +
    (id === null
      ? ""
      : '<br><button type="button" class="link" data-edit="' +
        id +
        '" aria-label="Edit ' +
        esc(title) +
        '">Edit</button>') +
    "</div></article>"
  )
}
function panel(kicker, title, html) {
  $("sheet-kicker").textContent = kicker
  $("sheet-title").textContent = title
  $("sheet-body").innerHTML = html
  if (!$("sheet").open) $("sheet").showModal()
}
function choicesAtPlace(place) {
  return Object.entries(tree[place].modes).flatMap(([mode, m]) =>
    place === "Home" && (mode === "Waking up" || mode === "Study")
      ? [{ mode, label: mode, icon: m.icon, routine: true }]
      : Object.entries(m.steps).map(([step, i]) => ({
          mode,
          step,
          label: step,
          icon: i,
          routine: false,
        }))
  )
}
function changeLayer(i, depth) {
  note("")
  sheetMode = "layer"
  if (i === 2 && depth === 2) {
    panel(
      "CHANGE ONLY THIS LAYER",
      "Change activity",
      '<p>Your place stays the same.</p><div class="choices">' +
        choicesAtPlace(path[0])
          .map(
            (c, j) =>
              '<button type="button" class="choice" data-activity="' +
              j +
              '" aria-pressed="' +
              (c.mode === path[1] && c.step === path[2]) +
              '">' +
              icon(c.icon) +
              esc(c.label) +
              "</button>"
          )
          .join("") +
        "</div>"
    )
    return
  }
  panel(
    "CHANGE ONLY THIS LAYER",
    "Change " + (i === 1 ? "routine" : levels[i].toLowerCase()),
    "<p>" +
      (i === 2
        ? "Place and routine stay as they are."
        : i === 1
          ? "Place stays. Clock offers a step in the new routine."
          : "Clock makes a fresh suggestion for the new place.") +
      '</p><div class="choices">' +
      order(path, i)
        .map((v, j) => {
          const trial = [...path]
          trial[i] = v
          return (
            '<button type="button" class="choice" data-i="' +
            i +
            '" data-j="' +
            j +
            '" aria-pressed="' +
            (v === path[i]) +
            '">' +
            icon(named(trial, i)) +
            esc(v) +
            "</button>"
          )
        })
        .join("") +
      "</div>"
  )
}
function replaceActivity(j) {
  const c = choicesAtPlace(path[0])[j]
  if (!c) return
  path[1] = c.mode
  path[2] = c.step ?? order(path, 2)[0]
  source[1] = 2
  source[2] = c.routine ? 1 : 2
  duration = estimate(path)
  close()
  render()
  $("screen").querySelector('[data-level="2"]')?.focus()
}
function replaceLayer(i, j) {
  const value = order(path, i)[j]
  if (value !== path[i]) {
    path[i] = value
    source[i] = 2
    for (let z = i + 1; z < 3; z++) {
      path[z] = order(path, z)[0]
      source[z] = 1
    }
  }
  duration = estimate(path)
  close()
  render()
  $("screen")
    .querySelector('[data-level="' + i + '"]')
    ?.focus()
}
function close() {
  if ($("sheet").open) $("sheet").close()
  editing = null
  sheetMode = null
  switchDraft = null
}
function samePath(a, b) {
  return a.length === b.length && a.every((n, i) => n === b[i])
}
function scopedOptions(place) {
  return Object.entries(tree[place].modes).flatMap(([mode, m]) =>
    Object.entries(m.steps).map(([step]) => [place, mode, step])
  )
}
function openSwitch(proposed = null) {
  const a = activeEntry()
  if (!a) return
  note("")
  sheetMode = "switch"
  switchDraft = {
    fromId: a.id,
    place: proposed?.[0] ?? a.path[0],
    selected: proposed,
    start: sample.at,
    selectPlace: false,
  }
  drawSwitch()
}
function drawSwitch() {
  const d = switchDraft,
    a = activeEntry()
  if (!d || !a) return
  const list = scopedOptions(d.place)
  let content =
    '<div class="switch-from">Current: <strong>' +
    esc(a.path[2]) +
    "</strong> · " +
    esc(a.path[0]) +
    "</div>"
  content +=
    '<div class="switch-place"><span>Place: <b>' +
    esc(d.place) +
    '</b></span><button type="button" class="link" data-switch-place>' +
    (d.selectPlace ? "Keep this place" : "Change place") +
    "</button></div>"
  if (d.selectPlace) {
    content +=
      '<div class="choices">' +
      Object.entries(tree)
        .map(
          ([v, data], j) =>
            '<button type="button" class="choice" data-place-index="' +
            j +
            '" aria-pressed="' +
            (v === d.place) +
            '">' +
            icon(data.icon) +
            esc(v) +
            "</button>"
        )
        .join("") +
      "</div>"
  } else {
    content +=
      '<div class="micro switch-caption">DOING NEXT</div><div class="choices switch-choices">' +
      list
        .map(
          (p, j) =>
            '<button type="button" class="choice" data-switch-index="' +
            j +
            '" aria-pressed="' +
            !!(d.selected && samePath(p, d.selected)) +
            '"' +
            (samePath(p, a.path) ? " disabled" : "") +
            ">" +
            icon(named(p, 2)) +
            esc(p[2]) +
            "</button>"
        )
        .join("") +
      "</div>"
  }
  if (d.selected && !d.selectPlace) {
    content +=
      '<form id="switch-form" class="switch-form"><label for="switch-at">Started</label><input id="switch-at" type="time" step="60" value="' +
      val(d.start) +
      '" required max="' +
      val(sample.at) +
      '"><div class="quicktime"><button type="button" data-switch-fill="0">Now</button><button type="button" data-switch-fill="5">5 min ago</button></div><div class="preview" id="switch-preview" aria-live="polite"></div><div class="sheet-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit" id="save-switch">Save switch</button></div></form>'
  } else
    content +=
      '<button type="button" class="secondary short" data-cancel>Cancel</button>'
  panel("START A DIFFERENT ACTIVITY", "Switch activity", content)
  if ($("switch-form")) {
    $("switch-at").addEventListener("input", () => {
      d.start = min($("switch-at").value)
      switchPreview()
    })
    $("switch-form").addEventListener("submit", (ev) => {
      ev.preventDefault()
      if ($("save-switch").disabled || !switchValid()) return
      path = [...d.selected]
      source = [2, 2, 2]
      duration = estimate(path)
      commit(d.start)
    })
    switchPreview()
  }
}
function switchValid() {
  const a = activeEntry(),
    d = switchDraft
  return !!(
    d &&
    a?.id === d.fromId &&
    d.selected &&
    !samePath(a.path, d.selected) &&
    Number.isInteger(d.start) &&
    d.start > a.start &&
    d.start <= sample.at &&
    !entries.some(
      (x) =>
        x.id !== a.id &&
        x.start < sample.at &&
        (x.end ?? (x.superseded ? x.start + 1 : sample.at)) > d.start
    )
  )
}
function switchPreview() {
  const d = switchDraft,
    a = activeEntry(),
    ok = switchValid()
  $("switch-preview").classList.toggle("warn", !ok)
  $("switch-preview").textContent = ok
    ? (d.start <= endsNear(a)
        ? a.path[2] + " ends · " + fmt(d.start)
        : a.path[2] + " ends at an unknown time") +
      " / " +
      d.selected[2] +
      " starts · " +
      fmt(d.start)
    : "Choose a start after the current activity began, no later than Now, without overlapping a different entry."
  $("save-switch").disabled = !ok
}
function linkedPrevious() {
  if (!editing || $("keep-gap")?.checked) return null
  return (
    entries.find(
      (x) =>
        x.id === editing.linkedFrom &&
        x.endLinkedTo === editing.id &&
        x.end === editing.start
    ) ?? null
  )
}
function hasLinkedPrevious() {
  return entries.some(
    (x) =>
      x.id === editing?.linkedFrom &&
      x.endLinkedTo === editing?.id &&
      x.end === editing?.start
  )
}
function openTime(id = null) {
  note("")
  editing = entries.find((x) => x.id === id) ?? null
  sheetMode = "time"
  panel(
    editing ? "EDIT THIS ENTRY" : "SAVE START TIME",
    editing ? "Change start" : "When did it start?",
    '<p class="edit-copy">' +
      esc((editing?.path ?? path).join(" › ")) +
      '</p><form id="time-form"><label for="at">Started</label><input id="at" type="time" step="60" required value="' +
      val(editing?.start ?? sample.at) +
      '" max="' +
      val(sample.at) +
      '"><div class="quicktime"><button type="button" data-fill="0">Now</button><button type="button" data-fill="5">5 min ago</button><button type="button" data-fill="15">15 min ago</button></div><div class="preview" id="time-preview" aria-live="polite"></div>' +
      (hasLinkedPrevious()
        ? '<details class="boundary-options"><summary>Leave the previous end unchanged</summary><label><input id="keep-gap" type="checkbox">Keep its original end time</label></details>'
        : "") +
      '<div class="sheet-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button id="save-time" class="primary" type="submit">' +
      (editing ? "Save correction" : "Save start") +
      "</button></div></form>"
  )
  $("at").addEventListener("input", preview)
  $("keep-gap")?.addEventListener("change", preview)
  $("time-form").addEventListener("submit", (e) => {
    e.preventDefault()
    if (!$("save-time").disabled) commit(min($("at").value))
  })
  preview()
}
function overlaps(t) {
  const end = editing?.end ?? sample.at
  const prev = linkedPrevious()
  return entries.filter(
    (x) =>
      x.id !== editing?.id &&
      x.id !== prev?.id &&
      !(x.end === null && !x.superseded && !editing) &&
      t < (x.end ?? (x.superseded ? x.start + 1 : sample.at)) &&
      end > x.start
  )
}
function valid(t) {
  return (
    Number.isInteger(t) &&
    t >= 0 &&
    t <= sample.at &&
    (!editing || editing.end === null || t < editing.end)
  )
}
function preview() {
  const t = min($("at").value),
    prev = linkedPrevious(),
    ok = valid(t) && (!prev || t > prev.start),
    c = ok ? overlaps(t) : []
  const el = $("time-preview")
  el.classList.toggle("warn", c.length > 0 || !ok)
  el.textContent = !ok
    ? "Choose a start after the previous activity began and no later than Now."
    : c.length
      ? "Overlaps " +
        c
          .map(
            (x) =>
              x.path[2] +
              " " +
              fmt(Math.max(t, x.start)) +
              "–" +
              fmt(Math.min(editing?.end ?? sample.at, x.end ?? sample.at))
          )
          .join(", ") +
        ". Nothing will change. Pick a different time or cancel."
      : editing
        ? prev
          ? prev.path[2] +
            " ends · " +
            fmt(t) +
            " / " +
            editing.path[2] +
            " starts · " +
            fmt(t) +
            ". No new entry."
          : hasLinkedPrevious() && t > editing.start
            ? "Leave " +
              fmt(editing.start) +
              "–" +
              fmt(t) +
              " unrecorded. " +
              editing.path[2] +
              " starts · " +
              fmt(t) +
              "."
            : "Start " + fmt(editing.start) + " → " + fmt(t) + ". Same entry."
        : "Save " + path[2] + " from " + fmt(t) + "."
  $("save-time").disabled = !ok || c.length > 0
}
function commit(t) {
  const linked = linkedPrevious()
  if (!valid(t) || (linked && t <= linked.start) || overlaps(t).length) {
    if (sheetMode !== "time") {
      openTime()
      $("at").value = val(t)
      preview()
    }
    return
  }
  const edit = editing
  if (edit) {
    if (linked) {
      linked.end = t
    } else if (hasLinkedPrevious() && t !== edit.start) {
      const prior = entries.find((x) => x.id === edit.linkedFrom)
      if (prior) {
        delete prior.endLinkedTo
        if (t > prior.end) edit.gapAfter = prior.id
      }
      delete edit.linkedFrom
    }
    edit.start = t
  } else {
    const running = activeEntry()
    if (running && t <= running.start) {
      openTime()
      $("at").value = val(t)
      $("time-preview").textContent =
        "Choose a time after the current activity began."
      $("save-time").disabled = true
      return
    }
    const adjacent = !!running && t <= endsNear(running)
    if (running && adjacent) {
      running.end = t
      running.endLinkedTo = next
    } else if (running) running.superseded = true
    entries.push({
      id: next++,
      path: [...path],
      start: t,
      end: null,
      expected: duration,
      ...(running && adjacent ? { linkedFrom: running.id } : {}),
    })
    picked = true
  }
  const title = edit ? edit.path[2] : path[2]
  close()
  render()
  note((edit ? "Updated: " : "Saved: ") + title + " · started " + fmt(t) + ".")
}
$("screen").addEventListener("click", (e) => {
  const b = e.target.closest("button")
  if (!b) return
  if (b.dataset.level !== undefined)
    changeLayer(Number(b.dataset.level), Number(b.dataset.depth))
  if (b.hasAttribute("data-time")) openTime()
  if (b.dataset.fast !== undefined) commit(sample.at - Number(b.dataset.fast))
  if (b.dataset.edit) openTime(Number(b.dataset.edit))
  if (b.dataset.review !== undefined) {
    const gap = missedSegments()[Number(b.dataset.review)]
    if (gap) openReview(gap)
    return
  }
  if (b.hasAttribute("data-practice-start")) showExercise("clock")
  if (b.hasAttribute("data-practice-direct")) showExercise("direct")
  if (b.hasAttribute("data-advance")) advance()
  if (b.hasAttribute("data-duration")) {
    sheetMode = "duration"
    panel(
      "ESTIMATE ONLY",
      "Expected length",
      '<p>When this estimate runs out, Clock can ask again or suggest what comes next. It does not end the activity.</p><div class="choices duration-picks">' +
        [10, 15, 20, 30, 45, 60, 90, 120]
          .map(
            (n) =>
              '<button class="choice" type="button" data-duration-value="' +
              n +
              '">' +
              n +
              " min</button>"
          )
          .join("") +
        "</div>"
    )
  }

  if (b.hasAttribute("data-practice-skip")) {
    opportunity = "dismissed"
    render()
    note("Not now. Your lunch break is still recorded.")
  }
  if (b.hasAttribute("data-switch")) openSwitch()
  if (b.hasAttribute("data-next")) {
    const a = activeEntry(),
      f = elapsedGuesses.findLast(
        (g) => g.from <= sample.at && g.until > sample.at
      )
    const q = a ? (f?.path ?? (picked ? nextGuess(a) : sample.path)) : null
    if (a && q) openSwitch(q)
  }
})
$("sheet-body").addEventListener("click", (e) => {
  const b = e.target.closest("button")
  if (!b) return
  if (b.dataset.activity !== undefined)
    replaceActivity(Number(b.dataset.activity))
  if (b.dataset.i !== undefined)
    replaceLayer(Number(b.dataset.i), Number(b.dataset.j))
  if (b.dataset.fill !== undefined) {
    $("at").value = val(sample.at - Number(b.dataset.fill))
    preview()
  }
  if (b.hasAttribute("data-switch-place") && switchDraft) {
    switchDraft.selectPlace = !switchDraft.selectPlace
    drawSwitch()
    return
  }
  if (b.dataset.placeIndex !== undefined && switchDraft) {
    const place = Object.keys(tree)[Number(b.dataset.placeIndex)]
    if (place !== switchDraft.place) {
      switchDraft.place = place
      switchDraft.selected = null
    }
    switchDraft.selectPlace = false
    drawSwitch()
    return
  }
  if (b.dataset.switchIndex !== undefined && switchDraft) {
    switchDraft.selected = scopedOptions(switchDraft.place)[
      Number(b.dataset.switchIndex)
    ]
    drawSwitch()
    $("switch-at")?.focus()
    return
  }
  if (b.dataset.switchFill !== undefined && switchDraft) {
    switchDraft.start = sample.at - Number(b.dataset.switchFill)
    $("switch-at").value = val(switchDraft.start)
    switchPreview()
    return
  }
  if (b.dataset.durationValue) {
    duration = Number(b.dataset.durationValue)
    if (picked && activeEntry()) activeEntry().expected = duration
    close()
    render()
    return
  }
  if (b.dataset.answer) {
    if (currentAttempt) currentAttempt.started ??= sample.at
    const correct = b.dataset.answer === "yes"
    $("answer-feedback").textContent = correct
      ? "Right: “Are you busy now?”"
      : "Not quite. Try the other answer."
    $("finish-sample").disabled = !correct
  }
  if (
    b.hasAttribute("data-finish") &&
    !b.disabled &&
    currentAttempt &&
    currentAttempt.completed === undefined
  ) {
    currentAttempt.completed = sample.at
    if (currentAttempt.route === "clock") opportunity = "completed"
    close()
    render()
    note(
      "TOPIK module recorded one completed sample. No Clock activity was changed."
    )
  }
  if (b.hasAttribute("data-cancel")) close()
})
$("close-sheet").onclick = close
$("sheet").addEventListener("cancel", (e) => {
  e.preventDefault()
  close()
})
$("scenario").onchange = () => reset()
$("reset").onclick = () => reset()
$("now").onclick = () => {
  tab = "now"
  render()
}
$("today").onclick = () => {
  tab = "today"
  render()
}
$("practice").onclick = () => {
  tab = "practice"
  render()
}
$("screen").addEventListener("change", (e) => {
  const key = e.target.dataset.goal
  if (!key) return
  if (e.target.checked) enabled.add(key)
  else enabled.delete(key)
})
const demo = new URLSearchParams(location.search).get("demo")
if (demo === "day") $("scenario").value = "day"
reset()
if (demo === "lunch") {
  $("scenario").value = "car"
  reset("car")
  path = ["In the car", "Rest", "Parked on lunch"]
  source = [0, 2, 2]
  entries.push({
    id: next++,
    path: [...path],
    start: sample.at - 5,
    end: null,
    expected: 20,
  })
  picked = true
  note("Sample starts with your parked lunch already logged.")
  render()
}
