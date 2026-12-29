"use strict";
const icons={
 brief:"M3 7h18v13H3z M8 7V4h8v3 M3 13h18 M10 13v2h4v-2",
 calendar:"M4 5h16v15H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2",
 code:"m8 6-5 6 5 6 M16 6l5 6-5 6 M13 4l-2 16",
 message:"M4 4h16v12H9l-5 4z M8 8h8 M8 12h6",
 check:"m5 12 4 4L20 5",
 clock:"M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18 M12 7v5l3 2",
 map:"M12 21S5 13 5 9a7 7 0 0 1 14 0c0 4-7 12-7 12z M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
 bolt:"m13 2-9 12h7l-1 8 10-12h-7z",
 list:"M8 6h12 M8 12h12 M8 18h12 M4 6h.1 M4 12h.1 M4 18h.1",
 focus:"M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 9h6v6H9z",
 inbox:"M3 4h18v15H3z M3 12h5l2 3h4l2-3h5",
 chart:"M4 3v17h17 M8 16v-4 M13 16V7 M18 16v-6",
 search:"M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M15 15l5 5",
 book:"M4 4h7c2 0 3 1 3 3v13c-1-2-3-2-5-2H4z M14 7c0-2 1-3 3-3h3v14h-2c-2 0-3 0-4 2",
 link:"M10 13l4-4 M9 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0 M15 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
 warning:"M12 3 2 21h20z M12 9v5 M12 17h.1",
 spark:"M12 3l2 6 6 3-6 2-2 7-2-7-6-2 6-3z",
 send:"M3 4l18 8-18 8 4-8z M7 12h14",
 shield:"M12 2l8 4v6c0 5-8 10-8 10S4 17 4 12V6z M8 12l3 3 5-6",
 lock:"M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4",
 info:"M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18 M12 11v6 M12 7h.1",
 dollar:"M12 2v20 M17 6H9a4 4 0 0 0 0 8h6a4 4 0 0 1 0 8",
 briefcase:"M3 7h18v13H3z M8 7V4h8v3 M3 13h18",
 person:"M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2",
 archive:"M3 4h18v5H3z M5 9v12h14V9 M9 13h6",
 edit:"M4 16v4h4L20 8l-4-4z M14 6l4 4",
 bookmark:"M6 3h12v18l-6-5-6 5z",
 hourglass:"M6 3h12 M6 21h12 M8 3v4l8 10v4 M16 3v4L8 17v4",
 minus:"M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18 M8 12h8"
};
function icon(name,additional=""){return '<svg class="icon '+additional+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(icons[name]||icons.info)+'"/></svg>'}
const sample=[
 {id:"interview",type:"interview",label:"Schedule an interview",glyph:"calendar",company:"Northline Systems",mark:"N",color:"",role:"Backend Engineer",applied:"Dec 6",ago:"23 days ago",board:"Indeed",deadline:"Dec 30 · 5 PM PT",urgency:0,ask:"Pick a time for a 30-minute recruiter screen.",companyAbout:"Builds warehouse tracking software for logistics teams.",roleFacts:["Rust services and asynchronous systems","PostgreSQL; event-driven inventory","Hybrid · Sacramento, CA"],why:"Strong overlap with your Rust, reliability and backend systems work.",pay:"$125–155k",place:"Hybrid · Sacramento",level:"Mid-level",source:"“We'd like to schedule a 30-minute introductory call. Please select a time by December 30 at 5 PM Pacific.”",sourceDate:"Dec 29 · 8:42 AM",cta:"Choose a time",slots:["Wed, Dec 30 · 10:30 AM","Wed, Dec 30 · 2:00 PM","Thu, Dec 31 · 9:00 AM"],requires:"You choose the time; agent can relay it."},
 {id:"assessment",type:"assessment",label:"Complete an assessment",glyph:"code",company:"Cedar Health Tech",mark:"C",color:"purple",role:"Software Engineer, Integrations",applied:"Dec 12",ago:"17 days ago",board:"Company site",deadline:"Jan 2 · 11:59 PM PT",urgency:1,ask:"Complete a take-home API integration exercise.",companyAbout:"Makes software that connects healthcare systems.",roleFacts:["API integrations and malformed-data handling","Tests and documentation assessed","Remote · US"],why:"Backend development, API boundaries and reliability match the role.",pay:"Not stated",place:"Remote · US",level:"Not stated",source:"“Please complete the simulated API assessment within five days. Include tests, verification notes and an AI-use disclosure. AI tools are permitted.”",sourceDate:"Dec 28 · 4:18 PM",cta:"Review assessment",requires:"You approve the submission; an agent can help prepare it."},
 {id:"question",type:"question",label:"Answer a recruiter",glyph:"message",company:"Harbor Data",mark:"H",color:"green",role:"Backend Platform Developer",applied:"Dec 18",ago:"11 days ago",board:"LinkedIn",deadline:"No deadline stated",urgency:2,ask:"Confirm whether you can work two days onsite.",companyAbout:"Develops workflow and reporting software for small businesses.",roleFacts:["API platform; distributed systems","Two office days each week","Hybrid · Oakland, CA"],why:"Server-side architecture is relevant; commute is the open tradeoff.",pay:"$110–140k",place:"Hybrid · Oakland",level:"Mid-level",source:"“Before we move forward, can you confirm whether you're comfortable coming to our Oakland office two days a week?”",sourceDate:"Dec 29 · 9:12 AM",cta:"Review reply",requires:"Your preference must be confirmed. No answer is inferred."},
 {id:"match",type:"match",label:"Identify the application",glyph:"warning",company:"Morrow Labs",mark:"M",color:"gold",role:"Role unspecified",applied:"Unknown",ago:"Unmatched",board:"Email",deadline:"No deadline stated",urgency:3,ask:"A recruiter wants an introductory call, but the original application is unclear.",companyAbout:"Two matching fictional applications. Don't invent which one this refers to.",roleFacts:["Backend Engineer · applied Dec 8","Infrastructure Developer · applied Dec 17","Same company; no reference ID in reply"],why:"Role match needs clarification before a response is sent.",pay:"Unknown",place:"Unknown",level:"Unknown",source:"“Thanks for your application. Could we set up an introductory call this week?”",sourceDate:"Dec 29 · 9:37 AM",cta:"Resolve match",requires:"Agent can ask which role; you can choose if you recognize it."}
];
const extra=[
 {id:"offer",type:"offer",label:"Review an offer",glyph:"briefcase",company:"Ridge Computing",mark:"R",color:"green",role:"Systems Software Engineer",applied:"Nov 25",ago:"34 days ago",board:"Company site",deadline:"Jan 4 · 5 PM",urgency:1.5,ask:"Review a written offer and confirm whether you want to proceed.",companyAbout:"Develops reliability tools for industrial systems.",roleFacts:["Rust services and observability","Hybrid · Roseville, CA","On-call rotation"],why:"Strong domain fit; compensation and on-call terms need review.",pay:"$138k base",place:"Hybrid · Roseville",level:"Mid-level",source:"“We are pleased to extend an offer. Please review the attached terms by January 4.”",sourceDate:"Dec 29 · 10:02 AM",cta:"Review offer",requires:"Only you may accept or decline an offer."},
 {id:"reschedule",type:"interview",label:"Reschedule an interview",glyph:"calendar",company:"Pine Network",mark:"P",color:"purple",role:"Infrastructure Engineer",applied:"Dec 9",ago:"20 days ago",board:"Indeed",deadline:"Dec 30 · noon",urgency:.5,ask:"The original interview was cancelled. Choose a replacement time.",companyAbout:"Builds managed networking software.",roleFacts:["Linux systems and network services","Remote · US","Reliability and operational tooling"],why:"Relevant systems background; role is still active.",pay:"Not stated",place:"Remote · US",level:"Not stated",source:"“Our interviewer is unavailable for the original time. Please choose one of the replacement times.”",sourceDate:"Dec 29 · 10:15 AM",cta:"Choose replacement",slots:["Wed, Dec 30 · 3:00 PM","Thu, Dec 31 · 10:00 AM"],requires:"New time must be confirmed; old appointment is cancelled."}
];
const additional=[
 {id:"cedar-screen",type:"interview",label:"Schedule an interview",glyph:"calendar",company:"Cedar Health Tech",mark:"C",color:"purple",role:"Software Engineer, Integrations",applied:"Dec 12",ago:"17 days ago",board:"Company site",deadline:"Dec 31 · 5 PM PT",urgency:1.4,ask:"Select a 20-minute screening call. The API assessment is still separately due.",companyAbout:"Makes software that connects healthcare systems.",roleFacts:["API integrations and malformed-data handling","Tests and documentation assessed","Remote · US"],why:"Backend development and reliability match the role.",pay:"Not stated",place:"Remote · US",level:"Not stated",source:"“We’d like to arrange a screening call as well. Please choose a time by Thursday; the coding assessment remains due January 2.”",sourceDate:"Dec 29 · 11:02 AM",cta:"Choose a time",slots:["Thu, Dec 31 · 10:30 AM","Mon, Jan 4 · 1:00 PM"],requires:"You choose the time; agent can relay it."},
 {id:"second-assessment",type:"assessment",label:"Complete an assessment",glyph:"code",company:"Larch Data",mark:"L",color:"",role:"Software Engineer",applied:"Dec 17",ago:"12 days ago",board:"Company site",deadline:"Jan 5 · 5 PM PT",urgency:1.8,ask:"Review a take-home design exercise and decide whether to proceed.",companyAbout:"Develops reporting infrastructure.",roleFacts:["Backend APIs","Data pipelines","Remote · US"],why:"Data pipeline work fits your experience.",pay:"Not captured",place:"Remote · US",level:"Not captured",source:"“We’ve attached a design exercise. Please send the completed response by January 5.”",sourceDate:"Dec 29 · 1:20 PM",cta:"Review assessment",requires:"You approve submission; agent can help prepare."},
 {id:"opaque",type:"match",label:"Read board message",glyph:"warning",company:"Stonebridge Services",mark:"S",color:"gold",role:"Role not identified",applied:"Unknown",ago:"Unmatched",board:"Indeed",deadline:"Not known",urgency:3.2,ask:"Indeed says you have a message. The employer's actual words are unavailable.",companyAbout:"Not captured. The notice does not identify the role.",roleFacts:["No readable request","No confirmed deadline","No verified application match"],why:"Not captured; do not infer fit or match.",pay:"Not captured",place:"Not captured",level:"Not captured",source:"“You have a new message.”",sourceDate:"Dec 29 · 2:01 PM",cta:"Inspect notice",requires:"Agent can retrieve the board message if authorized; no reply or meeting inferred.",opaque:true}
];
const archived=[
 {company:"Alpine Works",role:"Systems Engineer",date:"Dec 7",state:"Rejected",note:"Recorded automatically · mock email cleanup confirmed"},
 {company:"Fieldstone Software",role:"Backend Engineer",date:"Nov 24",state:"No reply observed",note:"30 days without a reply · not classified as rejection"}
];
const waiting=[
 {company:"Threadline Analytics",role:"Rust Engineer",date:"Dec 21",state:"Awaiting reply",note:"Application receipt captured · Indeed"},
 {company:"Birch Cloud",role:"Platform Engineer",date:"Dec 24",state:"Awaiting reply",note:"Application receipt captured · Agent-assisted"},
 {company:"Eastbank Tech",role:"Software Engineer",date:"Dec 28",state:"Interview completed",note:"Your part finished · awaiting employer"}
];
const initial={mode:"explore",view:"Today",detail:null,focus:0,stage:"",chosen:null,draft:"",sync:true,mailOpen:false,archive:false,filter:"",actions:{},scout:{},interviewTab:"upcoming",extended:true,concern:null,bucket:null,slide:0,cleanup:{},drafts:{},notice:"",demoNow:Date.parse("2026-12-29T09:45:00-08:00")};
let state=structuredClone(initial);
try{const saved=JSON.parse(localStorage.getItem("job-prototype-v2")||"null");if(saved&&saved.actions){state={...initial,...saved,mode:"explore",detail:null,stage:"",chosen:null,view:"Today",concern:null,bucket:null,slide:0}}}catch{}
const app=document.getElementById("app");
function esc(s){return String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]))}
function save(){try{localStorage.setItem("job-prototype-v2",JSON.stringify(state))}catch{}}
const btn=(text,action,cls="",extra="")=>'<button type="button" data-action="'+action+'" class="'+cls+'" '+extra+'>'+text+'</button>';
function nav(){return '<nav class="nav" aria-label="Jobs views">'+[["Today","inbox"],["Scout","search"],["Record","chart"],["Interview","book"]].map(([v,i])=>btn(icon(i)+esc(v),"nav:"+v,"",state.view===v?'aria-current="page"':"")).join("")+'</nav>'}
function roleCard(t){return '<div class="role"><span class="company-mark '+t.color+'">'+t.mark+'</span><div><h2>'+esc(t.role)+'</h2><p>'+esc(t.company)+' · '+esc(t.applied==='Unknown'?'Application unknown':'Applied '+t.ago)+'</p></div></div>'}
function chip(i,txt){return '<span class="chip">'+icon(i)+esc(txt)+'</span>'}
function actionKind(t){return '<div class="kind '+t.type+'">'+icon(t.glyph)+esc(t.label)+'<span class="push">'+esc(t.deadline)+'</span></div>'}
function allTasks(){return state.extended?[...sample,...extra,...additional].sort((a,b)=>a.urgency-b.urgency):sample}
const DEADLINES={interview:"2026-12-30T17:00:00-08:00",assessment:"2027-01-02T23:59:00-08:00",offer:"2027-01-04T17:00:00-08:00",reschedule:"2026-12-30T12:00:00-08:00","cedar-screen":"2026-12-31T17:00:00-08:00","second-assessment":"2027-01-05T17:00:00-08:00"};
function rawStatus(t){return state.actions[t.id]?.status||"New"}
function expired(t){const cutoff=DEADLINES[t.id];return !!cutoff&&state.demoNow>Date.parse(cutoff)&&["New","Needs you","Draft in progress","Later","Agent preparing"].includes(rawStatus(t))}
function statusOf(t){return expired(t)?"Expired":rawStatus(t)}
function deadlineOf(t){const cutoff=DEADLINES[t.id];if(!cutoff)return null;const remaining=Date.parse(cutoff)-state.demoNow;return {remaining,near:remaining>=0&&remaining<=48*3600*1000}}
function dueLabel(t){const d=deadlineOf(t);if(!d)return "No verified cutoff";if(expired(t))return "Expired";if(d.remaining<0)return "Cutoff passed · reconcile delivery";const hours=Math.ceil(d.remaining/3600000);return hours<=24?"Due within "+hours+"h":hours<=48?"Due within 2 days":"Deadline set"}
function nowLabel(){return new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"}).format(new Date(state.demoNow))+" PT"}
function pending(){return allTasks().filter(t=>["New","Needs you"].includes(statusOf(t)))}
function active(t){return ["New","Needs you","Not confirmed","Draft in progress"].includes(statusOf(t))}
function actionCard(t,focus=false){return '<article class="card '+(t.urgency===0?'urgent ':'')+(focus?'focus':'')+'">'+actionKind(t)+roleCard(t)+'<p class="ask">'+esc(t.ask)+'</p><div class="facts">'+chip("map",t.place)+chip("brief",t.board)+'</div>'+(focus?'<div class="divider"><p class="eyebrow">Why this role?</p><p class="ask" style="margin-top:6px">'+esc(t.why)+'</p><p class="source" style="margin-top:6px">'+esc(t.companyAbout)+'</p><div class="facts" style="margin-top:8px">'+chip("dollar",t.pay)+chip("person",t.level)+'</div></div>':'')+(state.actions[t.id]?.status==="Not confirmed"?'<p class="warning">Previous action not confirmed. Check before trying again.</p>':'')+'<div class="actions">'+btn(icon(t.glyph)+esc(t.cta),"open:"+t.id,"primary")+btn("Later","later:"+t.id,"smallbutton")+'</div></article>'}
function shell(){return '<div class="shell"><aside class="intro"><div class="eyebrow">Jobs module · design study</div><h1>Zoom into<br>what matters.</h1><p>Start at areas of concern. Narrow by the next step, choose an application, then review the individual job in a short slideshow.</p><div class="note"><p><strong style="color:var(--text)">Try it:</strong> schedule an interview, review the assessment, or answer the recruiter. Every action and receipt is simulated.</p><p>Fictional requests only. Rejections are kept off Today; recommended jobs live under Scout. Nothing connects to your inbox, APK, or employer.</p><div class="demo-controls">'+btn("Reset sample","reset")+btn("Advance 2 days","advance")+btn(state.sync?"Simulate offline":"Restore sync","sync")+btn(state.extended?"Standard examples":"More examples","extended")+'</div></div></aside><section class="phone" aria-label="Interactive mobile prototype"><header class="appbar"><div class="brand">'+icon("briefcase")+'<strong>Jobs</strong></div><span class="prototype-badge">Fictional preview</span></header><div class="sync '+(state.sync?"":"bad")+'">'+icon(state.sync?"shield":"warning")+'<span>'+ (state.sync?"Mail checked · 9:45 AM":"Not synced · last checked 9:45 AM")+'</span>'+btn("Details","mail","")+'</div><main class="content" id="screen" tabindex="-1">'+renderView()+'</main>'+nav()+'</section></div>'}
function renderView(){if(state.mailOpen)return mailView();if(state.detail)return slideDetail();switch(state.view){case"Scout":return scout();case"Record":return record();case"Interview":return interview();default:return explorer()}}
function today(){const p=pending();const deferred=allTasks().filter(t=>state.actions[t.id]?.status==="Later");const progressing=allTasks().filter(t=>state.actions[t.id]&&!active(t)&&state.actions[t.id].status!=="Later"&&state.actions[t.id].status!=="Declined");let html='<div class="headline"><div><h1>Needs you</h1><p class="sub">'+(state.sync?"Only decisions that are still yours.":"Showing your last verified requests.")+'</p></div><span class="count">'+p.length+'</span></div>';
if(!p.length){html+='<div class="panel empty">'+icon(state.sync?"check":"warning")+'<h2>'+(state.sync?"Nothing needs you right now":"No unresolved requests in the last check")+'</h2><p>'+(state.sync?"New requests appear here. Routine updates stay in Record.":"Mail may have changed since the last sync.")+'</p></div>'}
else if(state.mode==="queue"){html+='<div class="stack">'+p.map(t=>actionCard(t)).join("")+'</div>'}
else{state.focus=Math.max(0,Math.min(state.focus,p.length-1));let t=p[state.focus];html+='<div class="row"><span class="muted mini">Decision '+(state.focus+1)+' of '+p.length+'</span><span class="muted mini" style="margin-left:auto">Prioritized by due time</span></div><div class="focus-steps">'+p.map((_,i)=>'<span class="'+(i===state.focus?"on":"")+'"></span>').join("")+'</div>'+actionCard(t,true)+'<div class="next-row">'+btn("Previous","prev","",state.focus===0?"disabled":"")+btn("Next decision","next","",state.focus===p.length-1?"disabled":"")+'</div>'}
if(progressing.length)html+='<div class="section-title">IN PROGRESS</div><div class="panel timeline">'+progressing.map(t=>statusRow(t)).join("")+'</div>';
if(deferred.length)html+='<div class="section-title">SAVED FOR LATER</div><div class="panel timeline">'+deferred.map(t=>'<div class="row"><div class="grow"><strong>'+esc(t.company)+'</strong><small>'+esc(t.label)+'</small></div>'+btn("Resume","resume:"+t.id,"smallbutton")+'</div>').join("")+'</div>';
html+='<div class="section-title">DISCOVERY</div><div class="panel"><div class="row">'+icon("search")+'<div class="grow"><strong>New jobs to review</strong><small>Recommendations, separate from employer responses.</small></div>'+btn("Scout","nav:Scout","smallbutton")+'</div></div><p class="bottom-note">Application acknowledgements and non-actionable outcomes are recorded in the background.</p>';return html}
function statusRow(t){let a=state.actions[t.id];return '<div class="row">'+icon(t.glyph)+'<div class="grow"><strong>'+esc(t.company)+'</strong><small>'+esc(a.note||t.label)+'</small><span class="status '+(a.status==="Waiting for receipt"||a.status==="Agent preparing"?"violet":"")+'">'+esc(a.status)+'</span></div>'+btn("View","open:"+t.id,"smallbutton")+'</div>'}
function context(t){return '<section class="panel"><div class="row"><h3 class="grow">Job debrief</h3><span class="muted mini">At application</span></div><div class="snapshot"><div class="tile">'+icon("map")+'<small>Work setup</small><strong>'+esc(t.place)+'</strong></div><div class="tile">'+icon("dollar")+'<small>Pay range</small><strong>'+esc(t.pay)+'</strong></div><div class="tile">'+icon("calendar")+'<small>Applied</small><strong>'+esc(t.applied)+'</strong></div><div class="tile">'+icon("brief")+'<small>Source</small><strong>'+esc(t.board)+'</strong></div></div><div class="cliff"><div>'+icon("briefcase")+'<span><strong>Company</strong><br>'+esc(t.companyAbout)+'</span></div>'+t.roleFacts.map(f=>'<div>'+icon("check")+'<span>'+esc(f)+'</span></div>').join("")+'</div><div class="divider cliff"><div>'+icon("bolt")+'<span><strong>Why you applied</strong><br>'+esc(t.why)+'</span></div></div><p class="source">Snapshot captured with the application · fictional, not independently researched.</p><details><summary>'+icon("book")+'Original posting summary</summary><p>'+esc(t.roleFacts.join(". "))+'. These are the archived example facts, not a current listing.</p></details></section>'}
function detail(){const t=allTasks().find(x=>x.id===state.detail);if(!t)return today();if(expired(t))return '<div class="detail-header">'+btn("‹ Back","back","smallbutton")+'</div><div class="panel"><h2>Reply window closed</h2><p>Verified deadline passed; the record is retained.</p></div>'+context(t);const a=state.actions[t.id];let html='<div class="detail-header">'+btn("‹ Back","back","smallbutton")+'<span class="muted mini">'+esc(t.company)+'</span></div><div class="stack"><section class="card '+(t.urgency===0?"urgent":"")+'">'+actionKind(t)+roleCard(t)+'<h2>What they want</h2><p class="ask">'+esc(t.ask)+'</p><div class="row">'+icon("person")+'<span class="source">'+esc(t.requires)+'</span></div><details><summary>'+icon("message")+'Source excerpt · '+esc(t.sourceDate)+'</summary><p>'+esc(t.source)+'</p></details></section>';
if(a?.status==="Not confirmed"){html+='<section class="panel"><h3>Delivery not confirmed</h3><p class="warning">Do not repeat the action until the original request is reconciled. '+esc(a.note)+'</p>'+btn("Simulate original receipt found","receipt:"+t.id,"primary",state.sync?"":"disabled")+btn("Simulate verified not sent","resume:"+t.id,"smallbutton",state.sync?"":"disabled")+'</section>'+context(t)+'</div>';return html}
if(a&&!active(t)){html+='<section class="panel"><div class="row">'+icon(a.status==="Confirmed"?"check":"clock")+'<h3>'+esc(a.status)+'</h3></div><p class="ask">'+esc(a.note)+'</p><p class="source">Prototype only. No real external action occurred.</p>';
if(a.status==="Waiting for receipt"){html+=btn("Simulate confirmed receipt","receipt:"+t.id,"primary",state.sync?"":"disabled")+btn("Simulate no confirmation","unconfirmed:"+t.id,"smallbutton")}
if(a.status==="Agent preparing"){html+=btn("Simulate draft ready","draftready:"+t.id,"primary")}
if(a.status==="Later"||a.status==="Declined")html+=btn("Resume request","resume:"+t.id,"smallbutton");
html+='</section>'+context(t)+'</div>';return html}
html+=context(t)+'<section class="panel"><h3>Next step</h3>'+(state.stage==="offline"?'<p class="warning">Offline. Reconnect before requesting agent work.</p>':"")+(a?.status==="Needs you"?'<p class="success">Agent preparation is ready for your review (simulated). No submission or employer response has been sent.</p>':"");
if(t.type==="interview"){html+='<fieldset><legend>Available time · Pacific</legend>'+t.slots.map((s,i)=>btn('<span><b>'+esc(s)+'</b><small>'+(t.id==='cedar-screen'?'20':'30')+'-minute call</small></span>'+(state.chosen===i?icon("check"):""),"slot:"+i,"slot "+(state.chosen===i?"active":""),'aria-pressed="'+(state.chosen===i)+'"')).join("")+'</fieldset>'+btn(icon("calendar")+"Review booking request","reviewtime","primary",state.chosen===null?"disabled":"");if(state.stage==="reviewtime")html+='<div class="warning">Selected: '+esc(t.slots[state.chosen])+'. Confirming only queues a simulated booking request, not a confirmed interview.</div>'+btn("Confirm request","send:"+t.id,"primary",state.sync?"":"disabled")+(!state.sync?'<p class="warning">Offline: keep selection, reconnect before sending.</p>':"")}
else if(t.type==="assessment"){html+='<div class="snapshot"><div class="tile"><small>Time provided</small><strong>5 days</strong></div><div class="tile"><small>Task</small><strong>API integration</strong></div></div><div class="cliff"><div>'+icon("check")+'<span>Read assessment brief and scoring criteria</span></div><div>'+icon("check")+'<span>Tests, README, AI disclosure</span></div><div>'+icon("lock")+'<span>Submission remains yours to approve</span></div></div>'+btn(icon("spark")+"Ask agent to prepare","agent:"+t.id,"primary")+btn("View sample brief","brief:"+t.id,"smallbutton");if(state.stage==="brief")html+='<p class="warning">Sample task: fetch paginated mock data, handle errors, calculate alert lists, verify locally. No external link is used in this prototype.</p>'+btn("Record that I completed it","completed:"+t.id,"smallbutton")}
else if(t.id==="question"){html+='<p class="source">Choose your answer. No preference is assumed.</p><div class="inline-choice">'+btn("Yes, two days works","answer:yes","",state.chosen==="yes"?'aria-pressed="true"':"")+btn("No, remote only","answer:no","",state.chosen==="no"?'aria-pressed="true"':"")+btn("Ask for more details","answer:ask","",state.chosen==="ask"?'aria-pressed="true"':"")+'</div>';if(state.chosen!==null){html+='<label class="label" for="reply-draft">Draft reply · editable</label><textarea id="reply-draft">'+esc(state.draft)+'</textarea>'+btn(icon("send")+"Review simulated send","reviewreply","primary");if(state.stage==="reviewreply")html+='<p class="warning">Confirm the draft to queue a simulated email.</p>'+btn("Confirm reply","send:"+t.id,"primary",state.sync&&state.draft.trim()?"":"disabled")+(!state.sync?'<p class="warning">Offline: keep draft, reconnect before sending.</p>':"")}}
else if(t.id==="offer"){html+='<div class="snapshot"><div class="tile"><small>Base salary</small><strong>$138k</strong></div><div class="tile"><small>Decision due</small><strong>Jan 4 · 5 PM</strong></div></div><p class="source">Other terms and on-call obligations need confirmation. No agreement is inferred.</p>'+btn("Ask agent to compare terms","agent:"+t.id,"primary")+btn("Record my decision to review later","later:"+t.id,"smallbutton")}
else if(t.opaque){html+='<p class="warning">The board notice does not provide employer text. Do not invent a request or deadline.</p>'+btn("Ask agent to retrieve message","agent:"+t.id,"primary")}
else{html+='<p class="warning">The response doesn’t identify the role. Choose one only if recognized, or ask the agent to clarify.</p>'+btn("Backend Engineer · Dec 8","match:backend","",state.chosen==="backend"?'aria-pressed="true"':"")+btn("Infrastructure Developer · Dec 17","match:infra","",state.chosen==="infra"?'aria-pressed="true"':"")+btn("Ask agent to clarify","agent:"+t.id,"primary");if(state.chosen!==null)html+=btn("Confirm link to application","link:"+t.id,"primary")}
html+='<div class="action-footer">'+btn("Save for later","later:"+t.id,"smallbutton")+btn("Decline this step","decline:"+t.id,"ghost")+'</div></section></div>';return html}
function scout(){return '<div class="headline"><div><h1>Scout</h1><p class="sub">Recommendations are not replies.</p></div></div><div class="stack">'+[["Sandbar Computing","Rust Backend Engineer","Remote · US","Strong overlap with Rust systems work."],["Juniper Services","Platform Engineer","Hybrid · Davis","Event-driven services and deployment reliability."]].map(([c,r,p,w],i)=>'<article class="card"><div class="kind">'+icon("spark")+"Suggested job"+'</div><div class="role"><span class="company-mark">'+c[0]+'</span><div><h2>'+r+'</h2><p>'+c+'</p></div></div><div class="facts">'+chip("map",p)+'</div><p class="ask">'+w+'</p>'+(state.scout[i]?'<span class="status">'+esc(state.scout[i])+'</span>':'<div class="actions">'+btn("Ask agent to review","scout:"+i,"primary")+btn("Pass","pass:"+i,"smallbutton")+'</div>')+'</article>').join("")+'</div><p class="bottom-note">A recommendation never creates an application receipt. Agents should report verified submission results separately.</p>'}
function record(){const rows=[...allTasks().filter(t=>state.archive||!["Expired","Declined"].includes(statusOf(t))).map(t=>({company:t.company,role:t.role,date:t.applied,state:statusOf(t)==="New"?"Needs you":statusOf(t),note:expired(t)?"Verified response cutoff passed; prior record retained.":state.actions[t.id]?.note||t.label,id:t.id})),...waiting,...(state.archive?archived:[])].filter(r=>(r.company+" "+r.role).toLowerCase().includes(state.filter.toLowerCase()));return '<div class="headline"><div><h1>Record</h1><p class="sub">Applications and their current standing.</p></div></div><div class="panel"><input type="search" id="record-search" placeholder="Find a company or role" value="'+esc(state.filter)+'" aria-label="Search applications"><div class="record-controls">'+btn(state.archive?"Hide archived outcomes":"Include archived outcomes","archive","", 'aria-pressed="'+state.archive+'"')+'</div><div class="timeline">'+rows.map(r=>'<div class="row"><div class="grow"><strong>'+esc(r.role)+'</strong><small>'+esc(r.company)+' · '+esc(r.date)+'</small><span class="status '+(r.state==="Needs you"||r.state==="Not confirmed"?"warn":"")+'">'+esc(r.state)+'</span><small>'+esc(r.note)+'</small></div>'+(r.id?btn("Open","open:"+r.id,"smallbutton"):"")+'</div>').join("")+(!rows.length?'<p class="muted">No matching records.</p>':'')+'</div></div><p class="bottom-note">Archived non-actionable outcomes are hidden until requested. Silence is not inferred to be a rejection.</p>'}
function interview(){
 const confirmed=allTasks().filter(t=>t.type==="interview"&&state.actions[t.id]?.status==="Confirmed");
 return '<div class="headline"><div><h1>Interview</h1><p class="sub">Prepare for a verified appointment.</p></div></div><div class="stack">'+(confirmed.length?confirmed.map(t=>'<section class="panel"><div class="kind">'+icon("calendar")+'Scheduled · simulated receipt</div><h2>'+esc(t.company)+'</h2><p>'+esc(state.actions[t.id].note)+'</p><div class="cliff"><div>'+icon("check")+'<span>Review role snapshot</span></div><div>'+icon("book")+'<span>Prepare relevant examples</span></div></div>'+btn("Review job debrief","open:"+t.id,"primary")+'</section>').join(""):'<section class="panel"><div class="empty">'+icon("calendar")+'<h2>No confirmed appointment</h2><p>Scheduling requests remain in Today until a booking receipt arrives.</p></div>'+btn("See interview requests","concern:interview","primary")+'</section>')+'</div>';
}
function mailView(){const cleanupRows=Object.entries(state.cleanup||{});return '<div class="detail-header">'+btn("‹ Back","back","smallbutton")+'<span class="muted mini">Background automation</span></div><div class="headline"><div><h1>Mail handling</h1><p class="sub">Receipts and exceptions, not an inbox.</p></div></div><section class="panel"><h3>'+ (state.sync?"Last check · 9:45 AM":"Sync unavailable")+'</h3><p class="source">'+(state.sync?"Example scan checked job-related messages.":"Showing the last verified snapshot. No new mail or cleanup confirmed.")+'</p><div class="sourceflow"><span>Read</span> › <span>Classify</span> › <span>Durably record</span> › <span>Apply cleanup policy</span></div><div class="mail-list"><div class="row">'+icon("check")+'<div class="grow"><strong>3 application receipts</strong><small>Saved to application record</small></div><span class="status">Recorded</span></div><div class="row">'+icon("archive")+'<div class="grow"><strong>Routine updates</strong><small>Captured; demo cleanup receipt verified</small></div><span class="status">Cleaned</span></div><div class="row">'+icon("message")+'<div class="grow"><strong>Actionable replies</strong><small>Details retained for decision</small></div><span class="status blue">Available</span></div><div class="row">'+icon("warning")+'<div class="grow"><strong>Uncertain match</strong><small>Retain source until safely resolved</small></div><span class="status warn">Held</span></div></div><p class="source">Cleanup is permitted only after verified durable capture of required metadata and artifacts. Ambiguous messages, assessment links, and failures remain held. This is an illustrative policy, not active automation.</p>'+(cleanupRows.length?'<div class="divider"><h3>Requested cleanup</h3><div class="stack">'+cleanupRows.map(([id,item])=>'<div class="tile"><div class="row"><div class="grow"><strong>'+esc(item.company)+'</strong><small>'+esc(item.status==="Held"?"Source needs review":item.status==="Trash confirmed"?"Recoverable Trash receipt verified":item.status==="Cleanup failed"?"Decision kept; cleanup needs retry":item.status==="Pending sync"?"Saved locally; wait for durable server capture":"Decision durably recorded (simulated)")+'</small></div><span class="status '+(item.status==="Held"||item.status==="Cleanup failed"||item.status==="Pending sync"?"warn":"")+'">'+esc(item.status)+'</span></div>'+(item.status==="Cleanup queued"?'<div class="next-row">'+btn("Confirm Trash","trash-confirm:"+id,"smallbutton",state.sync?"":"disabled")+btn("Simulate failure","trash-fail:"+id,"smallbutton",state.sync?"":"disabled")+'</div>':item.status==="Cleanup failed"?btn("Retry cleanup","trash-retry:"+id,"smallbutton",state.sync?"":"disabled"):"")+'</div>').join("")+'</div></div>':"")+btn(state.sync?"Simulate offline":"Restore sync","sync","smallbutton")+btn(state.extended?"Standard examples":"Load offer and reschedule examples","extended","smallbutton")+btn("Advance demo 2 days","advance","smallbutton")+btn("Reset sample","reset","ghost")+'</section>'}
function render(focus=false){const old=document.querySelector("#screen");const y=old?.scrollTop||0;save();app.innerHTML=shell();const current=document.querySelector("#screen");if(!focus&&current)current.scrollTop=y;if(focus){const screen=document.querySelector("#screen");screen.scrollTop=0;screen.focus({preventScroll:true});screen.scrollIntoView({block:"nearest",behavior:"instant"})}}
function setAction(id,status,note){state.actions[id]={status,note};state.stage="";state.chosen=null}
function keepDraft(id,create=true){
 if(!id)return;
 if(!create&&!state.drafts[id])return;
 state.drafts[id]={chosen:state.chosen,draft:state.draft,stage:state.stage,slide:state.slide};
 if(create&&active(allTasks().find(x=>x.id===id))&&state.actions[id]?.status!=="Not confirmed")state.actions[id]={status:"Draft in progress",note:"Your unfinished selection or draft is kept."};
}
function restoreDraft(id){const d=state.drafts[id];state.stage=d?.stage||"";state.chosen=d?.chosen??null;state.draft=d?.draft||"";state.slide=d?.slide??0;}
function action(value){const [cmd,key]=value.split(":");const t=allTasks().find(x=>x.id===key);state.notice="";if(t&&expired(t)&&["send","later","agent","completed","link","dismiss-job","dismiss-request","resume"].includes(cmd))return;switch(cmd){
 case"dismiss-review":state.stage="dismiss-review";break;
 case"dismiss-cancel":state.stage="";break;
 case"dismiss-job":
 case"dismiss-request":{
  if(!t)return;
  const affected=cmd==="dismiss-job"?allTasks().filter(x=>x.company===t.company&&x.role===t.role&&x.applied===t.applied&&(active(x)||state.actions[x.id]?.status==="Later")&&state.actions[x.id]?.status!=="Not confirmed"):[t];
  for(const item of affected){
    setAction(item.id,"Declined","Not interested; decision recorded. No employer reply sent.");
    state.cleanup[item.id]={company:item.company,status:item.type==="match"?"Held":state.sync?"Cleanup queued":"Pending sync",source:item.sourceDate};
  }
  state.notice=t.type==="match"?"Notice dismissed. Source held for review.":!state.sync?"Decision kept locally. Cleanup waits for sync.":"Decision recorded. "+(affected.length>1?affected.length+" source messages queued for Trash.":"Source message queued for Trash.");
  state.detail=null;state.slide=0;break;
 }
 case"trash-confirm":if(state.sync&&state.cleanup[key]?.status==="Cleanup queued")state.cleanup[key].status="Trash confirmed";break;
 case"trash-fail":if(state.sync&&state.cleanup[key]?.status==="Cleanup queued")state.cleanup[key].status="Cleanup failed";break;
 case"trash-retry":if(state.sync&&state.cleanup[key]?.status==="Cleanup failed")state.cleanup[key].status="Cleanup queued";break;
 case"mode":state.mode=key;state.view="Today";state.detail=null;state.mailOpen=false;state.concern=null;state.bucket=null;state.slide=0;break;
 case"nav":state.view=key;state.detail=null;state.mailOpen=false;state.stage="";state.chosen=null;state.concern=null;state.bucket=null;state.slide=0;break;
 case"open":state.detail=key;state.mailOpen=false;restoreDraft(key);if(state.actions[key]?.status==="Later"&&!expired(t)){state.actions[key]={status:"Draft in progress",note:"Resumed from Saved for later."};}break;
 case"back":if(state.mailOpen)state.mailOpen=false;else if(state.detail)state.detail=null;else if(state.bucket)state.bucket=null;else state.concern=null;state.stage="";state.chosen=null;state.slide=0;break;
 case"later":if(state.detail===key)keepDraft(key,false);if(state.detail===key&&!state.drafts[key])state.drafts[key]={chosen:state.chosen,draft:state.draft,stage:state.stage,slide:state.slide};setAction(key,"Later",t.label);state.detail=null;break;
 case"resume":delete state.actions[key];state.detail=key;restoreDraft(key);if(state.drafts[key])state.actions[key]={status:"Draft in progress",note:"Your paused work is restored."};break;
 case"decline":if(state.stage==="decline"){setAction(key,"Declined","You chose not to pursue this step.");state.detail=null}else{state.stage="decline";render();const panel=document.querySelector(".action-footer");panel.insertAdjacentHTML("afterbegin",'<p class="warning">This records a decision only. No employer reply is sent.</p>');panel.querySelector('[data-action="decline:'+key+'"]').textContent="Confirm decline";return}break;
 case"slot":state.chosen=Number(key);state.stage="";keepDraft(state.detail);break;
 case"reviewtime":state.stage="reviewtime";keepDraft(state.detail);break;
 case"answer":state.chosen=key;state.stage="";state.draft=key==="yes"?"Thanks for following up. Two days onsite would work for me.":key==="no"?"Thanks for reaching out. I’m currently only considering remote roles.":"Thanks for following up. Could you share more about the onsite requirement and expected schedule?";keepDraft(state.detail);break;
 case"reviewreply":state.stage="reviewreply";keepDraft(state.detail);break;
 case"send":{if(!state.sync||(!t.slots&&!state.draft.trim()))return;const note=t.slots?t.slots[state.chosen]:state.draft.trim();setAction(key,"Waiting for receipt",note);break}
 case"concern":state.view="Today";state.concern=key;state.bucket=null;state.detail=null;state.slide=0;break;
 case"bucket":state.bucket=key;state.detail=null;state.slide=0;break;
 case"slide":state.slide=Math.max(0,Math.min(3,Number(key)));keepDraft(state.detail,false);break;
 case"overview":state.concern=null;state.bucket=null;state.detail=null;state.slide=0;break;
 case"receipt":{const previous=state.actions[key];setAction(key,"Confirmed",previous.note.replace(" · no receipt","")+" · simulated receipt");break}
 case"unconfirmed":{const old=state.actions[key];setAction(key,"Not confirmed",old.note+" · no receipt");break;}
 case"agent":if(!state.sync){state.stage="offline";break;}setAction(key,"Agent preparing",key==="opaque"?"Retrieve readable board message; no guess about the employer request.":key==="match"?"Clarifying which role the reply concerns.":key==="offer"?"Comparing offer terms for your review. No acceptance.":"Preparing a plan and draft. No submission yet.");break;
 case"draftready":setAction(key,"Needs you","Agent preparation ready for review.");break;
 case"brief":state.stage="brief";break;
 case"completed":setAction(key,"Completed by you","You recorded completion; no submission receipt inferred.");break;
 case"match":state.chosen=key;keepDraft(state.detail);break;
 case"link":setAction(key,"Agent preparing","Linked to "+(state.chosen==="backend"?"Backend Engineer":"Infrastructure Developer")+"; prepare response for your approval.");break;
 case"prev":state.focus--;break;
 case"next":state.focus++;break;
 case"mail":state.mailOpen=true;break;
 case"sync":state.sync=!state.sync;if(state.sync)for(const item of Object.values(state.cleanup))if(item.status==="Pending sync")item.status="Cleanup queued";break;
 case"extended":state.extended=!state.extended;state.focus=0;state.detail=null;state.mailOpen=false;break;
 case"advance":state.demoNow+=48*3600*1000;state.notice="";if(state.detail&&expired(allTasks().find(t=>t.id===state.detail))){state.detail=null;state.concern=null;state.bucket=null;state.view="Today";}break;
 case"reset":state=structuredClone(initial);break;
 case"archive":state.archive=!state.archive;break;
 case"scout":state.scout[key]="Agent review requested";break;
 case"pass":state.scout[key]="Passed";break;
 default:return;
 }render(["nav","mode","open","back","resume","mail","concern","bucket","slide","overview"].includes(cmd))}
app.addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(b&&!b.disabled)action(b.dataset.action)});
app.addEventListener("input",e=>{if(e.target.id==="reply-draft"){state.draft=e.target.value;keepDraft(state.detail);const confirm=document.querySelector('[data-action="send:question"]');if(confirm)confirm.disabled=!state.sync||!state.draft.trim();save()}if(e.target.id==="record-search"){const input=e.target;const pos=input.selectionStart;state.filter=input.value;render();const next=document.querySelector("#record-search");next.focus();next.setSelectionRange(pos,pos)}});
const concerns=[
 {key:"interview",name:"Interviews",icon:"calendar",style:"blue",desc:"Arrange or change a conversation"},
 {key:"assessment",name:"Assessments",icon:"code",style:"violet",desc:"Prepare or complete a task"},
 {key:"question",name:"Recruiter requests",icon:"message",style:"teal",desc:"Questions and follow-ups"},
 {key:"offer",name:"Offers",icon:"briefcase",style:"teal",desc:"Terms and decisions"},
 {key:"match",name:"Needs clarification",icon:"warning",style:"amber",desc:"A missing role or unreadable message"},
 {key:"draft",name:"In progress",icon:"edit",style:"blue",desc:"Your unfinished decisions"},
 {key:"later",name:"Saved for later",icon:"bookmark",style:"violet",desc:"Paused requests and their place"},
 {key:"agent",name:"With agent",icon:"spark",style:"violet",desc:"Work delegated; not finished"},
 {key:"delivery",name:"Awaiting confirmation",icon:"send",style:"amber",desc:"Sent or uncertain delivery"},
 {key:"complete",name:"Completed",icon:"check",style:"teal",desc:"Confirmed or completed by you"},
 {key:"closed",name:"Not interested",icon:"minus",style:"blue",desc:"Your recorded decisions, not rejections"},
 {key:"expired",name:"Expired",icon:"hourglass",style:"amber",desc:"Verified cutoff passed without action"}
];
function groupOf(t,parent){
 const a=state.actions[t.id];
 if(["draft","later","agent","complete","closed","expired"].includes(parent))return concerns.find(x=>x.key===t.type)?.name||t.label;
 if(parent==="delivery")return a?.status==="Not confirmed"?"Needs reconciliation":"Waiting for receipt";
 if(a?.status==="Not confirmed")return "Confirm delivery";
 if(a?.status==="Needs you")return "Review agent work";
 if(!active(t))return a?.status||"Other";
 if(t.type==="interview")return t.id==="reschedule"?"Reschedule":"Choose a time";
 if(t.type==="assessment")return "Review assignment";
 if(t.type==="question")return "Answer a question";
 if(t.type==="offer")return "Review terms";
 if(t.opaque)return "Retrieve message";
 return "Match to application";
}
const statusPivots={draft:["Draft in progress"],later:["Later"],agent:["Agent preparing"],delivery:["Waiting for receipt","Not confirmed"],complete:["Confirmed","Completed by you"],closed:["Declined"],expired:["Expired"]};
function concernRows(key){return statusPivots[key]?allTasks().filter(t=>statusPivots[key].includes(statusOf(t))):pending().filter(t=>t.type===key)}
function countButton(title,count,actionName,ic,style,desc="",urgent=false){
 const scope=actionName.startsWith("concern:")?concernRows(actionName.slice(8)):actionName.startsWith("bucket:")?concernRows(state.concern).filter(t=>groupOf(t,state.concern)===actionName.slice(7)):[];
 const timeRelevant=t=>!["Confirmed","Completed by you","Declined","Expired"].includes(statusOf(t));
 const near=scope.filter(t=>deadlineOf(t)?.near&&timeRelevant(t)).length;
 const dated=scope.filter(t=>deadlineOf(t)&&timeRelevant(t)).length;
 const mark=near?'<span class="time-mark urgent-time" title="'+near+' due within 48 hours">'+icon("clock")+near+'</span>':dated?'<span class="time-mark" title="'+dated+' with a verified deadline">'+icon("clock")+'</span>':"";
 return btn('<span class="concern-icon '+style+'">'+icon(ic)+'</span><span class="concern-name"><strong>'+esc(title)+'</strong>'+(desc?'<small>'+esc(desc)+'</small>':"")+'</span>'+mark+'<span class="bucket-count">'+count+'</span><span class="chev" aria-hidden="true">›</span>',actionName,"concern-card "+(urgent?"highlight":""),'aria-label="'+esc(title)+', '+count+' '+(count===1?'item':'items')+'"');
}
function explorer(){
 const feedback=state.notice?'<p class="success" role="status">'+esc(state.notice)+'</p>':"";
 const c=concerns.find(x=>x.key===state.concern);
 if(!c){
   const total=pending().length;
   const newGroups=concerns.filter(x=>!statusPivots[x.key]&&concernRows(x.key).length>0);
   const workGroups=concerns.filter(x=>["draft","later","agent","delivery"].includes(x.key)&&concernRows(x.key).length>0);
   const groups=(items,cls)=>'<div class="concern-stack '+cls+'">'+items.map(x=>countButton(x.name,concernRows(x.key).length,"concern:"+x.key,x.icon,x.style,"")).join("")+'</div>';
   return feedback+'<section class="overview-head"><div class="eyebrow">Today · attention</div><div class="overview-title"><h1>New requests</h1><strong aria-label="'+total+' new decisions">'+total+'</strong></div><p class="sub">'+(state.sync?"Only open decisions and work you can return to.":"Last verified snapshot · new mail may be waiting.")+'</p><p class="demo-time">'+icon("clock")+esc(nowLabel())+'</p></section>'+
   (newGroups.length?groups(newGroups,"overview-concerns"):'<div class="panel empty">'+icon(state.sync?"check":"warning")+'<h2>'+(state.sync?"No new requests":"No new requests in last snapshot")+'</h2></div>')+
   (workGroups.length?'<div class="section-title">YOUR WORK</div>'+groups(workGroups,"pivot-grid"):"")+
   (newGroups.some(x=>concernRows(x.key).some(t=>deadlineOf(t)))?'<p class="bottom-note">Clock = verified deadline. Amber = due within 48 hours.</p>':"");

 }
 const rows=concernRows(c.key);
 const grouped=new Map();for(const t of rows){const g=groupOf(t,c.key);grouped.set(g,[...(grouped.get(g)||[]),t])}
 const crumb='<div class="crumb"><button type="button" data-action="overview">Today</button><span aria-hidden="true">›</span>'+(state.bucket?'<button type="button" data-action="back">'+esc(c.name)+'</button><span aria-hidden="true">›</span><span>'+esc(state.bucket)+'</span>':'<span>'+esc(c.name)+'</span>')+'</div>';
 if(!state.bucket){
   return feedback+crumb+'<div class="level-head"><span class="concern-icon '+c.style+'">'+icon(c.icon)+'</span><div><h1>'+esc(c.name)+'</h1><p class="sub">'+rows.length+' '+(statusPivots[c.key]?'saved ':'open ')+(rows.length===1?"action":"actions")+'</p></div></div><div class="section-title">GROUPED BY NEXT STEP</div><div class="concern-stack">'+[...grouped.entries()].map(([g,items])=>countButton(g,items.length,"bucket:"+g,c.icon,c.style,"")).join("")+'</div>'+(rows.length?"":'<div class="panel empty">'+icon("check")+'<h2>No open actions</h2><p>'+ (state.sync?"Nothing currently needs a decision in this area.":"No items in the last checked snapshot.")+'</p></div>')+btn("Back to overview","overview","full zoom-back");
 }
 const list=grouped.get(state.bucket)||[];
 return feedback+crumb+'<div class="level-head"><span class="concern-icon '+c.style+'">'+icon(c.icon)+'</span><div><h1>'+esc(state.bucket)+'</h1><p class="sub">'+list.length+' '+(list.length===1?"action":"actions")+'</p></div></div><div class="section-title">CHOOSE AN APPLICATION</div><div class="concern-stack">'+list.map(t=>btn('<span class="company-mark '+t.color+'">'+t.mark+'</span><span class="concern-name"><strong>'+esc(t.company)+'</strong><small>'+esc(t.role)+'</small><small class="'+(expired(t)?"deadline-expired":deadlineOf(t)?.near?"deadline-soon":"")+'">'+(deadlineOf(t)?icon(expired(t)?"hourglass":"clock"):"")+esc(t.deadline)+' · '+esc(dueLabel(t))+'</small></span><span class="chev" aria-hidden="true">›</span>',"open:"+t.id,"concern-card job-select")).join("")+'</div>'+(list.length?"":'<div class="panel empty">'+icon("check")+'<h2>Nothing left in this group</h2><p>Return to see the updated counts.</p></div>')+btn("Back to "+c.name,"back","full zoom-back");
}
const slides=["Employer ask","At application","Company & fit","Your action"];
function slideDetail(){
 const t=allTasks().find(x=>x.id===state.detail);if(!t)return explorer();
 const n=state.slide;
 const c=concerns.find(x=>x.key===state.concern);
 const tick='<div class="slide-tabs" aria-label="Job detail slides">'+slides.map((label,i)=>btn('<span class="step-dot '+(n===i?"on":"")+'"></span><small>'+esc(label)+'</small>',"slide:"+i,"slide-tab",'aria-pressed="'+(n===i)+'" aria-label="Slide '+(i+1)+': '+esc(label)+'"')).join("")+'</div>';
 let content="";
 if(n===0){
   content='<div class="slide-card"><div class="slide-kicker">'+icon(t.glyph,"bigicon")+'<span>EMPLOYER ASK</span></div><h2>'+esc(t.label)+'</h2><p class="slide-lead">'+esc(t.ask)+'</p><div class="snapshot"><div class="tile">'+icon("clock")+'<small>Reply deadline</small><strong>'+esc(t.deadline)+'</strong></div><div class="tile">'+icon("calendar")+'<small>Appointment</small><strong>'+esc(state.actions[t.id]?.status==="Confirmed"&&t.slots?state.actions[t.id].note:"Not confirmed")+'</strong></div></div><div class="evidence-box"><h3>'+ (t.opaque?"Board notice · employer text unavailable":"Message excerpt")+'</h3><p>'+esc(t.source)+'</p><small>'+esc(t.sourceDate)+' · '+esc(t.board)+'</small></div><p class="source">'+esc(t.requires)+'</p></div>';
 } else if(n===1){
   content='<div class="slide-card"><div class="slide-kicker">'+icon("briefcase","bigicon")+'<span>ORIGINAL APPLICATION</span></div><h2>'+esc(t.role)+'</h2><p class="sub">'+esc(t.company)+'</p><div class="snapshot"><div class="tile">'+icon("map")+'<small>Work setup</small><strong>'+esc(t.place)+'</strong></div><div class="tile">'+icon("dollar")+'<small>Pay at application</small><strong>'+esc(t.pay)+'</strong></div><div class="tile">'+icon("calendar")+'<small>Applied</small><strong>'+esc(t.applied)+'</strong></div><div class="tile">'+icon("brief")+'<small>Origin</small><strong>'+esc(t.board)+'</strong></div></div><div class="cliff">'+t.roleFacts.map(f=>'<div>'+icon(t.opaque?"info":"check")+'<span>'+esc(f)+'</span></div>').join("")+'</div><div class="evidence-box"><small>At-application snapshot · fictional example. Missing fields remain missing.</small></div></div>';
 } else if(n===2){
   content='<div class="slide-card"><div class="slide-kicker">'+icon("book","bigicon")+'<span>COMPANY & FIT</span></div><h2>'+esc(t.company)+'</h2><p class="slide-lead">'+esc(t.companyAbout)+'</p><div class="fit-block"><h3>'+icon("bolt")+'Why you applied</h3><p>'+esc(t.why)+'</p><small>From the fictional application snapshot; not a new inference.</small></div><div class="evidence-box"><h3>Current research</h3>'+(t.id==="interview"?'<p>Original posting unavailable. A current role at the same company lists $110–140k; it is not established to be the same job.</p><small>Dated Dec 29 · example research. Original salary remains $125–155k.</small>':'<p>No current research captured in this sample.</p><small>Do not silently overwrite the original facts.</small>')+'</div></div>';
 } else {
   if(expired(t)){
     content='<div class="slide-card"><div class="slide-kicker">'+icon("hourglass","bigicon")+'<span>EXPIRED</span></div><h2>Reply window closed</h2><p class="slide-lead">The verified deadline passed without a completed action.</p><div class="tile"><small>Deadline</small><strong>'+esc(t.deadline)+'</strong></div><p class="source">The application and any unfinished draft are retained. This is not an employer rejection; no reply or new booking has been inferred.</p>'+(state.drafts[t.id]?'<div class="evidence-box"><h3>Prior work kept</h3><p>'+esc(state.drafts[t.id].draft||"A prior selection or slide position is preserved.")+'</p></div>':"")+'</div>';
   }else{
   const legacy=document.createElement("template");legacy.innerHTML=detail();
   const panels=[...legacy.content.querySelectorAll("section.panel")].filter(p=>p.querySelector("h3")?.textContent!=="Job debrief");
   for(const panel of panels)panel.querySelector('[data-action^="decline:"]')?.remove();
   const related=allTasks().filter(x=>x.company===t.company&&x.role===t.role&&x.applied===t.applied&&(active(x)||state.actions[x.id]?.status==="Later"));
   const uncertain=t.type==="match";
   let dismiss="";
   if(active(t)&&state.actions[t.id]?.status!=="Not confirmed"){
      dismiss=btn(icon("archive")+(uncertain?"Dismiss this notice":"Not interested"),"dismiss-review:"+t.id,"dismiss-action");
      if(state.stage==="dismiss-review"){
        dismiss='<div class="dismiss-sheet"><h3>Record your decision</h3><p>'+ (uncertain?"This notice does not identify a verified application. Close the notice, but hold the source until it is safely resolved.":"Close the request without sending a reply. Capture required evidence first, then queue the associated source email for recoverable Trash.")+'</p>'+
        (related.length>1&&!uncertain?btn("Not interested in this job · "+related.length+" open requests","dismiss-job:"+t.id,"primary"):"")+
        btn(uncertain?"Dismiss notice · keep source":"Record & queue Trash for this request","dismiss-request:"+t.id,"primary")+btn("Keep request","dismiss-cancel","smallbutton")+'</div>';
      }
   }
   content='<div class="slide-card action-slide"><div class="slide-kicker">'+icon("bolt","bigicon")+'<span>YOUR ACTION</span></div><h2>'+esc(t.label)+'</h2><p class="sub">'+esc(t.requires)+'</p>'+panels.map(p=>p.outerHTML).join("")+dismiss+'<p class="source">Prototype only. Any action is simulated; external portal access may still be required.</p></div>';
   }
 }
 return '<div class="crumb">'+btn("‹ "+(c?esc(state.bucket||c.name):"Back"),"back","zoom-back-small")+'<span class="muted mini">Job detail</span>'+(active(t)&&state.actions[t.id]?.status!=="Not confirmed"?btn("Later","later:"+t.id,"slide-pause"):"")+'</div><div class="slide-role">'+roleCard(t)+'</div>'+tick+'<div class="slide-stage" data-slide="'+n+'">'+content+'</div><div class="slide-controls">'+btn("Previous","slide:"+(n-1),"",n===0?"disabled":"")+'<span class="slide-position">'+(n+1)+' / 4</span>'+btn(n===3?"Back to group":"Next",n===3?"back":"slide:"+(n+1),n===3?"":"primary")+'</div>';
}
let touchStart=null;
app.addEventListener("touchstart",e=>{if(state.mode==="explore"&&state.detail&&e.target.closest(".slide-stage")&&!e.target.closest("button,input,textarea,summary,details"))touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY}},{passive:true});
app.addEventListener("touchend",e=>{if(!touchStart)return;const x=e.changedTouches[0].clientX-touchStart.x;const y=e.changedTouches[0].clientY-touchStart.y;touchStart=null;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.25)action("slide:"+(state.slide+(x<0?1:-1)))},{passive:true});

render();
