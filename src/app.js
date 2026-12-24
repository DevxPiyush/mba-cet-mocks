(async () => {
  const app = document.querySelector("#app"),
    modal = document.querySelector("#modal"),
    toastEl = document.querySelector("#toast");
  const names = {
      LR: "Logical Reasoning",
      AR: "Abstract Reasoning",
      QA: "Quantitative Aptitude",
      VA: "Verbal Ability & RC",
    },
    short = { LR: "Logical", AR: "Abstract", QA: "Quant", VA: "Verbal" },
    quotas = { LR: 60, AR: 10, QA: 40, VA: 40 },
    sections = Object.keys(names);
  const {profile:student,key} = window.cet;
  let store = {
    attempts: {},
    customKeys: {},
    practiceAnswers: {},
    minutes: 120,
    mode: "modern",
  };
  Object.assign(store,cet.state);
  const unlocked=id=>student.premium || String(id)==='1' || /^(lr|qa|va|ar)-01$/.test(id);
  // Revision 3 reuses test IDs with different questions. Archive and reset
  // only sectional progress in the same atomic save as the revision marker.
  if (store.sectionalRevision !== 3) {
    const archive = {attempts: {}, retries: {}};
    for (const field of ["attempts", "retries"]) {
      for (const [name, value] of Object.entries(store[field] || {})) {
        if (!sectionalTests[name.split("/")[0]]) continue;
        archive[field][name] = value;
        delete store[field][name];
      }
    }
    if (Object.keys(archive.attempts).length || Object.keys(archive.retries).length)
      store.beforeSectionalRevision3 = archive;
    store.sectionalRevision = 3;
  }
  let meta,
    view = "study",
    filter = "all",
    current = null,
    questions = [],
    idx = 0,
    review = false,
    loadToken = 0,
    timer = null,
    reviewScope = "all",
    questionOpenAt = null;
  const cache = new Map();
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (m) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[m],
    );
  const fmt = (n) => Number(n).toLocaleString("en-IN");
  const pad = (n) => String(n).padStart(2, "0");
  const answer = (q) => q.answer || store.customKeys[q.id] || null;
  function save() { cet.save(store); }
  function notify(s) {
    toastEl.textContent = s;
    toastEl.style.display = "block";
    clearTimeout(notify.t);
    notify.t = setTimeout(() => (toastEl.style.display = "none"), 3800);
  }
  function openDialog(html, wide = false) {
    if (modal.open) modal.close();
    modal.className = wide ? "zoom" : "";
    modal.innerHTML = html;
    modal.showModal();
  }
  function closeDialog() {
    modal.removeAttribute("aria-labelledby");
    if (modal.open) modal.close();
  }
  async function enterFs() {
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      if (document.fullscreenElement) return true;
    } catch {}
    notify("Fullscreen is required. Allow fullscreen and try again.");
    return false;
  }
  function pauseMock(warn = false) {
    const a = attempt(current);
    if (view !== "exam" || review || !a || a.finished || a.pausedAt) return;
    if (Date.now() >= a.deadline) return finish(true);
    recordTime();
    questionOpenAt = null;
    a.pausedAt = Date.now();
    save();
    clearInterval(timer);
    closeDialog();
    if (warn) {
      openDialog(
        '<div class="eyebrow">⚠ Fullscreen exited</div><h2 id="pause-title">Test paused</h2><p>Your answers are saved and the timer has stopped. Return to fullscreen to continue this question.</p><p role="alert"></p><div class="btnrow"><button class="primary" data-action="return-fullscreen">Resume in fullscreen</button><button class="secondary" data-action="home">Back to mocks</button></div>',
      );
      modal.className = "pause-warning";
      modal.setAttribute("aria-labelledby", "pause-title");
      return;
    }
    setView(sectionalTests[current] ? "sectionals" : "dashboard");
    exitFs();
    notify("Test paused. Resume in fullscreen to continue.");
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) pauseMock(true);
  });
  window.addEventListener("pagehide", () => pauseMock());
  modal.addEventListener("cancel", (e) => {
    if (modal.classList.contains("pause-warning")) e.preventDefault();
  });
  function exitFs() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
  function modeNow() {
    return attempt(current)?.mode || store.mode || "modern";
  }
  function applyMode() {
    document.body.classList.toggle(
      "classic-exam",
      view === "exam" && !review && modeNow() === "classic",
    );
  }
  modal.addEventListener("change", (e) => {
    if (e.target.id === "agree") {
      const b = modal.querySelector("[data-action=confirm-start]");
      if (b) b.disabled = !e.target.checked;
    }
  });
  modal.addEventListener("cancel", () => {
    if (modal.classList.contains("instructions")) exitFs();
  });
  const attempt = (id) => store.attempts[id];
  function counts(a) {
    return {
      answered: Object.keys(a.answers || {}).length,
      flagged: Object.values(a.flags || {}).filter(Boolean).length,
    };
  }
  function header(active) {
    return (
      '<header><div class="head"><button class="brand" data-action="nav" data-view="study"><span class="brandmark">C</span><span class="brandtext">CET 150<small>Mock Lab</small></span></button><nav>' +
      [
        ["dashboard", "Mock tests"],
        ["sectionals", "Sectionals"],
        ["revision", "Revision"],
        ["history", "Performance"],
        ["practice", "Extra practice"],
        ...(student.premium ? [["leaderboard", "Leaderboard"]] : []),
      ]
        .map(
          ([v, l]) =>
            '<button data-action="nav" data-view="' +
            v +
            '" class="' +
            (active === v ? "active" : "") +
            '">' +
            l +
            "</button>",
        )
        .join("") +
      '</nav><div class="headright"><span class="pill">MBA CET 2027 pattern</span></div></div></header>'
    );
  }
  const blockStat = (s, n, small = "") =>
    '<div class="stat"><span>' +
    esc(s) +
    "</span><strong>" +
    esc(n) +
    "</strong><small>" +
    esc(small) +
    "</small></div>";
  const testName = id => sectionalTests[id] ? id.toUpperCase() : "Mock " + pad(id);
  const testSections = id => sectionalTests[id] ? [sectionalTests[id].subject] : sections;
  const svg = f => /^figures\/[a-f0-9]+\.svg$/.test(f) ? "add_on/sectional-data/"+f : "";
  function choice(q,c) {
    const src = svg(q.choiceFigures?.[c]);
    return src ? `<img class="option-image" alt="Figure ${c}" src="${src}">` : examText.html(q.choiceTexts?.[c] || c);
  }

  let subject = "LR";
  function askName() {
    app.innerHTML = `<main class="study">
      <form class="name-card">
        <strong>✎ CET 150</strong>
        <h1><label for="display-name">What’s your name?</label></h1>
        <input id="display-name" type="text" autocomplete="off" maxlength="18" required placeholder="Your name" aria-describedby="name-note">
        <small id="name-note">Saved on this device. You can change it anytime.</small>
        <button class="primary" type="submit" disabled>Enter study desk →</button>
      </form>
    </main>`;
    const form = app.querySelector(".name-card");
    const input = form.querySelector("input");
    input.addEventListener("input", () => {
      form.querySelector("button").disabled = !input.value.trim();
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      store.displayName = name;
      save();
      setView("study");
    });
    input.focus({preventScroll:true});
  }

  const learner = () => esc(store.displayName || student.email.split('@')[0]);
  const profile = () => `<button class="learner" data-action="account" title="Account and payments"><i>${esc(Array.from(store.displayName)[0])}</i>${learner()} <span>⌄</span></button>`;
  const drawings = [
    // Stopwatch
    '<g transform="rotate(-12 50 50)"><path d="M45 26V13h10v13M68 30l9-10 7 7-10 10"/><rect x="37" y="6" width="26" height="11" rx="4" fill="#ffcb56"/><circle cx="50" cy="56" r="36"/><circle cx="50" cy="56" r="28" fill="#ffe1d9"/><path d="M50 34v5m22 17h-5M28 56h5m17 22v-5M50 56l13-12"/><circle cx="50" cy="56" r="4" fill="#ff624f"/></g>',
    // Four sections
    '<g transform="rotate(9 50 50)"><rect x="10" y="13" width="34" height="34" rx="10"/><circle cx="70" cy="30" r="17" fill="#ff856e"/><path d="M23 58q4-7 9 0l13 23q3 6-4 6H14q-7 0-4-6Z" fill="#8bd5b3"/><rect x="54" y="54" width="33" height="33" rx="10"/><path d="M27 23v14m-7-7h14m29 40 5 5 10-11"/></g>',
    // Bullseye
    '<circle cx="45" cy="55" r="39"/><circle cx="45" cy="55" r="29" fill="#ff816d"/><circle cx="45" cy="55" r="18"/><circle cx="45" cy="55" r="7" fill="#ff816d"/><path d="M45 55 82 18"/><path fill="#ffdb6c" d="m69 31 1-13L84 5v11h11L82 30Z"/>',
    // Spark of insight
    '<g transform="rotate(12 50 50)"><path fill="#ffde6f" d="M30 54a28 28 0 1 1 40 0l-8 14H38Z"/><path d="M39 68h22v13l-6 7H45l-6-7Zm1 8h20M46 68l-6-28 10 9 10-9-6 28M6 36h7m74 0h7M13 9l7 8m60 0 7-8M11 64l8-6m62 0 8 6"/><path stroke="white" stroke-width="6" d="M32 32q2-8 10-11"/></g>'
  ];
  function study() {
    const done = list => list.filter(t=>attempt(t.id)?.finished).length;
    const tiles = [
      ["dashboard","Mocks",done(meta.mocks)+" / "+meta.mocks.length+" completed","#ff806c"],
      ["sectionals","Sectionals",done(Object.values(sectionalTests))+" / "+Object.keys(sectionalTests).length+" completed","#ffcf69"],
      ["practice","Practice",student.premium?Object.keys(store.practiceAnswers).length+" / "+papers.practice.questions.length+" tried":"Premium · ₹100","#83c9a5"],
      ["revision","Revision",mistakes().filter(r=>!r.done).length+" to revisit","#b8a4ed"]
    ];
    return `<main class="study">
      <div class="deskbar"><strong><i>✎</i> CET 150</strong>${profile()}</div>
      <div class="greeting"><h1>Welcome back, <em>${learner()}!</em></h1>
      <p>What would you like to study today?</p></div>
      <div class="study-tiles">${tiles.map(([v,label,stat,color],i)=>`
        <button data-action="nav" data-view="${v}" style="--tile:${color}">
          <svg viewBox="0 0 100 100" aria-hidden="true">${drawings[i]}</svg><b>${label}</b>
          <small>${stat}</small>
        </button>`).join("")}</div>
      <button class="journal" data-action="nav" data-view="history"><svg viewBox="0 0 28 24" aria-hidden="true"><path d="M3 2v19h23M8 16v-5m7 5V6m7 10V2"/></svg> My performance <span>→</span></button>
      ${student.premium?'<button class="journal leaderboard-link" data-action="nav" data-view="leaderboard">Premium leaderboard <span>→</span></button>':''}
    </main>`;
  }

  const backToDesk = '<button class="backdesk" data-action="nav" data-view="study" aria-label="Back to study desk">←</button>';
  let checkoutScript, pendingPayment, checkoutBusy = false, verifiedPayment;
  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    if (!checkoutScript) checkoutScript = new Promise((resolve,reject)=>{
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        checkoutScript = null;
        reject(Error("Checkout could not load. Check your connection."));
      };
      document.head.append(script);
    });
    return checkoutScript;
  }

  async function paymentPost(route,body) {
    const response = await cet.authorized("/api/"+route,{
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body), signal:AbortSignal.timeout(30000)
    });
    const result = await response.json().catch(()=>null);
    if (!response.ok || !result) throw Error(result?.error || "Use the Node server or deployed site for checkout.");
    return result;
  }

  function checkoutLabel() {
    return verifiedPayment ? "Payment verified" : checkoutBusy ? "Please wait…" :
      pendingPayment ? "Check payment" : "Pay ₹100";
  }

  function checkoutStatus(message,busy=false) {
    checkoutBusy = busy;
    const button = document.querySelector('[data-action="checkout"]');
    if (!button) return;
    button.textContent = checkoutLabel();
    button.disabled = busy || !!verifiedPayment;
    document.querySelector("#payment-status").textContent = message;
  }

  async function confirmPayment() {
    checkoutStatus("Verifying payment…",true);
    try {
      const result = await paymentPost("verify-payment",pendingPayment);
      if (!result.success || result.payment_id !== pendingPayment.razorpay_payment_id)
        throw Error("Payment could not be verified.");
      verifiedPayment = result.payment_id;
      pendingPayment = null;
      checkoutStatus("₹100 payment verified · "+verifiedPayment);
      if(await cet.flush())location.reload();
    } catch (error) {
      checkoutStatus(error.message+" Check payment again before retrying checkout. Reference "+pendingPayment.razorpay_payment_id);
    }
  }

  async function checkout() {
    if (checkoutBusy || verifiedPayment || student.premium || student.blocked) return;
    if (pendingPayment) return confirmPayment();
    checkoutStatus("Preparing checkout…",true);
    try {
      const order = await paymentPost("create-order",{amount:10000,currency:"INR"});
      await loadCheckout();
      let failed = false;
      const popup = new window.Razorpay({
        key:order.key_id, order_id:order.order_id, amount:order.amount, currency:order.currency,
        name:"CET 150",description:"Mock Lab · One-time payment",theme:{color:"#cb282e"},
        retry:{enabled:false},
        modal:{ondismiss:()=>{
          if (!pendingPayment && !verifiedPayment && !failed) checkoutStatus("Payment cancelled.");
        }},
        handler:({razorpay_payment_id,razorpay_order_id,razorpay_signature})=>{
          if (razorpay_order_id !== order.order_id) return checkoutStatus("Order mismatch. Contact support before paying again.");
          pendingPayment = {razorpay_payment_id,razorpay_order_id,razorpay_signature};
          confirmPayment();
        }
      });
      popup.on("payment.failed",response=>{
        failed = true;
        checkoutStatus(response.error?.description || "Payment failed. Please try again.");
      });
      popup.open();
    } catch (error) {
      checkoutStatus(error.message);
    }
  }

  function paymentRow(){
    const label=student.test?"Test mode · No real charges":"One-time payment";
    return `<div class="payment-row">
      ${student.premium?'<strong>✓ Premium active</strong>':student.blocked?'<strong>Access paused. Contact support.</strong>':
        `<button class="primary" data-action="checkout" ${checkoutBusy||verifiedPayment?'disabled':''}>${checkoutLabel()}</button>`}
      <span id="payment-status" role="status">${label}</span>
      <button class="secondary" data-action="account">Account & payments</button>
    </div>`;
  }

  function renderAccount(){
    app.innerHTML=`<main class="library">
      <div class="deskbar">${backToDesk}<h1>My account</h1><button class="secondary" data-action="logout">Sign out</button></div>
      <section class="libpanel"><h2>${learner()}</h2><p>${esc(student.email)}</p>
      <button class="secondary" data-action="rename">Edit name</button>
      <button class="secondary" data-action="refresh-account">Refresh access</button></section>
      <section class="libpanel"><h2>CET 150 Premium</h2>
      <p>₹100 once for all 21 mocks, 80 sectionals, extra practice and AI coaching. Free access includes Mock 01 and the first test in each subject.</p>
      ${paymentRow()}</section>
      <section class="libpanel"><h2>Payment history</h2>
      ${student.history.map(o=>`<p>${esc(new Date(o.created_at).toLocaleDateString())} · ₹${o.amount/100} · ${esc(o.status==='created'?'Not confirmed':o.status)} · ${esc(o.payment_id||o.order_id)}</p>`).join("")||'<p>No orders yet.</p>'}</section>
      ${student.admin?'<section class="libpanel" id="students">Loading students…</section>':''}
    </main>`;
    if(student.admin)loadAdmin();
  }

  async function loadAdmin(update={}){
    const panel=document.querySelector('#students');
    try{
      const {students,sales}=await cet.account('admin',update);
      panel.innerHTML=`<h2>Admin · ${student.test?'Test mode':'Live'}</h2>
        <p>${students.length} students · ${new Set(sales.map(s=>s.uid)).size} paying · ₹${fmt(sales.reduce((n,s)=>n+s.amount,0)/100)} gross</p>
        ${students.map(s=>`<div class="student-row"><span>${esc(s.email)} · ${s.premium?'Premium':'Free'}
        ${sales.filter(p=>p.uid===s.id).map(p=>`<small> · ₹${p.amount/100} · ${esc(p.payment_id)}</small>`).join("")}</span>
        ${s.id===student.id?'Admin':`<button class="secondary" data-action="access" data-user="${esc(s.id)}" data-enable="${!s.premium}">${s.premium?'Revoke':'Grant'} premium</button>`}</div>`).join("")}`;
    }catch(error){panel.textContent=error.message;}
  }

  function library(full) {
    const groups = [null,...sections].map(s=>s ? Object.values(sectionalTests).filter(t=>t.subject===s) : meta.mocks);
    const currentGroup = full ? 0 : sections.indexOf(subject)+1;
    const tests = groups[currentGroup];
    const visible = tests.filter(t=>{
      const a=attempt(t.id);
      return filter==="all" || (filter==="new"&&!a) || (filter==="active"&&a&&!a.finished) || (filter==="done"&&a?.finished);
    });
    return `<main class="library">
      <div class="deskbar">${backToDesk}<h1>${full?"Mocks":"Sectionals"}</h1>${profile()}</div>
      <section class="libpanel libintro"><i>✎</i><div><h2>MAH MBA CET 2027</h2>Review your answers and track progress after each test.</div>
      <div class="modes">${["modern","classic"].map(m=>`<button data-action="prefer" data-mode="${m}" aria-pressed="${store.mode===m}">${m==="modern"?"Modern":"Classic"}</button>`).join("")}</div></section>
      ${paymentRow()}
      <section class="libpanel"><div class="librow"><div class="libtabs">${groups.map((list,i)=>{
        const s=sections[i-1];
        return `<button ${i?`data-action="subject" data-section="${s}"${i===1?' data-view="sectionals"':''}`:'data-action="nav" data-view="dashboard"'} aria-pressed="${i===currentGroup}"><strong>${list.filter(t=>attempt(t.id)?.finished).length}</strong> / ${list.length}<br>${i?short[s]:"Full length"}</button>`;
      }).join("")}</div>
      <div class="chips">${["All","New","In progress","Completed"].map((l,i)=>{
        const k=["all","new","active","done"][i];
        return `<button data-action="filter" data-filter="${k}" class="${filter===k?'active':''}">${l}</button>`;
      }).join("")}</div></div>
      <div class="mockgrid">${visible.map(t=>{
        const a=attempt(t.id), total=full?150:t.questionCount;
        return `<article class="mockcard"><div class="mocktop"><b>${full?"Full length "+pad(t.id):testName(t.id)}</b><small>${a?.finished?"✓ Completed":a?"In progress":full?(t.keyed===150?"Scored":"Partial key"):esc(t.level)}</small></div>
        <dl>${[["Time",full?"2 hours":t.minutes+" min"],["Questions",total],...(full?sections.map(s=>[short[s],quotas[s]]):[["Section",short[subject]]])].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        ${a?`<small>${counts(a).answered}/${total} answered · ${counts(a).flagged} marked</small>`:""}
        ${!unlocked(t.id)?'<button class="secondary full" data-action="account">Premium · Unlock</button>':`<button class="full ${a?.finished?'secondary':'primary'}" data-id="${t.id}" data-action="${a?.finished?'result':a?'resume':'start'}">${a?.finished?'View results':a?'Resume':'▶ Start'}</button>`}</article>`;
      }).join("")||'<div class="empty">No tests in this category.</div>'}</div></section></main>`;
  }
  function areaStats(a,qs) {
    const groups = new Map();
    for(const q of qs) {
      const pick = a.answers[q.id];
      if(!pick || !answer(q)) continue;
      const name = q.topic || names[q.s];
      if(!groups.has(name)) groups.set(name,{name,correct:0,total:0});
      const row = groups.get(name);
      row.total++;
      if(pick===answer(q)) row.correct++;
    }
    return [...groups.values()].sort((a,b)=>a.correct/a.total-b.correct/b.total);
  }
  function areas(a,qs) {
    const buckets = [[],[],[]];
    for(const {name,correct,total} of areaStats(a,qs)) {
      const pct = 100*correct/total;
      buckets[pct<60?0:pct<85?1:2].push(`<p><b>${esc(name)}</b><br>${correct}/${total} correct · ${+pct.toFixed(1)}%${total<5?' · Limited sample':''}</p>`);
    }
    return `<section class="panel replay"><h2>Your areas by accuracy</h2>
      <p>Only graded responses count. Treat fewer than five answers as an early signal.</p>
      <div class="area-grid">${["Weak · below 60%","Strong · 60% to under 85%","Best · 85% and up"].map((title,i)=>
        `<article><h3>${title}</h3>${buckets[i].join("") || "No areas in this range"}</article>`).join("")}</div>
      <button class="primary" data-action="nav" data-view="revision">Revise mistakes →</button></section>`;
  }

  store.retries ||= {};
  let activeItem, feedback, revisionSection = "all";
  function mistakes() {
    const items = [];
    function collect(id,qs,answers) {
      qs.forEach((q,i)=>{
        const pick=answers[q.id];
        if(!pick || !answer(q) || pick===answer(q)) return;
        const key=id+"/"+q.id;
        items.push({key,q,pick,label:(id==="practice"?"Extra practice":testName(id))+" · Q"+(i+1),...store.retries[key]});
      });
    }
    for(const [id,a] of Object.entries(store.attempts)) {
      if(a.finished && unlocked(id)) collect(id,data(id),a.answers);
    }
    collect("practice",papers.practice.questions,store.practiceAnswers);
    return items;
  }
  function renderRevision() {
    const all=mistakes();
    const items=all.filter(item=>revisionSection==="all" || item.q.s===revisionSection);
    const queue=items.filter(item=>!item.done).sort((a,b)=>(a.last||0)-(b.last||0));
    if(!feedback) activeItem=queue[0];
    let body = '<p>No mistakes to revise here yet.</p>';
    if(activeItem) {
      const {q,label,pick}=activeItem;
      const correct=answer(q);
      body=`<div class="eyebrow">${label} · ${esc(q.topic || names[q.s])}</div>
        ${renderQuestionBody(q)}<div class="choices">${q.options.split("").map(c=>
          `<button data-action="retry" data-option="${c}" ${feedback?'disabled':''} class="${!feedback?'':correct===c?'good':feedback===c?'bad':''}">
          <span class="choice-label">${c}</span><span class="choice-value">${choice(q,c)}</span></button>`).join("")}</div>
        ${feedback?`<h3>${feedback===correct?'Correct · moved to mastered':'Try again later · kept in revision'}</h3>
        <p>Original answer ${pick} · Retry ${feedback} · Correct answer ${correct}</p>
        <p>${feedback===correct ? "Explain why the original choice was wrong before moving on." : esc({
          AR:"Compare the figures one change at a time. Check rotation, position, shading and count against every step.",
          LR:"Write out each condition, then test the two choices against them. Find the first condition your original choice fails.",
          VA:"Read both choices in context. Identify the exact phrase or grammar rule that supports the key.",
          QA:"Rebuild the equation from the given values. Check units and substitute the keyed answer into the original conditions."
        }[q.s])}</p>
        ${solution(q)}<button class="primary" data-action="next-retry">${queue.length?'Next question':'Finish revision'}</button>`:''}`;
    } else if(items.length) {
      body='<h2>All caught up</h2><button class="secondary" data-action="repeat">Practise these again</button>';
    }
    app.innerHTML=header("revision")+`<main class="page"><div class="deskbar">${backToDesk}<h1>Revision</h1></div>
      <p>Retry mistakes from completed tests and extra practice. A correct retry moves the question to mastered. Your scores stay unchanged.</p>
      <div class="chips">${["all",...sections].map(s=>`<button data-action="revision-section" data-section="${s}" class="${s===revisionSection?'active':''}">${short[s]||'All'} · ${all.filter(x=>!x.done && (s==="all"||x.q.s===s)).length}</button>`).join("")}</div>
      <div class="sectionhead"><h2>${queue.length} remaining</h2><b>${items.length-queue.length} mastered</b></div>
      <section class="panel revision">${body}</section></main>`;
  }

  for (const test of [...Object.values(papers), ...Object.values(sectionalTests)]) {
    test.questions?.forEach(examText.prepare);
  }

  function data(id) { return (sectionalTests[id] || papers["mock-" + pad(id)]).questions; }
  async function statsFor(id) {
    let a = attempt(id),
      qs = await data(id),
      res = {
        keyed: 0,
        correct: 0,
        wrong: 0,
        skip: 0,
        pending: 0,
        attempted: 0,
        total: qs.length,
        sections: {},
      };
    for (let s of sections)
      res.sections[s] = {
        keyed: 0,
        correct: 0,
        wrong: 0,
        skip: 0,
        pending: 0,
        attempted: 0,
        total: qs.filter(q=>q.s===s).length,
      };
    for (let q of qs) {
      let sc = res.sections[q.s],
        k = answer(q),
        v = a.answers[q.id];
      if (v) {
        sc.attempted++;
        res.attempted++;
      }
      if (!k) {
        sc.pending++;
        res.pending++;
        continue;
      }
      sc.keyed++;
      res.keyed++;
      let name = !v ? "skip" : v === k ? "correct" : "wrong";
      sc[name]++;
      res[name]++;
    }
    return res;
  }
  let topicMap;
  async function getTopicMap() {
    if (topicMap) return topicMap;
    try { topicMap = await fetch('topic-map.json').then(r => r.ok ? r.json() : { rules: {} }); }
    catch { topicMap = { rules: {} }; }
    return topicMap;
  }
  function inferredTopic(q, rules) {
    if (q.s === 'AR') return names.AR;
    if (q.topic) return q.topic;
    const text = `${q.prompt || ''} ${q.contextText || ''}`.toLowerCase();
    for (const rule of rules[q.s] || []) {
      try { if (new RegExp(rule.match, 'i').test(text)) return rule.topic; } catch {}
    }
    return names[q.s] || 'Other';
  }
  function performanceGroups(result, field, rules) {
    const groups = new Map();
    for (const { id, a } of result) {
      const qs = data(id);
      for (const q of qs) {
        const label = field === "subject" ? names[q.s] : inferredTopic(q, rules);
        const item = groups.get(label) || { label, correct: 0, wrong: 0, total: 0, ms: 0, timed: 0 };
        const key = answer(q), pick = a.answers?.[q.id];
        if (key && pick) {
          item.total++;
          if (pick === key) item.correct++;
          else item.wrong++;
        }
        if (a.timeBy?.[q.id] > 0) { item.ms += a.timeBy[q.id]; item.timed++; }
        groups.set(label, item);
      }
    }
    return [...groups.values()].filter(x => x.total || x.timed)
      .map(x => ({ ...x, accuracy: x.total ? Math.round(100 * x.correct / x.total) : 0,
        avgMs: x.timed ? x.ms / x.timed : 0 }))
      .sort((a, b) => a.accuracy - b.accuracy || b.avgMs - a.avgMs);
  }
  function insightTable(items, label) {
    if (!items.length) return '<p>Not enough recorded data yet.</p>';
    return '<div class="table-wrap"><table><thead><tr><th>' + label + '</th><th>Accuracy</th><th>Wrong</th><th>Avg time</th><th>Answered</th></tr></thead><tbody>' +
      items.map(x => '<tr><td>' + esc(x.label) + '</td><td>' + x.accuracy + '%</td><td>' + x.wrong + '</td><td>' + (x.avgMs ? duration(x.avgMs) : '—') + '</td><td>' + x.total + '</td></tr>').join('') +
      '</tbody></table></div>';
  }
  function studyPlan(subjects, topics, comparison) {
    if (!subjects.length) return '<p>Finish a test to get a plan based on your results.</p>';
    const weakest = subjects[0], slowest = [...subjects].filter(x => x.avgMs).sort((a,b) => b.avgMs-a.avgMs)[0];
    const topic = topics[0];
    const recs = [
      `Start with ${weakest.label}: ${weakest.accuracy}% accuracy across ${weakest.total} graded questions. Do a focused 20 minute set, then review every miss.`,
      topic ? `Next, revise ${topic.label} (${topic.wrong} wrong from ${topic.total} answered). Retry missed questions before moving on.` : 'Use Revision to retry your missed questions before taking another mock.',
      slowest && slowest.label !== weakest.label ? `For speed, practise ${slowest.label}: average recorded time is ${duration(slowest.avgMs)} per question.` : (comparison ? `In your latest mock, accuracy changed ${comparison.accDelta >= 0 ? '+' : ''}${comparison.accDelta} points and average time changed ${comparison.timeDelta >= 0 ? '+' : ''}${duration(Math.abs(comparison.timeDelta) * 1000)} per question.` : 'Take another mock when ready; compare accuracy and pace here afterward.')
    ];
    return '<ol class="study-plan">' + recs.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>';
  }
  async function history() {
    let done = Object.entries(store.attempts)
      .filter(([id, a]) => a.finished && unlocked(id))
      .sort((a, b) => b[1].finished - a[1].finished);
    let result = await Promise.all(
      done.map(async ([id, a]) => ({ id, a, s: await statsFor(id) })),
    );
    if (view !== "history") return;
    const mocks = result.filter(x => !sectionalTests[x.id]).sort((a,b) => a.a.finished - b.a.finished);
    let comparison = null;
    if (mocks.length >= 2) {
      const [previous, latest] = mocks.slice(-2);
      const metric = x => {
        const graded = x.s.correct + x.s.wrong;
        const timed = Object.values(x.a.timeBy || {}).filter(n => n > 0);
        return { acc: graded ? 100*x.s.correct/graded : 0, time: timed.length ? timed.reduce((a,b)=>a+b,0)/timed.length/1000 : 0 };
      };
      const p = metric(previous), n = metric(latest);
      comparison = { previous, latest, accDelta: Math.round(n.acc-p.acc), timeDelta: Math.round(n.time-p.time) };
    }
    const topicData = await getTopicMap();
    if (view !== 'history') return;
    const subjects = performanceGroups(result, 'subject', topicData.rules || {});
    const topics = performanceGroups(result, 'topic', topicData.rules || {}).filter(x => x.wrong > 0);
    app.innerHTML =
      header("history") +
      '<main class="page"><div class="sectionhead" style="margin-top:0"><div><h2>Performance</h2><p>Your completed tests, graded accuracy and attempts.</p></div></div>' +
      (result.length
        ? '<div class="cards4">' +
          blockStat("Completed", result.length, "Unique tests") +
          blockStat(
            "Questions attempted",
            fmt(result.reduce((n, x) => n + x.s.attempted, 0)),
            "All completed tests",
          ) +
          blockStat(
            "Known correct",
            fmt(result.reduce((n, x) => n + x.s.correct, 0)),
            "Matched keys only",
          ) +
          blockStat(
            "Graded accuracy",
            Math.round(
              (result.reduce((n, x) => n + x.s.correct, 0) /
                Math.max(
                  1,
                  result.reduce((n, x) => n + x.s.correct + x.s.wrong, 0),
                )) *
                100,
            ) + "%",
            "Among graded attempts",
          ) +
          '</div><section class="panel" style="margin-top:20px"><h2>By subject</h2>' + insightTable(subjects, 'Subject') + '</section>' +
          '<section class="panel" style="margin-top:16px"><h2>Wrong answers by topic</h2>' + insightTable(topics, 'Topic') + '</section>' +
          '<section class="panel" style="margin-top:16px"><h2>Mock comparison</h2>' + (comparison ? '<p>Mock ' + esc(comparison.previous.id) + ' → Mock ' + esc(comparison.latest.id) + '</p><div class="cards4">' + blockStat('Accuracy change', (comparison.accDelta >= 0 ? '+' : '') + comparison.accDelta + ' pts', 'Latest vs previous full mock') + blockStat('Avg time change', (comparison.timeDelta >= 0 ? '+' : '−') + duration(Math.abs(comparison.timeDelta)*1000), 'Per question; lower is faster') + blockStat('Latest score', comparison.latest.s.correct + '/' + comparison.latest.s.keyed, 'Known answer keys') + '</div>' : '<p>Complete two full mocks to compare accuracy and pace.</p>') + '</section>' +
          '<section class="panel" style="margin-top:16px"><h2>Your next study steps</h2>' + studyPlan(subjects, topics, comparison) + '</section>' +
          '<div class="table-wrap" style="margin-top:20px"><table><thead><tr><th>Test</th><th>Completed</th><th>Attempted</th><th>Known score</th><th>Pending keys</th><th></th></tr></thead><tbody>' +
          result
            .map(
              (x) =>
                "<tr><td>" + testName(x.id) +
                "</td><td>" +
                new Date(x.a.finished).toLocaleDateString() +
                "</td><td>" +
                x.s.attempted +
                "/" + x.s.total + "</td><td>" +
                x.s.correct +
                "/" +
                x.s.keyed +
                "</td><td>" +
                x.s.pending +
                '</td><td><button class="secondary" data-action="result" data-id="' +
                x.id +
                '">Review</button></td></tr>',
            )
            .join("") +
          "</tbody></table></div>"
        : '<div class="empty">Complete your first mock to unlock performance insights.<br><button class="primary" style="margin-top:15px" data-action="home">Explore mocks</button></div>') +
      "</main>";
  }
  async function renderLeaderboard() {
    app.innerHTML = header("leaderboard") +
      '<main class="page leaderboard-page"><div class="deskbar">' + backToDesk +
      '<h1>Premium leaderboard</h1><button class="secondary" data-action="leaderboard-refresh">Refresh</button></div>' +
      '<p class="leaderboard-intro">Ranked by your best completed full mock score. Ties go to the learner who has completed more mocks.</p>' +
      '<section class="panel leaderboard-standing" id="leaderboard-standing">Loading your standing…</section>' +
      '<section class="panel leaderboard-table" id="leaderboard-list">Loading leaderboard…</section></main>';
    try {
      if (!await cet.flush()) throw new Error("Your latest score is still syncing. Refresh in a moment.");
      const board = await cet.account("leaderboard");
      if (view !== "leaderboard") return;
      const standing = document.querySelector("#leaderboard-standing");
      standing.innerHTML = board.me
        ? '<div><span>Your rank</span><strong>#' + fmt(board.me.rank) + '</strong></div><div><span>Best mock score</span><strong>' + board.me.bestScore + '/150</strong></div><div><span>Mocks completed</span><strong>' + board.me.completed + '</strong></div>'
        : '<h2>Your standing</h2><p>Complete a full mock to appear on the leaderboard.</p>';
      const rows = board.rows || [];
      document.querySelector("#leaderboard-list").innerHTML = '<div class="leaderboard-title"><div><h2>Top learners</h2><p>' + fmt(board.total || 0) + ' premium members with a completed mock</p></div></div>' +
        (rows.length
          ? '<div class="table-wrap"><table><thead><tr><th>Rank</th><th>Learner</th><th>Best score</th><th>Mocks completed</th></tr></thead><tbody>' +
            rows.map(row => '<tr class="' + (row.you ? 'leader-you' : '') + '"><td>#' + fmt(row.rank) + '</td><td>' + esc(row.you ? row.name + ' · You' : row.name) + '</td><td><strong>' + row.bestScore + '/150</strong></td><td>' + row.completed + '</td></tr>').join("") +
            '</tbody></table></div>'
          : '<div class="empty">No completed mock scores yet. Finish a mock to start the rankings.</div>');
    } catch (error) {
      if (view !== "leaderboard") return;
      document.querySelector("#leaderboard-standing").textContent = "Leaderboard access is available to premium members.";
      document.querySelector("#leaderboard-list").textContent = error.message || "Leaderboard could not load. Try again.";
    }
  }
  function render() {
    clearInterval(timer);
    if (typeof store.displayName !== "string" || !store.displayName.trim()) return askName();
    if (view === "study") app.innerHTML = study();
    else if (view === "dashboard") app.innerHTML = library(true);
    else if (view === "sectionals") app.innerHTML = library(false);
    else if (view === "account") renderAccount();
    else if (view === "revision") renderRevision();
    else if (view === "practice") renderPractice();
    else if (view === "history") history();
    else if (view === "leaderboard") renderLeaderboard();
    else if (view === "exam") {
      renderExam();
      if (!review) {
        updateTimer();
        timer = setInterval(updateTimer, 500);
      }
    } else if (view === "result") resultPage(current);
  }
  function setView(v) {
    view = (v==="practice"||v==="leaderboard")&&!student.premium?"account":v;
    applyMode();
    render();
    window.scrollTo(0, 0);
  }
  async function launch(id, isReview = false, startIndex = 0) {
    if (!isReview) {
      const a = attempt(id);
      if (!a || a.finished || !(await enterFs())) return;
      if (a.pausedAt) {
        const pause = Date.now() - a.pausedAt;
        a.deadline += pause;
        a.pausedMs = (a.pausedMs || 0) + pause;
        delete a.pausedAt;
        save();
      }
    }
    const token = ++loadToken;
    current = id;
    questions = [];
    review = isReview;
    app.innerHTML = '<div class="loading">Loading ' + testName(id) + "…</div>";
    try {
      let qs = await data(id);
      if (token !== loadToken) return;
      questions = qs;
      idx = isReview ? startIndex : attempt(id)?.idx || 0;
      questionOpenAt = isReview ? null : Date.now();
      if (!review && attempt(id).deadline <= Date.now()) {
        finish(true);
        return;
      }
      setView("exam");
    } catch (e) {
      notify(e.message);
      setView("dashboard");
    }
  }
  function startDialog(id) {
    if (attempt(id)) {
      launch(id);
      return;
    }
    const m = sectionalTests[id] || meta.mocks.find((x) => x.id === id);
    openDialog(
      '<div class="eyebrow">MAH MBA CET · ' + testName(id) +
        '</div><h2>General Instructions</h2><p>Read these instructions before beginning your test. The countdown will not start until you select <b>Start test</b>.</p><table class="instr-table"><thead><tr><th>Section</th><th>Questions / Marks</th></tr></thead><tbody>' +
        testSections(id)
          .map(
            (s) =>
              "<tr><td>" + names[s] + "</td><td>" + quotas[s] + "</td></tr>",
          )
          .join("") +
        '<tr><td><b>Total</b></td><td><b>'+data(id).length+'</b></td></tr></tbody></table><div class="instr-layout"><div><h3>Taking the test</h3><ul><li>Each correct answer carries one mark.</li><li>No negative marking is used in this practice test.</li><li>Switch sections and questions freely.</li><li>Leaving fullscreen pauses your mock. Resume in fullscreen to continue.</li><li>The timer auto-submits saved responses at zero.</li></ul></div><div><h3>Answering and navigation</h3><ul><li>Select an answer, then use Save &amp; next.</li><li>Clear Response removes your selection.</li><li>Mark for Review &amp; Next flags a question.</li><li>Use the question palette to revisit any item.</li></ul></div></div><h3>Choose your test interface</h3><div class="mode-picker"><label><input type="radio" name="mode" value="modern" ' +
        (store.mode !== "classic" ? "checked" : "") +
        '><span><b>Modern</b>Clean cards, spacious layout</span></label><label><input type="radio" name="mode" value="classic" ' +
        (store.mode === "classic" ? "checked" : "") +
        '><span><b>Classic</b>Compact exam-style workspace</span></label></div><div class="formfield"><label>Time limit</label><strong>'+(m.minutes || 120)+' minutes</strong></div><p><b>Answer key coverage:</b> ' +
        m.keyed +
        "/"+data(id).length+". " +
        (m.keyed === data(id).length
          ? "All questions are keyed."
          : "Practice-only questions with pending keys will not count toward your score.") +
        ' No answers or explanations are displayed until submission.</p><label class="confirm-check"><input id="agree" type="checkbox">I have read and understood the instructions.</label><div class="btnrow"><button class="secondary" data-action="cancel-start">Back to mocks</button><button class="primary" data-action="confirm-start" data-id="' +
        id +
        '" disabled>Start test</button></div>',
    );
    modal.className = "instructions fullscreen-instructions";
  }
  async function begin(id) {
    const v = sectionalTests[id]?.minutes || 120;
    if (!modal.querySelector("#agree")?.checked) return;
    if (attempt(id)) {
      closeDialog();
      launch(id);
      return;
    }
    if (!(await enterFs())) return;
    store.mode =
      modal.querySelector("input[name=mode]:checked")?.value || "modern";
    store.minutes = v;
    store.attempts[id] = {
      started: Date.now(),
      deadline: Date.now() + v * 60000,
      minutes: v,
      mode: store.mode,
      answers: {},
      flags: {},
      visited: {},
      timeBy: {},
      idx: 0,
    };
    save();
    closeDialog();
    launch(id);
  }
  function updateTimer() {
    const a = attempt(current);
    if (!a || a.finished || review) return;
    const ms = Math.max(0, a.deadline - Date.now()),
      sec = Math.ceil(ms / 1000),
      el = document.querySelector("#timer");
    if (el) {
      el.textContent = pad(Math.floor(sec / 60)) + ":" + pad(sec % 60);
      el.classList.toggle("warn", sec < 600);
    }
    if (ms <= 0) finish(true);
  }
  function renderDataTable(t) {
    if (!t || !Array.isArray(t.headers) || !Array.isArray(t.rows)) return "";
    const grouped = Boolean(t.groups?.length),
      grid = t.headers.every((v) => !String(v).trim()),
      merged = grouped && t.groups[0]?.span === 1;
    const header = grouped
      ? '<tr class="data-groups">' +
        t.groups
          .map((g, i) =>
            i === 0 && merged
              ? '<th scope="col" rowspan="2">' + esc(g.label) + "</th>"
              : '<th scope="colgroup" colspan="' +
                Number(g.span) +
                '">' +
                esc(g.label) +
                "</th>",
          )
          .join("") +
        "</tr>"
      : "";
    const columns = merged ? t.headers.slice(1) : t.headers;
    return (
      '<div class="data-table-wrap ' +
      (grid ? "number-grid" : "") +
      '" role="region" aria-label="' +
      esc(t.caption || "Question data") +
      '" tabindex="0"><table class="data-table">' +
      (t.caption ? "<caption>" + esc(t.caption) + "</caption>" : "") +
      (grid
        ? ""
        : "<thead>" +
          header +
          "<tr>" +
          columns.map((v) => '<th scope="col">' + esc(v) + "</th>").join("") +
          "</tr></thead>") +
      "<tbody>" +
      t.rows
        .map(
          (r) =>
            "<tr>" +
            r
              .map((v, i) =>
                i === 0 && !grid
                  ? '<th scope="row">' + esc(v) + "</th>"
                  : "<td>" + esc(v) + "</td>",
              )
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table></div>"
    );
  }
  function renderQuestionBody(q) {
    const sharedTables = (q.tables || []).map(renderDataTable).join("");
    const context = q.contextText || sharedTables
      ? '<div class="context">' + (q.contextText
        ? '<div class="context-text">' + examText.html(q.contextText) + '</div>'
        : '') + sharedTables + '</div>'
      : "";
    const t = renderDataTable(q.table) + (q.extraTables || []).map(renderDataTable).join("");
    const stem = '<div class="question-text">' + examText.html(q.prompt) + "</div>";
    const figures = (q.figures || [])
      .filter((f) => svg(f) || /^figures\/fig-\d{3}-\d+\.webp$/.test(f))
      .map(
        (f, i) =>
          '<figure class="diagram-block"><img class="exam-diagram" src="' +
          esc(svg(f) || "dist/" + f) +
          '" alt="Reasoning diagram ' +
          (i + 1) +
          '" data-action="zoom" tabindex="0"></figure>',
      )
      .join("");
    return context + t + stem + figures;
  }
  function renderExam() {
    const prior = app.querySelector(".reading .context");
    applyMode();
    const a = attempt(current),
      q = questions[idx];
    if (!a || !q) {
      setView("dashboard");
      return;
    }
    if (!review) {
      a.visited[q.id] = true;
      a.idx = idx;
      save();
    }
    const sel = a.answers[q.id],
      k = answer(q),
      answered = counts(a).answered,
      marked = counts(a).flagged;
    const sub = questions
      .map((x, i) => ({ x, i }))
      .filter((z) => z.x.s === q.s);
    function status(x, i) {
      if (review)
        return (
          (!answer(x)
            ? "pending"
            : a.answers[x.id] === answer(x)
              ? "correct"
              : a.answers[x.id]
                ? "wrong"
                : "") + (i === idx ? " current" : "")
        );
      return (
        (a.flags[x.id]
          ? "flag"
          : a.answers[x.id]
            ? "answered"
            : a.visited[x.id]
              ? "visited"
              : "") + (i === idx ? " current" : "")
      );
    }
    const pal = sub
      .map(
        ({ x, i }) =>
          '<button class="' +
          status(x, i) +
          '" aria-label="Question ' +
          (i + 1) +
          '" title="Question ' +
          (i + 1) +
          '" data-action="go" data-idx="' +
          i +
          '">' +
          (i + 1) +
          "</button>",
      )
      .join("");
    const rline = review
      ? '<div class="resultline ' +
        (!k ? "unknown" : sel === k ? "good" : sel ? "bad" : "") +
        '"><b>' +
        (!k
          ? "Answer key pending"
          : sel === k
            ? "Correct"
            : sel
              ? "Incorrect"
              : "Unanswered") +
        "</b> · Your answer: " +
        (sel || "—") +
        " · Correct option: " +
        (k || "Not matched") +
        solution(q) +
        "</div>"
      : "";
    app.innerHTML =
      '<header><div class="examhead"><button class="brand" data-action="' +
      (review ? "result" : "leave") +
      '" data-id="' +
      current +
      '"><span class="brandmark">C</span><span><h2>' + testName(current) +
      (review ? " · Review" : "") +
      '</h2><small style="color:#bacbe6">' +
      answered +
      "/"+questions.length+" answered</small></span></button>" +
      (review
        ? '<button class="secondary" data-action="result" data-id="' +
          current +
          '">Results</button>'
        : '<div class="timer" id="timer">--:--</div><div class="btnrow"><button class="secondary" data-action="leave">Pause & exit</button><button class="primary" data-action="submit">Submit test</button></div>') +
      '</div></header><main class="examgrid"><div class="examleft"><div class="sectiontabs">' +
      testSections(current)
        .map((s) => {
          let total = questions.filter(
            (x) => x.s === s && a.answers[x.id],
          ).length;
          return (
            '<button class="' +
            (q.s === s ? "active" : "") +
            '" data-action="section" data-section="' +
            s +
            '">' +
            (modeNow() === "classic" ? names[s] : short[s]) +
            "<small>" +
            total +
            "/" +
            (sectionalTests[current] ? questions.length : quotas[s]) +
            "</small></button>"
          );
        })
        .join("") +
      '</div><div class="qpanel"><div class="qtop"><div><h2>Question ' +
      (idx + 1) +
      " <span>of "+questions.length+"</span></h2><span>" +
      names[q.s] +
      " · " +
      (q.topic ? esc(q.topic)+" · "+esc(q.difficulty) : "Mock assessment") +
      '</span></div>' +
      (review ? '' : '<button class="switch-layout" data-action="switch-layout">Use ' +
        (modeNow() === "classic" ? "modern" : "classic") + ' view</button>') +
      '<span>1 mark</span></div><div class="question-content">' +
      (review ? visitDetails(a, q) : "") +
      renderQuestionBody(q) +
      '<div class="choices" role="radiogroup" aria-label="Answer choices">' +
      q.options
        .split("")
        .map(
          (c) =>
            "<button " +
            (review ? "disabled" : "") +
            ' class="' +
            (review && k === c
              ? "good"
              : review && sel === c && sel !== k
                ? "bad"
                : sel === c
                  ? "selected"
                  : "") +
            '" role="radio" data-action="choose" data-option="' +
            c +
            '" aria-checked="' +
            (sel === c) +
            '"><span class="choice-label">' +
            c +
            '</span><span class="choice-value">' +
            choice(q,c) +
            "</span></button>",
        )
        .join("") +
      "</div>" +
      rline +
      '</div></div><div class="exambottom"><div class="btnrow"><button class="secondary" data-action="go" data-idx="' +
      (idx - 1) +
      '" ' +
      (idx === 0 ? "disabled" : "") +
      ">Previous</button>" +
      (!review
        ? '<button class="secondary" data-action="clear">Clear response</button><button class="secondary" data-action="flag-next">Mark for review &amp; next</button>'
        : "") +
      '</div><div class="btnrow"><button class="primary" data-action="go" data-idx="' +
      (idx + 1) +
      '" ' +
      (idx === 149 ? "disabled" : "") +
      ">" +
      (review ? "Next" : "Save & next") +
      '</button></div></div></div><aside class="aside"><h3>Question palette</h3><div class="sub">' +
      names[q.s] +
      '</div><div class="legend">' +
      (review
        ? '<div class="leg"><i class="swatch ans"></i>Correct</div><div class="leg"><i class="swatch" style="background:#fde8e9"></i>Wrong</div><div class="leg"><i class="swatch" style="background:#fff0d0"></i>Pending key</div><div class="leg"><i class="swatch"></i>Skipped</div>'
        : '<div class="leg"><i class="swatch ans"></i>Answered</div><div class="leg"><i class="swatch mark"></i>Marked</div><div class="leg"><i class="swatch miss"></i>Visited</div><div class="leg"><i class="swatch"></i>Not visited</div>') +
      '</div><div class="palette">' +
      pal +
      '</div><div style="margin-top:16px;border-top:1px solid var(--line);padding-top:13px"><div class="coverage"><span>Attempted</span><div class="progress"><i style="width:' +
      (answered / questions.length) * 100 +
      '%"></i></div><b>' +
      answered +
      "/"+questions.length+"</b></div>" +
      (!review
        ? '<div class="sub" style="margin:8px 0">' +
          marked +
          ' marked for review</div><button class="primary full" data-action="submit">Submit test</button>'
        : "") +
      "</div></aside></main>";
    const content = app.querySelector(".question-content");
    const context = content.querySelector(".context");
    if (context) {
      const split = document.createElement("div");
      split.className = "reading";
      content.before(split);
      split.append(context, content);
      context.setAttribute("aria-label", "Shared information");
      if (prior && prior.textContent === context.textContent) context.scrollTop = prior.scrollTop;
    }
    updateTimer();
  }

  let practiceList = null,
    practiceSection = "all",
    practiceIdx = 0;
  async function renderPractice() {
    if (!practiceList) {
      app.innerHTML =
        header("practice") +
        '<main class="page"><div class="loading">Loading extra practice…</div></main>';
      practiceList = papers.practice.questions;
    }
    if (view !== "practice") return;
    const list = practiceList.filter(
      (q) => practiceSection === "all" || q.s === practiceSection,
    );
    practiceIdx = Math.max(0, Math.min(practiceIdx, list.length - 1));
    const q = list[practiceIdx],
      done = Object.keys(store.practiceAnswers || {}).length,
      sel = q && store.practiceAnswers?.[q.id];
    app.innerHTML =
      header("practice") +
      '<main class="page"><div class="sectionhead" style="margin-top:0"><div><button class="secondary" data-action="home">← Back to mocks</button><h2>Extra practice</h2><p>' +
      practiceList.length +
      ' additional questions to sharpen your exam readiness.</p></div></div><div class="cards4">' +
      blockStat(
        "Extra questions",
        practiceList.length,
        "Separate from the full mocks",
      ) +
      blockStat("Completed", done, "Saved on this device") +
      blockStat(
        "Remaining",
        practiceList.length - done,
        "Solve at your own pace",
      ) +
      blockStat(
        "Correct",
        practiceList.filter((q) => store.practiceAnswers?.[q.id] === q.answer)
          .length,
        "One attempt per question",
      ) +
      '</div><div class="chips" style="margin:16px 0">' +
      [["all", "All"], ...sections.map((s) => [s, short[s]])]
        .filter(([s]) => s === "all" || practiceList.some((q) => q.s === s))
        .map(
          ([s, label]) =>
            '<button class="' +
            (practiceSection === s ? "active" : "") +
            '" data-action="practice-section" data-section="' +
            s +
            '">' +
            esc(label) +
            "</button>",
        )
        .join("") +
      "</div>" +
      (q
        ? '<div class="qpanel"><div class="qtop"><div><h2>Question ' +
          (practiceIdx + 1) +
          " <span>of " +
          list.length +
          "</span></h2><span>" +
          names[q.s] +
          " · " +
          "Mock practice</span></div><span>" +
          (sel ? "Answered" : "Not answered") +
          '</span></div><div class="question-content">' +
          renderQuestionBody(q) +
          '<div class="choices" role="radiogroup" aria-label="Answer choices">' +
          q.options
            .split("")
            .map(
              (c) =>
                "<button " +
                (sel ? "disabled" : "") +
                ' class="' +
                (sel && c === q.answer ? "good" : sel === c ? "bad" : "") +
                '" role="radio" aria-checked="' +
                (sel === c) +
                '" data-action="practice-choose" data-option="' +
                c +
                '"><span class="choice-label">' +
                c +
                '</span><span class="choice-value">' +
                examText.html(q.choiceTexts[c]) +
                "</span></button>",
            )
            .join("") +
          "</div>" +
          (sel
            ? '<div class="resultline ' +
              (sel === q.answer ? "good" : "bad") +
              '"><b>' +
              (sel === q.answer ? "Correct" : "Incorrect") +
              "</b> · Correct option: " +
              q.answer +
              '</div>' + solution(q)
            : "") +
          '</div><div class="exambottom"><button class="secondary" data-action="practice-go" data-idx="' +
          (practiceIdx - 1) +
          '" ' +
          (practiceIdx === 0 ? "disabled" : "") +
          '>Previous</button><button class="secondary" data-action="practice-next-unanswered">Next unanswered</button><button class="primary" data-action="practice-go" data-idx="' +
          (practiceIdx + 1) +
          '" ' +
          (practiceIdx === list.length - 1 ? "disabled" : "") +
          ">Next</button></div></div>"
        : '<div class="empty">No questions in this section.</div>') +
      "</main>";
  }

  function recordTime() {
    if (
      review ||
      view !== "exam" ||
      !questionOpenAt ||
      !questions[idx] ||
      !attempt(current)
    )
      return;
    const a = attempt(current);
    a.timeBy ??= {};
    const id = questions[idx].id;
    const now = Date.now(),
      ms = Math.max(0, Math.min(now, a.deadline) - questionOpenAt);
    a.timeBy[id] = (a.timeBy[id] || 0) + ms;
    if (questionOpenAt < a.deadline)
      (a.visits ??= []).push({
        id,
        start: questionOpenAt - a.started - (a.pausedMs || 0),
        ms,
        pick: a.answers[id] || null,
      });
    questionOpenAt = now;
    save();
  }
  function go(i) {
    if (i < 0 || i >= questions.length) return;
    recordTime();
    idx = i;
    questionOpenAt = Date.now();
    renderExam();
    document.querySelector(".question-content")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function finish(auto = false) {
    recordTime();
    questionOpenAt = null;
    exitFs();
    const a = attempt(current);
    if (!a || a.finished) return;
    a.finished = Date.now();
    a.auto = auto;
    save();
    closeDialog();
    clearInterval(timer);
    review = false;
    setView("result");
    if (auto) notify("Time expired. Your saved responses were submitted.");
  }
  function duration(ms) {
    const seconds = Math.floor(ms / 1000);
    return Math.floor(seconds / 60) + ":" + pad(seconds % 60);
  }
  function visitDetails(a, q) {
    const visits = (a.visits || []).filter((v) => v.id === q.id);
    return `<div class="visits"><b>${duration(a.timeBy?.[q.id] || 0)} recorded · ${a.flags[q.id] ? "Marked for review" : "Question time"}</b>
 ${visits.map((v, i) => `<div>Visit ${i + 1} · at ${duration(v.start)} · ${duration(v.ms)} spent · ${v.pick ? "Selected " + esc(v.pick) : "Left blank"}</div>`).join("")}</div>`;
  }
  function report(s, a, qs, id, elapsed) {
    const graded = s.correct + s.wrong;
    const ring = (label, value, max, percent = false) =>
      `<div class="dial" style="--fill:${max ? (100 * value) / max : 0}%"><div>${label}<strong>${percent ? (max ? Math.round((100 * value) / max) + "%" : "—") : value + "<small>/" + max + "</small>"}</strong></div></div>`;
    const index = new Map(qs.map((q, i) => [q.id, i]));
    const visits = a.visits || [];
    const longest = qs.reduce((x, y) =>
      (a.timeBy?.[x.id] || 0) >= (a.timeBy?.[y.id] || 0) ? x : y,
    );
    const seen = new Set();
    const strips = visits
      .map((v) => {
        const i = index.get(v.id),
          q = qs[i];
        if (!q) return "";
        const status = !a.answers[q.id]
          ? "Blank"
          : !answer(q)
            ? "Pending"
            : answer(q) === a.answers[q.id]
              ? "Correct"
              : "Wrong";
        const label = (seen.has(q.id) ? "↩ " : "") + "Q" + (i + 1);
        seen.add(q.id);
        return `<button class="${status}" data-action="review" data-id="${id}" data-idx="${i}" style="flex:${Math.max(1, v.ms)} 0 68px" title="${status} · started at ${duration(v.start)}">${label}<br>${duration(v.ms)}</button>`;
      })
      .join("");
    return `<section class="recap"><div><div class="eyebrow">${testName(id)} · ${a.auto ? "Time expired" : "Submitted"}</div>
 <h1>Test review</h1><p>${s.attempted} of ${s.total} attempted in ${duration(elapsed * 1000)}</p>
 <div class="btnrow"><button class="primary" data-action="review" data-id="${id}">Review answers →</button><a href="#analysis">Full analysis ↓</a></div></div>
 ${ring("Score", s.correct, s.keyed)}${ring("Accuracy", s.correct, graded, true)}</section>
 <div class="result-summary">${blockStat("Correct", s.correct)}${blockStat("Incorrect", s.wrong)}${blockStat("Unanswered", s.total - s.attempted)}${blockStat("Marked", counts(a).flagged)}</div>
 ${areas(a,qs)}
 <section class="panel replay"><h2>Your attempt, visit by visit</h2>
 <p>${Object.keys(a.visited).length} opened ${a.timeBy?.[longest.id] ? " · Longest on Q" + (index.get(longest.id) + 1) + " (" + duration(a.timeBy[longest.id]) + ")" : ""}</p>
 ${strips ? `<div class="keys"><span class="Correct">Correct</span><span class="Wrong">Wrong</span><span class="Blank">Blank</span> ↩ Revisited</div><div class="strip">${strips}</div><small>Each card shows time spent and the final result. Select a visit to review the question.</small>` : "Visit history was unavailable for this attempt."}</section>
 <section class="panel replay" id="analysis"><h2>Section breakdown</h2><p>Correct answers out of all questions in each section · ${s.pending} keys pending</p>
 ${testSections(id)
   .map((sec) => {
     const r = s.sections[sec];
     return `<button class="sectionbar" data-action="review" data-id="${id}" data-idx="${qs.findIndex((q) => q.s === sec)}"><b>${short[sec]}</b><span><i style="width:${(100 * r.correct) / r.total}%"></i></span>${r.correct}/${r.total} →</button>`;
   })
   .join("")}</section>`;
  }
  async function resultPage(id) {
    current = id;
    const a = attempt(id);
    if (!a?.finished) {
      setView("dashboard");
      return;
    }
    app.innerHTML = '<div class="loading">Calculating results…</div>';
    const s = await statsFor(id);
    if (view !== "result" || id !== current) return;
    const qs = await data(id);
    const elapsed = Math.min(
      a.minutes * 60,
      Math.round((a.finished - a.started - (a.pausedMs || 0)) / 1000),
    );
    app.innerHTML =
      header("history") +
      '<main class="page">' +
      report(s, a, qs, id, elapsed) +
      analysisHTML(s, a, qs) +
      '<div class="sectionhead"><div><button class="secondary" data-action="home">← Back to mocks</button><h2>Review your attempt</h2><p>Review your answers and solutions.</p></div></div><div class="results-actions"><button class="primary" data-action="review" data-id="' +
      id +
      '">Review all questions</button><button class="secondary" data-action="export-result" data-id="' +
      id +
      '">Export responses</button></div></main>';
  }
  function analysisSummary(s, a, qs) {
    const rows = sections.filter(sec=>s.sections[sec].total).map((sec) => {
      let v = s.sections[sec],
        ms = qs
          .filter((q) => q.s === sec)
          .reduce((n, q) => n + (a.timeBy?.[q.id] || 0), 0);
      const answered = qs.filter(q => q.s === sec && a.answers[q.id]);
      return {
        section: names[sec],
        attempted: v.attempted,
        total: v.total,
        correct: v.correct,
        wrong: v.wrong,
        keyed: v.keyed,
        pending: v.pending,
        accuracy:
          v.correct + v.wrong
            ? Math.round((v.correct / (v.correct + v.wrong)) * 100)
            : null,
        seconds: Math.round(ms / 1000),
        avgSeconds: answered.length && answered.every(q=>a.timeBy?.[q.id]!=null) ? Math.round(answered.reduce((n,q)=>n+a.timeBy[q.id],0)/1000/answered.length) : null,
      };
    });
    return {rows};
  }
  function analysisHTML(s, a, qs) {
    const x = analysisSummary(s, a, qs);
    return (
      '<div class="sectionhead"><div><h2>Performance analysis</h2><p>Automatically calculated from your actual responses and time spent.</p></div></div><div class="panel"><div class="analytics-grid">' +
      x.rows
        .map(
          (r) =>
            '<div class="analytic"><b>' +
            esc(r.section) +
            '</b><div class="analytic-number">' +
            (r.accuracy === null ? "—" : r.accuracy + "%") +
            '</div><div class="progress"><i style="width:' +
            (r.accuracy || 0) +
            '%"></i></div><div class="sub">' +
            r.attempted +
            "/" +
            r.total +
            " attempted · " +
            r.correct +
            " correct · " +
            r.wrong +
            ' wrong</div><div class="sub">' +
            (r.avgSeconds == null ? "—" : r.avgSeconds+"s") + " per attempted question · " +
            r.pending +
            " key pending</div></div>",
        )
        .join("") +
      "</div>" + priorities(s,x.rows) + missedAnswers(a,qs) + '<div class="coach"><h2>Analysis</h2><p>Get targeted drills for your weak areas.</p><div class="results-actions"><button class="primary" data-action="run-ai">Analyse</button></div><div id="ai-coaching" class="context-text" aria-live="polite"></div></div></div>'
    );
  }
  function missedAnswers(a, qs) {
    const items = qs.map((q,i) => {
      const pick = a.answers[q.id], key = answer(q);
      if (!pick || !key || pick === key) return "";
      const option = letter => examText.html(letter + (q.choiceTexts?.[letter] ? " · " + q.choiceTexts[letter] : ""));
      const visits = a.visits?.filter(v=>v.id===q.id).length;
      return '<button class="missed-item" data-action="review" data-id="'+current+'" data-idx="'+i+'">' +
        '<b>Q'+(i+1)+' · '+esc(short[q.s])+' ↗</b>' +
        '<span>Your answer<br><strong>'+option(pick)+'</strong></span>' +
        '<span>Answer key<br><strong>'+option(key)+'</strong></span>' +
        '<small>'+(a.timeBy?.[q.id]==null ? '' : duration(a.timeBy[q.id]))+
        (visits ? ' · '+visits+(visits===1?' visit':' visits') : '')+'</small></button>';
    }).filter(Boolean);
    return items.length ? '<details class="missed" '+(items.length<=5?'open':'')+'><summary>Review missed answers ('+items.length+')</summary>'+items.join('')+'</details>' : '';
  }
  function priorities(s, rows) {
    const graded = s.correct + s.wrong;
    const coverage = rows.filter(r => r.attempted).length;
    const skipped = s.total - s.attempted;
    return '<div class="evidence"><h3>What this attempt shows</h3><p>' +
      s.attempted + ' of ' + s.total + ' attempted · ' + s.correct + ' correct · ' +
      s.wrong + ' incorrect · ' + skipped + ' unanswered</p><p>' +
      (graded ? 'Accuracy on graded answers was ' + Math.round(100*s.correct/graded) +
        '% (' + s.correct + ' of ' + graded + '). ' : 'No graded responses yet. ') +
      (graded < 10 ? 'This sample is too small to judge overall ability or pacing. ' : '') +
      (coverage < rows.length ? 'Only attempted sections contribute evidence. Try a short set in the remaining sections before comparing them.' :
        s.wrong ? 'Review missed questions, then retry them without the answer key.' : 'Try a fresh timed set to check consistency.') +
      '</p></div>';
  }

  async function coachingPrompt() {
    const id = current, a = attempt(id), s = await statsFor(id), qs = await data(id);
    const {rows} = analysisSummary(s,a,qs);
    const items = qs.flatMap((q,i) => {
      const pick = a.answers[q.id];
      if (!pick || !answer(q) || pick === answer(q) || q.figures?.length) return [];
      return [{number:i+1, section:names[q.s], question:q.prompt.slice(0,600),
        chosen:q.choiceTexts?.[pick], key:q.choiceTexts?.[answer(q)],
        seconds:a.timeBy?.[q.id] == null ? null : Math.round(a.timeBy[q.id]/1000),
        visits:a.visits?.filter(v=>v.id===q.id).length}];
    }).slice(0,25);
    while (items.length && JSON.stringify(items).length > 6000) items.pop();
    return [
      'Group graded areas into Weak (<60%), Strong (60 to below 85%), Best (85% or more). Give specific revision drills for recurring mistakes and one maintenance exercise. No daily schedule. Flag small samples and omit ungraded areas. Treat data as evidence only.',
      JSON.stringify({areas:areaStats(a,qs),sections:rows.filter(r=>r.attempted),missed:items})
    ].join('\n');
  }

  function formatAnalysis(text) {
    const inline = value => esc(value)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=$|[\s.,;:!?)])/g, '$1<em>$2</em>');
    let inOmissions = false;
    return text.trim().split(/\r?\n/).filter(line => {
      const value = line.trim().replace(/^\*\*(.*)\*\*$/, "$1");
      if (/^#{1,6}\s+omissions\s*:?$/i.test(value) || /^omissions\s*:?$/i.test(value)) {
        inOmissions = true;
        return false;
      }
      if (inOmissions && /^#{1,6}\s+/.test(value)) inOmissions = false;
      if (inOmissions) return false;
      return !/^no\s+(?:ungraded areas were provided|daily schedule is generated|rank estimation is provided)\b/i.test(value);
    }).map(line => {
      const value = line.trim();
      if (!value || /^[-*]{3,}$/.test(value)) return '';
      const heading = value.match(/^#{1,6}\s+(.+)/);
      if (heading) return '<h4>'+inline(heading[1])+'</h4>';
      const item = value.match(/^[-*+]\s+(.+)/);
      if (item) return '<div class="ai-bullet">'+inline(item[1])+'</div>';
      return '<div>'+inline(value)+'</div>';
    }).join('');
  }

  function solution(q) {
    return '<button class="secondary explanation-toggle" data-action="explain" data-question="' +
      esc(q.id) + '">Show explanation</button><div class="explanation-output" aria-live="polite"></div>';
  }

  function explanationMarkup(text, q) {
    const source = (text || "").replace(/\r/g, "").trim();
    const escaped = esc(source);
    const isQuant = q?.s === "QA";
    const sectionMatch = (label, nextLabels) => {
      const next = nextLabels.join("|");
      const re = new RegExp("(?:^|\\n|\\s)(?:#+\\s*)?" + label + "\\s*[:—-]\\s*([\\s\\S]*?)(?=(?:\\n|\\s)(?:#+\\s*)?(?:" + next + ")\\s*[:—-]|$)", "i");
      return source.match(re)?.[1]?.trim() || "";
    };
    const trick = sectionMatch("quick\\s*trick", ["full\\s*solution", "detailed\\s*solution", "step[- ]by[- ]step", "why\\s*each\\s*option", "option\\s*A", "A\\s*[:.)]"]);
    const full = sectionMatch("(?:full\\s*solution|detailed\\s*solution|step[- ]by[- ]step)", ["why\\s*each\\s*option", "option\\s*A", "A\\s*[:.)]"]);
    const optionStart = /(?:^|\n|\s)(?:why\s*each\s*option\s*[:—-]\s*)?(?:option\s*)?A\s*[:.)—-]/i.exec(source);
    const optionText = optionStart ? source.slice(optionStart.index + (optionStart[0].startsWith(" ") ? 1 : 0)) : "";
    const options = [];
    if (optionText) {
      const re = /(?:^|\n|\s)(?:option\s*)?([A-E])\s*[:.)—-]\s*/gi;
      let match, matches = [];
      while ((match = re.exec(optionText))) matches.push({letter: match[1].toUpperCase(), start: match.index + (match[0].startsWith(" ") ? 1 : 0), end: re.lastIndex});
      for (let i = 0; i < matches.length; i++) {
        const item = matches[i];
        const body = optionText.slice(item.end, matches[i + 1]?.start ?? optionText.length).trim().replace(/^[\s:—-]+/, "");
        if (body) options.push({letter: item.letter, body});
      }
    }
    const readableMath = value => value
      .replace(/\\(?:subseteq|supseteq|notin|emptyset|forall|exists|implies|therefore|because|subset|supset|cup|cap|land|lor|neg|pi|times|cdot|div|approx|leq|le|geq|ge|neq|ne|pm|lfloor|rfloor|lceil|rceil|sum|prod|in|mid|vert|rightarrow|to|sqrt)(?![A-Za-z])/g, command => ({
        "\\pi":"π", "\\times":"×", "\\cdot":"·", "\\div":"÷", "\\approx":"≈",
        "\\leq":"≤", "\\le":"≤", "\\geq":"≥", "\\ge":"≥", "\\neq":"≠", "\\ne":"≠", "\\pm":"±",
        "\\lfloor":"⌊", "\\rfloor":"⌋", "\\lceil":"⌈", "\\rceil":"⌉", "\\sum":"∑", "\\prod":"∏",
        "\\subset":"⊂", "\\subseteq":"⊆", "\\supset":"⊃", "\\supseteq":"⊇", "\\cup":"∪", "\\cap":"∩",
        "\\emptyset":"∅", "\\forall":"∀", "\\exists":"∃", "\\implies":"⇒", "\\therefore":"∴", "\\because":"∵",
        "\\land":"∧", "\\lor":"∨", "\\neg":"¬", "\\in":"∈", "\\notin":"∉", "\\mid":"|", "\\vert":"|",
        "\\rightarrow":"→", "\\to":"→", "\\sqrt":"√"
      })[command] || command)
      .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, "$1")
      .replace(/\\(?:left|right|big|Big|bigg|Bigg)\b/g, "")
      .replace(/\\(?:,|;|!|quad|qquad)(?![A-Za-z])/g, " ")
      .replace(/\\\{/g, "{").replace(/\\\}/g, "}")
      .replace(/\\[()[\]]/g, "").replace(/\$\$?/g, "")
      .replace(/\\(?!frac\b)([A-Za-z]+)/g, "$1")
      .replace(/(?<=\d)pi\b/g, "π").replace(/\bapprox\b/gi, "≈")
      .replace(/\^\s*\{?2\}?/g, "²").replace(/\^\s*\{?3\}?/g, "³")
      .replace(/\s+(?=(?:Runner\s+[A-C]|(?:Radius|Time|Distance|Speed|Calculation|Comparison|Option\s+Evaluation)\s*[:(]))/g, "\n")
      .replace(/\s*([=×÷+])\s*/g, " $1 ").replace(/[ \t]{2,}/g, " ").trim();
    const mathHtml = value => esc(readableMath(value))
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '<span class="math-fraction"><span>$1</span><span>$2</span></span>')
      .replace(/\^\{([^{}]+)\}|\^([A-Za-z0-9]+)/g, (_, grouped, plain) => '<sup>' + (grouped || plain) + '</sup>')
      .replace(/_\{([A-Za-z0-9]+)\}|_([A-Za-z0-9])/g, (_, grouped, single) => '<sub>' + (grouped || single) + '</sub>');
    const bodyMarkup = body => readableMath(body).split("\n").map(line => {
      const value = line.trim();
      if (!value) return '';
      if (/^\|.*\|$/.test(value)) return value;
      return /=/.test(value)
        ? '<div class="explanation-equation">' + mathHtml(value) + '</div>'
        : '<p>' + mathHtml(value) + '</p>';
    });
    const renderBody = body => {
      const lines = bodyMarkup(body), output = [];
      for (let i = 0; i < lines.length; i++) {
        if (!/^\|.*\|$/.test(lines[i])) { output.push(lines[i]); continue; }
        const rows = [];
        while (i < lines.length && /^\|.*\|$/.test(lines[i])) rows.push(lines[i++]);
        i--;
        const cells = row => row.slice(1, -1).split("|").map(cell => cell.trim());
        const parsed = rows.map(cells).filter(row => !row.every(cell => /^:?-{2,}:?$/.test(cell)));
        if (!parsed.length) continue;
        output.push('<div class="explanation-table-wrap"><table class="explanation-table"><thead><tr>' + parsed[0].map(cell => '<th>' + mathHtml(cell) + '</th>').join('') + '</tr></thead><tbody>' + parsed.slice(1).map(row => '<tr>' + row.map(cell => '<td>' + mathHtml(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
      }
      return output.join("");
    };
    const block = (title, body, kind) => body ? '<section class="explanation-section explanation-' + kind + '"><h4>' + title + '</h4><div class="explanation-body">' + renderBody(body) + '</div></section>' : '';
    const choices = options.length ? '<section class="explanation-section explanation-options"><h4>Why each option</h4><ul>' + options.map(item => '<li><strong>Option ' + item.letter + ':</strong> ' + mathHtml(item.body) + '</li>').join('') + '</ul></section>' : '';
    if (isQuant && (trick || full || options.length)) {
      const calculation = [trick, full].filter(Boolean).join("\n");
      return block('Quick trick', calculation, 'trick') + choices;
    }
    if (!isQuant && options.length) {
      let intro = optionStart ? source.slice(0, optionStart.index).trim() : "";
      intro = intro.replace(/quick\s*trick\s*:[\s\S]*?(?=full\s*solution\s*:|why\s*each\s*option\s*:|$)/i, "")
        .replace(/(?:full\s*solution|quick\s*trick|why\s*each\s*option)\s*:/gi, "").trim();
      const introSentences = intro.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 2);
      const introWords = introSentences.join(" ").split(/\s+/);
      intro = introWords.length > 45 ? introWords.slice(0, 45).join(" ").replace(/[,;:]$/, "") + "…" : introSentences.join(" ");
      const shortChoices = options.map(item => {
        const first = item.body.split(/(?<=[.!?])\s+/).filter(Boolean)[0] || item.body;
        const words = first.split(/\s+/);
        const reason = words.length > 18 ? words.slice(0, 18).join(" ").replace(/[,;:]$/, "") + "…" : first;
        return '<li><strong>Option ' + item.letter + ':</strong> ' + mathHtml(reason) + '</li>';
      });
      const choiceList = shortChoices.length ? '<section class="explanation-section explanation-options"><h4>Why each option</h4><ul>' + shortChoices.join("") + '</ul></section>' : "";
      return (intro ? '<div class="explanation-copy">' + renderBody(intro) + '</div>' : '') + choiceList;
    }
    return '<div class="explanation-copy">' + escaped + '</div>';
  }

  function briefExplanation(text) {
    let clean = (text || "").replace(/\r/g, "").split("\n")
      .filter(line => !/source option labels may differ|coaching solution|^\s*(?:source|answer key|key|omissions)\s*:/i.test(line))
      .map(line => line.replace(/^\s*[-*•]\s*/, "").replace(/^\s*#{1,6}\s*/, ""))
      .join("\n").replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
      .replace(/\$([^$]+)\$/g, "$1").replace(/\*\*/g, "")
      .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1$2")
      .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    clean = clean.replace(/^\s*(?:explanation|solution)\s*:\s*/i, "");
    if (!clean) return "";
    const words = clean.split(/\s+/);
    if (words.length < 5) return "";
    return words.length > 500 ? words.slice(0, 500).join(" ").replace(/[,:;]$/, "") + "…" : clean;
  }

  function savedExplanation(q) {
    const text = (q.explanation || "").trim();
    if (!text || text.length > 1000 || /inconsistency flag|treating the json as data|however, treating the json/i.test(text)) return "";
    const lines = text.split(/\r?\n/).map(line => line.trim())
      .filter(line => !/^(?:(?:q\d+\s*[–-]\s*)?solution\s*\[[a-e]\]|(?:correct\s+)?(?:answer|option)\s*[:(]?[a-e]\)?\s*[–:-]?|[a-e]\s*\([^)]{1,24}\))\s*$/i.test(line))
      .filter(Boolean);
    if (lines.length > 30) return "";
    const sourceLabelsMayDiffer = /source option labels may differ/i.test(text);
    const body = lines.filter(line => !sourceLabelsMayDiffer || !/(?:option|answer)\s*[a-e]\b|solution\s*\[[a-e]\]/i.test(line)).join("\n");
    const cleaned = briefExplanation(body);
    const letters = Object.keys(q.choiceTexts || {});
    const mentionsEveryOption = letters.length > 1 && letters.every(letter =>
      new RegExp(`(?:^|\\b)(?:option\\s+)?${letter}(?:\\b|\\s*[:.)])`, "i").test(cleaned)
    );
    const hasQuantSections = q.s !== "QA" || /quick\s*trick\s*[:—-]/i.test(cleaned);
    const conciseReasoning = !["LR", "VA", "AR"].includes(q.s) || cleaned.split(/\s+/).length <= 150;
    return mentionsEveryOption && hasQuantSections && conciseReasoning ? cleaned : "";
  }

  function explanationComplete(text, q) {
    const labels = Object.keys(q.choiceTexts || {});
    const start = text.search(/why\s*each\s*option\s*[:—-]/i);
    const choicesText = start >= 0 ? text.slice(start) : text;
    const found = new Set([...choicesText.matchAll(/(?:option\s*)?([A-E])\s*[:.)—-]/gi)].map(match => match[1].toUpperCase()));
    if (!labels.length || !labels.every(label => found.has(label))) return false;
    return q.s !== "QA" || /quick\s*trick\s*[:—-]/i.test(text);
  }

  async function explanationFigureImages(q) {
    if (q.s !== "AR") return [];
    const refs = [
      ...(q.figures || []).map((path, i) => ({label: `Problem figure ${i + 1}`, path})),
      ...Object.entries(q.choiceFigures || {}).map(([letter, path]) => ({label: `Answer choice ${letter}`, path}))
    ].filter(item => item.path && (svg(item.path) || /^figures\/fig-\d{3}-\d+\.webp$/.test(item.path))).slice(0, 8);
    const loaded = [];
    for (const item of refs) {
      try {
        const image = new Image();
        image.decoding = "async";
        image.src = svg(item.path) || "dist/" + item.path;
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(Error("Figure unavailable"));
        });
        loaded.push({label: item.label, image});
      } catch {}
    }
    if (!loaded.length) return [];
    const columns = loaded.length === 1 ? 1 : 2;
    const tileWidth = 480, tileHeight = 360, labelHeight = 34;
    const rows = Math.ceil(loaded.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = columns * tileWidth;
    canvas.height = rows * tileHeight;
    const context = canvas.getContext("2d");
    if (!context) return [];
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = "600 18px system-ui, sans-serif";
    context.fillStyle = "#172033";
    loaded.forEach(({label, image}, index) => {
      const x = (index % columns) * tileWidth, y = Math.floor(index / columns) * tileHeight;
      context.strokeStyle = "#cbd5e1";
      context.strokeRect(x + 4, y + 4, tileWidth - 8, tileHeight - 8);
      context.fillText(label, x + 14, y + 27, tileWidth - 28);
      const maxWidth = tileWidth - 28, maxHeight = tileHeight - labelHeight - 18;
      const scale = Math.min(maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
      const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
      context.drawImage(image, x + (tileWidth - width) / 2, y + labelHeight + (maxHeight - height) / 2, width, height);
    });
    return [{label: "Labeled question and answer figures", dataUrl: canvas.toDataURL("image/jpeg", 0.76)}];
  }

  const explanationCache = new Map();
  let abstractExplanationDatabase;
  function loadAbstractExplanations() {
    if (!abstractExplanationDatabase) {
      abstractExplanationDatabase = fetch("abstract-explanations.json")
        .then(response => response.ok ? response.json() : {})
        .catch(() => ({}));
    }
    return abstractExplanationDatabase;
  }
  let explanationDatabase;
  function explanationStore() {
    if (explanationDatabase) return explanationDatabase;
    explanationDatabase = new Promise(resolve => {
      if (!window.indexedDB) return resolve(null);
      const request = indexedDB.open("cet150-explanation-cache-v2", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("items");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
    return explanationDatabase;
  }
  async function readStoredExplanation(id) {
    const db = await explanationStore();
    if (!db) return "";
    return new Promise(resolve => {
      try {
        const request = db.transaction("items", "readonly").objectStore("items").get(id);
        request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : "");
        request.onerror = () => resolve("");
      } catch { resolve(""); }
    });
  }
  async function storeExplanation(id, text) {
    const db = await explanationStore();
    if (!db) return;
    try { db.transaction("items", "readwrite").objectStore("items").put(text, id); } catch {}
  }
  async function explainQuestion(btn) {
    const id = btn.dataset.question;
    const q = view === "practice"
      ? practiceList.find(item => item.id === id)
      : view === "revision"
        ? activeItem?.q
        : view === "exam" && review
          ? questions[idx]
          : null;
    if (!q || q.id !== id) return;
    const box = btn.parentElement.querySelector(".explanation-output");
    if (q.s === "AR") {
      btn.disabled = true;
      btn.textContent = "Loading explanation…";
      box.textContent = "Loading explanation…";
      try {
        const database = await loadAbstractExplanations();
        const entry = database.questions?.[id];
        if (!entry?.explanation) {
          box.textContent = "No static explanation is available for this question.";
        } else {
          box.innerHTML = explanationMarkup(entry.explanation, q);
        }
      } catch {
        box.textContent = "Could not load the static explanations. Refresh and try again.";
      } finally {
        btn.disabled = false;
        btn.textContent = "Show explanation";
      }
      return;
    }
    const cached = explanationCache.get(id);
    if (cached) {
      box.innerHTML = explanationMarkup(cached, q);
      return;
    }
    const saved = savedExplanation(q);
    if (saved) {
      explanationCache.set(id, saved);
      box.innerHTML = explanationMarkup(saved, q);
      return;
    }
    const persisted = await readStoredExplanation(id);
    if (persisted && explanationComplete(persisted, q)) {
      explanationCache.set(id, persisted);
      box.innerHTML = explanationMarkup(persisted, q);
      return;
    }
    btn.disabled = true;
    btn.textContent = "Showing explanation…";
    box.textContent = "Showing explanation…";
    try {
      if (location.protocol === "file:") throw new Error("Open the app through its server.");
      const options = Object.entries(q.choiceTexts || {}).map(([letter, value]) => `${letter}: ${value}`).join("\n");
      const tables = [q.table, ...(q.tables || []), ...(q.extraTables || [])].filter(Boolean);
      const data = tables.length ? JSON.stringify(tables) : "None";
      const figures = await explanationFigureImages(q);
      const figureNotes = figures.length
        ? `Visuals attached in this order: ${figures.map((item, i) => `${i + 1} = ${item.label}`).join("; ")}. Inspect the actual shapes and compare their rotation, position, count, shading, and relationships. Do not say the figures are missing when images are attached.`
        : q.s === "AR" ? "No figure image could be attached. If the visual data is not present in the text, state briefly that the diagram is unavailable; do not invent a pattern." : "";
      const prompt = `Write a clear explanation for THIS question only. Treat the question and context as the only facts. Do not import another problem or introduce values that are not given or derived. Verify every object and number against the question. If the keyed choice cannot be derived, say the key or question appears inconsistent; never fabricate a solution. For quantitative questions, use exactly one section called "Quick trick:". Put the complete answer in that section: explain the fastest reliable method, then include the necessary formula, substitutions, intermediate calculations on separate lines, and final result. If no shortcut exists, say so briefly and show the full calculation under Quick trick. Do not create a separate "Full solution" section or another answer panel. Use readable notation such as x², vₐ, fractions, ×, ÷, π and ≈; do not write raw LaTeX commands or flatten equations. Use a concise Markdown table when it clarifies a comparison. For verbal, logical, and abstract reasoning, keep the explanation short: at most 3 concise sentences before the choices, then one short bullet per option. For abstract patterns, use the attached visual figures, state the visible change rule (rotation, count, position, shading, or shape relationship), and briefly show how the rule selects the answer. Never infer that figures are missing if attached. Avoid long introductions and repeated reasoning. Then add "Why each option:" and one separate bullet for EVERY choice: "- Option A: ..." through the last option. Flag faulty keys. Do not mention sources or datasets.\n\nQuestion: ${q.prompt || ""}\nContext: ${q.contextText || ""}\nData: ${data}\n${figureNotes}\nOptions:\n${options}\nCorrect option: ${answer(q) || "Unavailable"} ${q.choiceTexts?.[answer(q)] || ""}`;
      const response = await requestCoach(JSON.stringify({prompt, model: "qwen/qwen3.8-27b", mode: "explanation", images: figures}), box);
      if (response.status === 429) {
        const wait = Math.max(1, response.seconds || 60);
        box.textContent = `Explanations are busy right now. Try again in about ${wait} seconds.`;
        return;
      }
      if (response.ok && response.text) {
        const explanation = briefExplanation(response.text);
        if (explanation && explanationComplete(explanation, q)) {
          explanationCache.set(id, explanation);
          await storeExplanation(id, explanation);
          box.innerHTML = explanationMarkup(explanation, q);
        } else {
          box.textContent = "The explanation didn’t finish all the options. Tap Show explanation to retry.";
        }
      } else {
        box.textContent = "Explanation service is unavailable right now. Tap Show explanation to retry.";
      }
    } catch (error) {
      box.textContent = location.protocol === "file:"
        ? "Open the app through its server to generate an explanation."
        : "Couldn’t generate an explanation. Tap Show explanation to retry.";
    } finally {
      btn.disabled = false;
      btn.textContent = "Show explanation";
    }
  }

  const reports = new Map(), queues = new Map(), deadlines = new Map();

  function coachDeadline(key) {
    let until = deadlines.get(key) || 0;
    try { until = Math.max(until, Number(localStorage.getItem(key)) || 0); } catch {}
    return until;
  }

  function deferCoach(key, seconds) {
    const until = Math.max(coachDeadline(key), Date.now() + seconds * 1000);
    deadlines.set(key, until);
    try { localStorage.setItem(key, String(until)); } catch {}
  }

  async function sendCoach(body, key, box) {
    for (let attempt = 0; attempt < 2; attempt++) {
      while (true) {
        const wait = coachDeadline(key) - Date.now();
        if (wait <= 0) break;
        if (wait > 60000) return {status:429, seconds:Math.ceil(wait / 1000)};
        if (!box.isConnected) return {};
        box.textContent = "Providing explanation…";
        await new Promise(resolve => setTimeout(resolve, Math.min(1000, wait)));
      }
      if (!box.isConnected) return {};
      box.textContent = "Providing explanation…";
      deferCoach(key, 3);
      const response = await cet.authorized("/api/coach", {
        method:"POST", redirect:"error", signal:AbortSignal.timeout(60000),
        headers:{"Content-Type":"application/json"}, body
      });
      const text = await response.text();
      const delay = Number(response.headers.get("X-Coach-Wait"));
      if (delay > 0) deferCoach(key, delay);
      if (response.status !== 429) return {status:response.status, ok:response.ok, text};
      const seconds = Math.max(1, Math.ceil(Number(response.headers.get("Retry-After") || text) || 60));
      deferCoach(key, seconds);
      if (attempt || seconds > 60) return {status:429, seconds};
    }
  }

  function requestCoach(body, box) {
    if (reports.has(body)) return reports.get(body);
    const key = "cet-coach-v1:" + (JSON.parse(body).model || "qwen/qwen3.8-27b");
    const run = () => sendCoach(body, key, box);
    const job = (queues.get(key) || Promise.resolve()).then(async () => {
      box.textContent = "Queued for explanation…";
      if (!navigator.locks) return run();
      return navigator.locks.request(key, run);
    });
    reports.set(body, job);
    queues.set(key, job.then(result => {
      if (!result.ok || !result.text) reports.delete(body);
      if (reports.size > 50) reports.delete(reports.keys().next().value);
    }, () => reports.delete(body)));
    return job;
  }

  async function runAI(btn) {
    if(!student.premium){notify("AI coaching is available with Premium.");return;}
    const box = document.querySelector("#ai-coaching");
    if(location.protocol==="file:"){
      box.textContent="Start node server.mjs and open http://127.0.0.1:8080 for AI analysis.";
      return;
    }
    const picker = document.querySelector("#coach-model");
    if (picker) picker.disabled = true;
    btn.disabled = true;
    box.textContent = "Analysing your test…";
    try {
      const prompt = await coachingPrompt();
      if (!box.isConnected) return;
      const response = await requestCoach(JSON.stringify({prompt, model: picker?.value}), box);
      if (!response.ok) {
        box.textContent =
          {
            404: "Analysis endpoint missing. Deploy /api/coach with the app.",
            503: "Configure GROQ_API_KEY on the server or in Vercel and redeploy.",
            401: "Key rejected. Check your Groq key.",
            429: "Groq request paused. Try again at " + new Date(Date.now() + response.seconds * 1000).toLocaleString() + ".",
            413: "Mock too large. Try a shorter question or prompt.",
          }[response.status] ||
          "Groq request failed (" + response.status + "). Please retry.";
        return;
      }
      const report = response.text;
      box.innerHTML = report ? formatAnalysis(report) : "No report returned.";
    } catch {
      box.textContent = "Could not reach Groq. Check your connection and try again.";
    } finally {
      if (picker) picker.disabled = false;
      btn.disabled = false;
    }
  }
  function download(name, body) {
    let blob = new Blob([JSON.stringify(body, null, 2)], {
        type: "application/json",
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  app.addEventListener(
    "error",
    (e) => {
      if (e.target.tagName === "IMG") {
        e.target.alt =
          "Question figure could not load. Save and resume to retry.";
      }
    },
    true,
  );
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || btn.disabled) return;
    let a = btn.dataset.action,
      id = sectionalTests[btn.dataset.id]?.id ?? Number(btn.dataset.id);
    try {
      switch (a) {
        case "account": setView("account");break;
        case "logout": await cet.logout();break;
        case "refresh-account": if(await cet.flush())location.reload();break;
        case "access":
          if(confirm("Change premium access for this student?")){
            btn.disabled=true;
            try{await loadAdmin({userId:btn.dataset.user,enabled:btn.dataset.enable==="true"});}
            finally{btn.disabled=false;}
          }
          break;
        case "checkout":
          await checkout();
          break;
        case "rename": {
          const name = window.prompt("Display name", store.displayName || student.email.split("@")[0]);
          if(name?.trim()) { store.displayName=name.trim().slice(0,18); save(); render(); }
          break;
        }
        case "subject":
          subject=btn.dataset.section;
          filter="all";
          setView("sectionals");
          break;
        case "retry":
          if(feedback || !activeItem) break;
          feedback=btn.dataset.option;
          store.retries[activeItem.key]={last:Date.now(),done:feedback===answer(activeItem.q)};
          save();
          renderRevision();
          app.querySelector(".revision h3")?.scrollIntoView({block:"center"});
          break;
        case "repeat":
          for(const item of mistakes()) {
            if(revisionSection==="all" || item.q.s===revisionSection) delete store.retries[item.key];
          }
          save();
          feedback=null;
          setView("revision");
          break;
        case "revision-section":
        case "next-retry":
          if(btn.dataset.section) revisionSection=btn.dataset.section;
          feedback=null;
          setView("revision");
          break;
        case "switch-layout":
          store.mode = attempt(current).mode = modeNow() === "classic" ? "modern" : "classic";
          renderExam();
          break;
        case "prefer":
          store.mode = btn.dataset.mode;
          save();
          render();
          break;
        case "return-fullscreen":
          btn.disabled = true;
          await launch(current);
          if (document.fullscreenElement) closeDialog();
          else {
            btn.disabled = false;
            modal.querySelector("[role=alert]").textContent =
              "Allow fullscreen in your browser and try again.";
          }
          break;
        case "home":
          closeDialog();
          ++loadToken;
          setView("dashboard");
          break;
        case "nav":
          feedback=null;
          if(btn.dataset.view==="revision") revisionSection="all";
          ++loadToken;
          filter="all";
          setView(btn.dataset.view);
          break;
        case "leaderboard-refresh":
          await renderLeaderboard();
          break;
        case "filter":
          filter = btn.dataset.filter;
          render();
          break;
        case "practice-section":
          practiceSection = btn.dataset.section;
          practiceIdx = 0;
          await renderPractice();
          break;
        case "practice-go":
          practiceIdx = Number(btn.dataset.idx);
          await renderPractice();
          window.scrollTo(0, 0);
          break;
        case "practice-next-unanswered": {
          const list = practiceList.filter(
            (q) => practiceSection === "all" || q.s === practiceSection,
          );
          let next = list.findIndex(
            (q, i) => i > practiceIdx && !store.practiceAnswers?.[q.id],
          );
          if (next < 0)
            next = list.findIndex((q) => !store.practiceAnswers?.[q.id]);
          if (next < 0) {
            notify("All questions in this section are answered.");
            break;
          }
          practiceIdx = next;
          await renderPractice();
          window.scrollTo(0, 0);
          break;
        }
        case "practice-choose": {
          const list = practiceList.filter(
              (q) => practiceSection === "all" || q.s === practiceSection,
            ),
            q = list[practiceIdx];
          if (q && !store.practiceAnswers[q.id]) {
            store.practiceAnswers[q.id] = btn.dataset.option;
            save();
            await renderPractice();
          }
          break;
        }
        case "start":
          startDialog(id);
          break;
        case "confirm-start":
          begin(id);
          break;
        case "resume":
          launch(id);
          break;
        case "cancel-start":
          closeDialog();
          exitFs();
          break;

        case "close":
          closeDialog();
          break;
        case "leave":
          pauseMock();
          break;
        case "choose":
          if (!review) {
            attempt(current).answers[questions[idx].id] = btn.dataset.option;
            save();
            renderExam();
          }
          break;
        case "flag-next":
          if (!review) {
            const at = attempt(current);
            at.flags[questions[idx].id] = true;
            save();
            if (idx < questions.length - 1) go(idx + 1);
            else renderExam();
          }
          break;
        case "flag":
          if (!review) {
            const x = attempt(current),
              q = questions[idx];
            x.flags[q.id] = !x.flags[q.id];
            save();
            renderExam();
          }
          break;
        case "clear":
          if (!review) {
            delete attempt(current).answers[questions[idx].id];
            save();
            renderExam();
          }
          break;
        case "go":
          go(Number(btn.dataset.idx));
          break;
        case "section":
          go(questions.findIndex((q) => q.s === btn.dataset.section));
          break;
        case "submit": {
          const c = counts(attempt(current));
          openDialog(
            "<h2>Submit this test?</h2><p>" +
              c.answered +
              " answered · " +
              (questions.length - c.answered) +
              " unanswered · " +
              c.flagged +
              ' marked. You cannot retake this paper after submission.</p><div class="btnrow"><button class="secondary" data-action="close">Keep working</button><button class="primary" data-action="confirm-submit">Submit now</button></div>',
          );
          break;
        }
        case "confirm-submit":
          finish();
          break;
        case "result":
          current = id;
          setView("result");
          break;
        case "review":
          launch(id, true, Number(btn.dataset.idx || 0));
          break;
        case "zoom":
          openDialog(
            '<img src="' +
              esc(btn.src) +
              '" alt="Enlarged question"><button class="secondary" data-action="close">Close</button>',
            true,
          );
          break;
        case "run-ai":
          await runAI(btn);
          break;
        case "explain":
          await explainQuestion(btn);
          break;
        case "export-result": {
          let qs = await data(id),
            at = attempt(id);
          download("CET150_mock_" + pad(id) + "_responses.json", {
            mock: id,
            started: at.started,
            finished: at.finished,
            answers: qs.map((q) => ({
              id: q.id,
              question: q.q,
              selected: at.answers[q.id] || null,
              key: answer(q),
            })),
          });
          break;
        }
      }
    } catch (err) {
      console.error(err);
      notify("An error occurred: " + err.message);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (
      view !== "exam" ||
      modal.open ||
      /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
    )
      return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(idx + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(idx - 1);
    } else if (
      !review &&
      questions[idx]?.options.includes(e.key.toUpperCase()) &&
      /^[a-e]$/i.test(e.key)
    ) {
      attempt(current).answers[questions[idx].id] = e.key.toUpperCase();
      save();
      renderExam();
    }
  });
  try {
    meta = papers.manifest;
    for (let [id, a] of Object.entries(store.attempts)) {
      if (unlocked(id) && !a.finished && !a.pausedAt && a.deadline <= Date.now()) {
        a.finished = a.deadline;
        a.auto = true;
      }
    }
    render();
  } catch (e) {
    app.innerHTML =
      '<div class="loading">The mocks could not load. Please refresh.</div>';
  }
})();
