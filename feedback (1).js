(function () {
  const V = "https://www.gstatic.com/firebasejs/10.12.2/";
  const h = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const $ = id => document.getElementById(id);
  const box = "p-4 mb-4 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2";
  const input = "w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm";
  const button = "px-4 py-2 rounded-lg bg-blue-600 text-sm font-semibold";
  const key = (name, code) => encodeURIComponent(code.trim().toUpperCase() + "|" + name.trim().toLowerCase());

  async function db() {
    const { getApp } = await import(V + "firebase-app.js");
    const f = await import(V + "firebase-firestore.js");
    return { f, fs: f.getFirestore(getApp()) };
  }

  function addTab(tab, label) {
    const b = document.createElement("button");
    b.className = "tab-btn px-4 py-2 rounded-lg bg-slate-800 text-sm font-medium";
    b.dataset.tab = tab;
    b.textContent = label;
    b.onclick = () => showTab(tab);
    $("main-nav").insertBefore(b, $("admin-tab-btn"));
  }
  addTab("writing", "✏️ Yozish");
  addTab("fikr", "💬 Fikr");

  const oldShow = showTab, oldAdmin = renderAdmin;
  showTab = tab => {
    if (exam && quizActive) {
      if (tab !== "writing") { quizViolations++; alert("Writing paytida boshqa bo'limga o'tib bo'lmaydi!"); }
      return;
    }
    oldShow(tab);
    if (quizActive) return;
    if (tab === "writing") writing();
    if (tab === "fikr") fikr();
  };

  // ---------- Writing (Multilevel: Part 1 = 1.1 + 1.2, Part 2; har biri 30 daqiqa) ----------
  const MINUTES = 30;
  const PARTS = { 1: ["1.1", "1.2"], 2: ["2"] };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const stateKey = () => "edu_writing_" + key(currentUser.name, currentUser.code);
  const QUEUE = "edu_writing_queue_v1";
  const words = t => (t.trim().match(/\S+/g) || []).length;
  let exam = null, timer = null;

  async function getTasks() {
    try {
      const { f, fs } = await db();
      const snap = await f.getDoc(f.doc(fs, "platform", "writing_tasks"));
      return snap.exists() ? snap.data() : {};
    } catch (e) { console.error(e); return {}; }
  }
  async function flushQueue() {
    const left = [];
    for (const item of read(QUEUE, [])) {
      try { const { f, fs } = await db(); await f.addDoc(f.collection(fs, "writings"), item); }
      catch (e) { console.error(e); left.push(item); }
    }
    put(QUEUE, left);
    return !left.length;
  }

  async function writing() {
    $("content").innerHTML = "Yuklanmoqda...";
    const tasks = await getTasks();
    if (currentTab !== "writing") return;
    const saved = read(stateKey(), null);
    const card = (mode, title, info) => `<button data-mode="${mode}" class="block w-full text-left mt-3 p-4 rounded-xl bg-slate-800 border border-slate-700"><b>${title}</b><div class="text-xs text-slate-400">${info}</div></button>`;
    $("content").innerHTML = `<h2 class="text-xl font-bold">✏️ Writing</h2>
      <p class="text-xs text-slate-400">Vaqt boshlangach to'xtamaydi. Vaqt tugasa, ish o'zi topshiriladi. Matn Google AI'ga ham yuboriladi, shaxsiy ma'lumot yozmang.</p>` +
      (saved ? card("resume", "▶️ Boshlangan ishni davom ettirish", "Saqlangan matn va qolgan vaqt") :
        card("mock", "🎯 To'liq mock", "Part 1, keyin Part 2 · 60 daqiqa") +
        card("1", "Part 1 (1.1 va 1.2)", "30 daqiqa") + card("2", "Part 2", "30 daqiqa"));
    $("content").querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
      const mode = b.dataset.mode;
      if (mode === "resume") return runPart(saved);
      const queue = mode === "mock" ? ["1", "2"] : [mode];
      if (queue.some(p => PARTS[p].some(t => !tasks[t]))) return alert("O'qituvchi hali bu qismga topshiriq kiritmagan.");
      quizViolations = 0;
      runPart({ queue, tasks, texts: {}, end: Date.now() + MINUTES * 60000, violations: 0 });
    });
  }

  function runPart(state) {
    exam = state;
    quizViolations = exam.violations;
    quizActive = true;
    put(stateKey(), exam);
    const part = exam.queue[0];
    $("content").innerHTML = `
      <div class="flex justify-between items-center mb-3 sticky top-0 bg-slate-900 p-2 rounded-lg">
        <h2 class="text-xl font-bold">Writing · Part ${part}</h2>
        <span id="w-time" class="text-2xl font-bold text-amber-300"></span></div>
      ${PARTS[part].map(t => `<div class="${box}"><b>Task ${t}</b><p class="whitespace-pre-line text-sm">${h(exam.tasks[t])}</p>
        <textarea data-task="${t}" rows="${t === "2" ? 14 : 8}" maxlength="4000" spellcheck="false" class="${input}" placeholder="Javobingiz...">${h(exam.texts[t] || "")}</textarea>
        <div class="text-xs text-slate-400">So'zlar: <span id="wc-${t.replace(".", "")}">${words(exam.texts[t] || "")}</span></div></div>`).join("")}
      <button id="w-done" class="${button}">${exam.queue.length > 1 ? "Part 1 ni topshirib, Part 2 ga o'tish" : "Topshirish"}</button>`;
    $("content").querySelectorAll("[data-task]").forEach(a => a.oninput = () => {
      exam.texts[a.dataset.task] = a.value;
      $("wc-" + a.dataset.task.replace(".", "")).textContent = words(a.value);
      put(stateKey(), exam);
    });
    $("w-done").onclick = () => { if (confirm("Topshirasizmi? Keyin o'zgartirib bo'lmaydi.")) finishPart(false); };
    const tick = () => {
      const left = Math.max(0, Math.ceil((exam.end - Date.now()) / 1000));
      $("w-time").textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
      if (left <= 60) $("w-time").className = "text-2xl font-bold text-red-400";
      if (exam.violations !== quizViolations) { exam.violations = quizViolations; put(stateKey(), exam); }
      if (!left) finishPart(true);
    };
    clearInterval(timer);
    timer = setInterval(tick, 250);
    tick();
  }

  function finishPart(timeUp) {
    clearInterval(timer);
    const part = exam.queue.shift();
    const date = new Date().toLocaleString("uz-UZ");
    const items = PARTS[part].map(t => ({ name: currentUser.name.slice(0, 79), code: currentUser.code, task: t,
      prompt: exam.tasks[t], text: exam.texts[t] || "", words: words(exam.texts[t] || ""),
      violations: quizViolations, date, createdAt: Date.now() }));
    put(QUEUE, [...read(QUEUE, []), ...items]);
    exam.done = [...(exam.done || []), ...items];
    if (exam.queue.length) {
      flushQueue();
      exam.end = Date.now() + MINUTES * 60000;
      if (timeUp) alert("Part 1 vaqti tugadi. Part 2 boshlandi.");
      return runPart(exam);
    }
    localStorage.removeItem(stateKey());
    quizActive = false;
    showResult(exam.done, timeUp);
  }

  async function showResult(items, timeUp) {
    const user = currentUser;
    $("content").innerHTML = `<h2 class="text-xl font-bold mb-2">${timeUp ? "⏰ Vaqt tugadi" : "✅ Topshirildi"}</h2><p id="w-status" class="text-sm mb-3">Saqlanmoqda...</p><div id="w-out" class="space-y-3 text-sm"></div>`;
    const status = $("w-status"), out = $("w-out");
    status.textContent = (await flushQueue()) ? "Ishingiz o'qituvchiga yuborildi." : "Ish hali yuborilmadi. Internetni tekshiring, keyingi safar qayta yuboriladi.";
    for (const item of items) {
      const div = document.createElement("div");
      div.className = box;
      out.appendChild(div);
      let level = "";
      if (!item.text.trim()) div.textContent = `Task ${item.task}: javob yozilmagan.`;
      else {
        div.textContent = `Task ${item.task}: AI tekshirmoqda...`;
        try {
          const res = await fetch("/api/write", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ topic: item.prompt, text: item.text.trim() }) });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error);
          level = d.level;
          div.innerHTML = `<b class="text-amber-300">Task ${item.task} · taxminiy daraja: ${h(d.level)}</b>
            ${(d.mistakes || []).map(m => `<div class="p-2 rounded-lg bg-slate-900"><s>${h(m.said)}</s> → <b class="text-emerald-300">${h(m.better)}</b><br>${h(m.why)}</div>`).join("")}
            <p><b>Maslahat:</b> ${h(d.advice)}</p>`;
        } catch (e) { div.textContent = `Task ${item.task}: AI tekshira olmadi (${e.message}).`; }
      }
      if (!user.isAdmin) await submitResult({ name: user.name, code: user.code, score: 0, total: 0, violations: item.violations,
        title: `Writing ${item.task}${level ? " · " + level : ""} · ${item.words} so'z`, date: item.date });
    }
  }

  async function writingAdmin() {
    const tasks = await getTasks();
    if (!$("wt-save")) return;
    ["1.1", "1.2", "2"].forEach(t => $("wt-" + t).value = tasks[t] || "");
    $("wt-save").onclick = async () => {
      const data = Object.fromEntries(["1.1", "1.2", "2"].map(t => [t, $("wt-" + t).value.trim()]));
      try { const { f, fs } = await db(); await f.setDoc(f.doc(fs, "platform", "writing_tasks"), data); alert("Saqlandi ✅"); }
      catch (e) { alert("Saqlanmadi: " + e.code); }
    };
    const list = $("wr-list");
    try {
      const { f, fs } = await db();
      const snap = await f.getDocs(f.collection(fs, "writings"));
      const rows = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.createdAt - a.createdAt);
      list.innerHTML = rows.map(r => `<details class="py-2 border-t border-slate-700"><summary class="cursor-pointer"><b>${h(r.name)}</b> · Task ${h(r.task)} · ${Number(r.words)} so'z · ${h(r.date)}</summary>
        <p class="text-slate-400 whitespace-pre-line mt-2">${h(r.prompt)}</p><p class="whitespace-pre-line my-2">${h(r.text) || "(bo'sh)"}</p>
        <button data-del="${h(r.id)}" class="text-red-400">O'chirish</button></details>`).join("") || "Hali ish yo'q.";
      list.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
        if (!confirm("O'chirilsinmi?")) return;
        try { await f.deleteDoc(f.doc(fs, "writings", b.dataset.del)); b.closest("details").remove(); }
        catch (e) { alert("O'chirilmadi: " + e.code); }
      });
    } catch (e) { list.textContent = "O'qib bo'lmadi: " + e.code + ". Rules ni tekshiring."; }
  }

  async function fikr() {
    $("content").innerHTML = `
      <div class="${box}"><h3 class="font-semibold">👩‍🏫 O'qituvchi izohi</h3><p id="my-comment" class="whitespace-pre-line text-sm">Yuklanmoqda...</p></div>
      <div class="${box}"><h3 class="font-semibold">O'qituvchiga fikr yozing</h3>
        <textarea id="fb-text" rows="3" maxlength="1000" placeholder="Dars tushunarli bo'ldimi?" class="${input}"></textarea>
        <button id="fb-send" class="${button}">Yuborish</button></div>`;
    const user = currentUser, comment = $("my-comment");
    $("fb-send").onclick = async () => {
      const text = $("fb-text").value.trim();
      if (!text) return;
      try {
        const { f, fs } = await db();
        await f.addDoc(f.collection(fs, "feedback"), { name: user.name.slice(0, 79), text, date: new Date().toLocaleString("uz-UZ") });
        alert("Yuborildi ✅");
        if ($("fb-text")) $("fb-text").value = "";
      } catch (e) { alert("Yuborilmadi: " + e.code); }
    };
    try {
      const { f, fs } = await db();
      const snap = await f.getDoc(f.doc(fs, "comments", key(user.name, user.code)));
      comment.textContent = snap.exists() ? snap.data().text : "Hali izoh yo'q.";
    } catch (e) { comment.textContent = "Yuklanmadi: " + e.code; }
  }

  renderAdmin = el => {
    oldAdmin(el);
    el.insertAdjacentHTML("afterbegin", `
      <div class="${box}"><h3 class="font-semibold">✏️ Writing topshiriqlari</h3>
        ${["1.1", "1.2", "2"].map(t => `<textarea id="wt-${t}" rows="3" placeholder="Task ${t} sharti" class="${input}"></textarea>`).join("")}
        <button id="wt-save" class="${button}">Saqlash</button></div>
      <div class="${box}"><h3 class="font-semibold">📄 O'quvchilar yozgan ishlar</h3><div id="wr-list" class="text-sm">Yuklanmoqda...</div></div>
      <div class="${box}"><h3 class="font-semibold">👩‍🏫 O'quvchiga izoh</h3>
        <input id="c-name" placeholder="Ism-familiya (natijalar jadvalidagidek)" class="${input}" />
        <input id="c-code" placeholder="Kirish kodi" class="${input}" />
        <textarea id="c-text" rows="3" placeholder="Izoh" class="${input}"></textarea>
        <button id="c-save" class="${button}">Saqlash</button></div>
      <div class="${box}"><h3 class="font-semibold">💬 O'quvchilar fikrlari</h3><div id="fb-list" class="text-sm">Yuklanmoqda...</div></div>`);
    writingAdmin();
    const list = $("fb-list");
    $("c-save").onclick = async () => {
      const name = $("c-name").value, code = $("c-code").value, text = $("c-text").value.trim();
      if (!name.trim() || !code.trim() || !text) return alert("Uchala maydonni to'ldiring!");
      try {
        const { f, fs } = await db();
        await f.setDoc(f.doc(fs, "comments", key(name, code)), { text });
        alert("Saqlandi ✅");
      } catch (e) { alert("Saqlanmadi: " + e.code); }
    };
    (async () => {
      try {
        const { f, fs } = await db();
        const snap = await f.getDocs(f.collection(fs, "feedback"));
        list.innerHTML = snap.docs.map(d => d.data()).map(x =>
          `<div class="py-1 border-t border-slate-700"><b>${h(x.name)}</b> (${h(x.date)}): ${h(x.text)}</div>`).join("") || "Hali fikr yo'q.";
      } catch (e) { list.textContent = "O'qib bo'lmadi: " + e.code; }
    })();
  };
})();