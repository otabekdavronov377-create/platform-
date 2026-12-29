(function () {
  const V = "https://www.gstatic.com/firebasejs/10.12.2/";
  const h = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const $ = id => document.getElementById(id);
  const box = "p-4 mb-4 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2";
  const input = "w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let run = 0, recorder = null, stream = null, sets = [];

  async function db() {
    const { getApp } = await import(V + "firebase-app.js");
    const f = await import(V + "firebase-firestore.js");
    return { f, fs: f.getFirestore(getApp()) };
  }
  async function load() {
    const { f, fs } = await db();
    const snap = await f.getDocs(f.collection(fs, "pages"));
    sets = snap.docs.map(d => ({ ...d.data(), id: d.id })).filter(x => /^(speaking|writing)Test$/.test(x.section));
  }

  for (const [tab, label] of [["speaking", "🎙 Speaking"], ["wmock", "📝 Writing mock"]]) {
    const b = document.createElement("button");
    b.className = "tab-btn px-4 py-2 rounded-lg bg-slate-800 text-sm font-medium";
    b.dataset.tab = tab; b.textContent = label; b.onclick = () => showTab(tab);
    $("main-nav").insertBefore(b, $("admin-tab-btn"));
  }
  let clock = null;
  const NAMES = { "11": "Part 1.1", "12": "Part 1.2", "2": "Part 2", "3": "Part 3" };
  // Writing: Part 1 (1.1 + 1.2) = 30 daqiqa, Part 2 = 30 daqiqa
  const WGROUPS = [{ name: "Part 1 (1.1 va 1.2)", parts: ["11", "12"], min: 30 }, { name: "Part 2", parts: ["2"], min: 30 }];
  let busy = false;
  const setBusy = on => { busy = on; quizActive = on; };
  async function save(data) {
    const { f, fs } = await db();
    await f.addDoc(f.collection(fs, "answers"), { ...data, date: new Date().toLocaleString("uz-UZ"), createdAt: Date.now() });
  }
  function stopAll() {
    run++;
    if (busy) setBusy(false);
    clearInterval(clock);
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach(t => t.stop());
  }

  const oldShow = showTab, oldAdmin = renderAdmin;
  showTab = tab => {
    if (busy) { quizViolations++; return alert("Test paytida boshqa bo'limga o'tib bo'lmaydi!"); }
    stopAll();
    oldShow(tab);
    if (tab === "speaking" && !quizActive) menu("speaking");
    if (tab === "wmock" && !quizActive) menu("writing");
  };

  async function menu(kind) {
    const el = $("content");
    el.innerHTML = "Yuklanmoqda...";
    const my = run;
    try { await load(); } catch (e) { el.textContent = "Yuklanmadi: " + e.code; return; }
    if (my !== run) return;
    el.innerHTML = `<h2 class="text-xl font-bold mb-2">${kind === "speaking" ? "🎙 Speaking" : "📝 Writing"} testlari</h2>
      <p class="text-xs text-slate-400 mb-3">Javobingiz o'qituvchiga va Google AI'ga yuboriladi. Shaxsiy ma'lumot aytmang. Daraja taxminiy. Test tugaguncha sahifadan chiqmang.</p>`
      + (sets.map((s, i) => s.section !== kind + "Test" ? "" : `<button data-i="${i}" class="block w-full text-left p-4 mb-2 rounded-xl bg-slate-800">${h(s.title)} →</button>`).join("") || "Hali test qo'shilmagan.");
    el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => choose(sets[b.dataset.i]));
  }

  function choose(set) {
    if (set.code && prompt("Test kodini kiriting:")?.trim().toUpperCase() !== set.code) return alert("Kod noto'g'ri.");
    const writing = set.section === "writingTest";
    const has = writing ? { "11": set.w11, "12": set.w12, "2": set.w2 }
      : { "11": set.p11?.length, "12": set.p12?.length, "2": set.p2, "3": set.p3 };
    const parts = Object.keys(has).filter(k => has[k]);
    const groups = WGROUPS.map(g => ({ ...g, parts: g.parts.filter(k => parts.includes(k)) })).filter(g => g.parts.length);
    const options = [["all", "To'liq mock"], ...(writing ? groups.map((g, i) => [String(i), `${g.name} · ${g.min} daqiqa`]) : parts.map(k => [k, NAMES[k]]))];
    $("content").innerHTML = `<h2 class="text-xl font-bold mb-3">${h(set.title)}</h2>`
      + options.map(([k, n]) => `<button data-p="${k}" class="block w-full p-3 mb-2 rounded-xl bg-blue-600">${n}</button>`).join("");
    $("content").querySelectorAll("[data-p]").forEach(b => b.onclick = () => {
      const p = b.dataset.p;
      quizViolations = 0;
      if (writing) write(set, p === "all" ? groups : [groups[p]]);
      else start(set, p === "all" ? parts : [p]);
    });
  }

  function steps(s) {
    const list = [];
    (s.p11 || []).forEach((q, i) => list.push({ key: "11", part: `Part 1.1 (${i + 1})`, q, prep: 5, talk: 30 }));
    (s.p12 || []).forEach((q, i) => list.push({ key: "12", part: `Part 1.2 (${i + 1})`, q, prep: 10, talk: i ? 30 : 45, images: s.img12 }));
    if (s.p2) list.push({ key: "2", part: "Part 2", q: s.p2, prep: 60, talk: 120, images: s.img2 });
    if (s.p3) list.push({ key: "3", part: "Part 3", q: s.p3, prep: 60, talk: 120, images: s.img3 });
    return list;
  }

  // Soniyalar soat bo'yicha hisoblanadi (sekinlashib qolmaydi)
  async function countdown(label, seconds, my, stop) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const left = end - Date.now();
      if (left <= 0 || my !== run || stop?.()) return;
      $("sp-time").textContent = `${label}: ${Math.ceil(left / 1000)} s`;
      await sleep(Math.min(100, left));
    }
  }
  async function beep() {
    try {
      const c = new AudioContext(), o = c.createOscillator();
      o.frequency.value = 880; o.connect(c.destination); o.start(); o.stop(c.currentTime + 0.25);
      await sleep(350); c.close();
    } catch (e) { console.warn(e); }
  }
  function upload(user, set, a) {
    const r = new FileReader();
    r.onload = () => save({ type: "speaking", name: user.name, code: user.code, test: set.title, part: a.part, q: a.q, audio: r.result })
      .catch(e => alert(a.part + " o'qituvchiga yuborilmadi: " + e.code));
    r.readAsDataURL(a.blob);
  }

  async function start(set, chosen) {
    stopAll();
    const my = run;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return alert("Mikrofonga ruxsat bering. Telegram ichida bo'lsa, Chrome yoki Safari'da oching."); }
    const answers = [], user = currentUser;
    setBusy(true);
    for (const step of steps(set).filter(x => chosen.includes(x.key))) {
      if (my !== run) return;
      $("content").innerHTML = `
        <div class="text-sm text-blue-300 font-semibold">${step.part}</div>
        <p class="text-lg whitespace-pre-line my-3">${h(step.q)}</p>
        <div class="flex flex-wrap gap-2 mb-3">${(step.images || []).map(src => `<img src="${h(src)}" class="max-h-72 rounded-xl flex-1 object-contain">`).join("")}</div>
        <div id="sp-time" class="text-3xl font-bold text-amber-300"></div>
        <button id="sp-done" class="hidden mt-3 px-4 py-2 rounded-lg bg-slate-700 text-sm">Javobim tugadi</button>
        <button id="sp-exit" class="mt-3 ml-2 px-4 py-2 rounded-lg bg-red-600/70 text-sm">Testni to'xtatish</button>`;
      $("sp-exit").onclick = () => { if (confirm("To'xtatilsinmi?")) { stopAll(); menu("speaking"); } };
      await countdown("Tayyorlaning", step.prep, my);
      if (my !== run) return;
      await beep();
      if (my !== run) return;
      const chunks = [];
      let done = false;
      recorder = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      recorder.ondataavailable = e => chunks.push(e.data);
      const stopped = new Promise(r => recorder.onstop = r);
      recorder.start();
      $("sp-done").classList.remove("hidden");
      $("sp-done").onclick = () => done = true;
      await countdown("🔴 Gapiring", step.talk, my, () => done);
      if (my !== run) return;
      recorder.stop();
      await stopped;
      answers.push({ ...step, blob: new Blob(chunks, { type: recorder.mimeType }) });
      if (!user.isAdmin) upload(user, set, answers[answers.length - 1]); // har javob darhol yuboriladi
    }
    stream.getTracks().forEach(t => t.stop());
    setBusy(false);
    results(set, answers, my);
  }

  // 12 kHz mono WAV: 2 daqiqalik javob ham server limitiga sig'adi
  async function toBase64Wav(blob, max) {
    const ctx = new AudioContext();
    const src = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close();
    const off = new OfflineAudioContext(1, Math.ceil(Math.min(src.duration, max) * 12000), 12000);
    const node = off.createBufferSource();
    node.buffer = src;
    node.connect(off.destination);
    node.start();
    const data = (await off.startRendering()).getChannelData(0);
    const v = new DataView(new ArrayBuffer(44 + data.length * 2));
    const text = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); text(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 12000, true); v.setUint32(28, 24000, true); v.setUint16(32, 2, true);
    v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, data.length * 2, true);
    data.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return new Promise(ok => {
      const r = new FileReader();
      r.onload = () => ok(r.result.split(",")[1]);
      r.readAsDataURL(new Blob([v]));
    });
  }

  function results(set, answers, my) {
    const user = currentUser;
    let sent = false;
    $("content").innerHTML = `<h2 class="text-xl font-bold mb-3">Natijalar</h2>` + answers.map((a, i) => `
      <div class="${box}"><b>${a.part}</b><audio controls class="w-full" src="${URL.createObjectURL(a.blob)}"></audio><div id="sp-r${i}" class="text-sm">Navbatda...</div></div>`).join("");
    async function grade(i) {
      const a = answers[i], out = $("sp-r" + i);
      if (!out) return;
      out.textContent = "AI tekshirmoqda...";
      try {
        const res = await fetch("/api/grade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio: await toBase64Wav(a.blob, a.talk), question: `${a.part}: ${a.q}` })
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error);
        a.level = d.level;
        out.innerHTML = `<div class="text-lg font-bold text-amber-300">Taxminiy daraja: ${h(d.level)}</div>
          <p><b>Siz aytdingiz:</b> ${h(d.transcript)}</p>
          ${(d.mistakes || []).map(m => `<p><s>${h(m.said)}</s> → <b class="text-emerald-300">${h(m.better)}</b>: ${h(m.why)}</p>`).join("")}
          <p><b>Yaxshilangan variant:</b> ${h(d.improved)}</p>
          <p><b>Ravonlik:</b> ${h(d.fluency)}</p><p><b>Talaffuz:</b> ${h(d.pronunciation)}</p><p><b>Maslahat:</b> ${h(d.advice)}</p>`;
      } catch (e) {
        out.innerHTML = `Xato: ${h(e.message)} <button class="underline">Qayta urinish</button>`;
        out.querySelector("button").onclick = async () => { await grade(i); finish(); };
      }
    }
    function finish() {
      if (sent || my !== run || user.isAdmin || answers.some(a => !a.level) || typeof submitResult !== "function") return;
      sent = true;
      submitResult({ name: user.name, code: user.code, score: 0, total: 0, violations: quizViolations,
        title: `Speaking ${set.title}: ${answers.map(a => a.level).join(", ")}`.slice(0, 200), date: new Date().toLocaleString("uz-UZ") });
    }
    (async () => {
      for (let i = 0; i < answers.length && my === run; i++) await grade(i);
      finish();
    })();
  }

  function write(set, groups) {
    stopAll();
    const my = run, user = currentUser, task = { "11": set.w11, "12": set.w12, "2": set.w2 };
    const all = groups.flatMap(g => g.parts), texts = {};
    const draft = "edu_wmock_" + set.id + "_" + user.code + "_" + user.name;
    let index = 0, end = 0;
    try {
      const old = JSON.parse(localStorage.getItem(draft));
      if (old && old.all === all.join()) { index = old.index; end = old.end; Object.assign(texts, old.texts); }
    } catch (e) { console.warn(e); }
    const keep = () => localStorage.setItem(draft, JSON.stringify({ all: all.join(), index, end, texts }));
    const count = t => (t.trim().match(/\S+/g) || []).length;
    setBusy(true);

    function show() {
      const g = groups[index], last = index === groups.length - 1;
      if (!end) end = Date.now() + g.min * 60000;
      keep();
      $("content").innerHTML = `<div class="flex justify-between items-center mb-3"><b>${g.name}</b><span id="w-time" class="text-2xl font-bold text-amber-300"></span></div>`
        + g.parts.map(k => `<div class="${box}"><b>${NAMES[k]}</b><p class="whitespace-pre-line">${h(task[k])}</p>
          <textarea id="wa-${k}" rows="${k === "2" ? 14 : 8}" maxlength="4000" spellcheck="false" class="${input}">${h(texts[k] || "")}</textarea>
          <div id="wc-${k}" class="text-xs text-slate-400">${count(texts[k] || "")} so'z</div></div>`).join("")
        + `<button id="w-end" class="px-4 py-2 rounded-lg bg-emerald-600 font-semibold">${last ? "Topshirish" : "Part 1 ni topshirib, Part 2 ga o'tish"}</button>`;
      g.parts.forEach(k => $("wa-" + k).oninput = e => { texts[k] = e.target.value; $("wc-" + k).textContent = count(texts[k]) + " so'z"; keep(); });
      $("w-end").onclick = () => confirm("Topshirasizmi? Bu qismga qaytib bo'lmaydi.") && next();
      clearInterval(clock);
      const tick = () => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        $("w-time").textContent = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
        if (!left) next();
      };
      clock = setInterval(tick, 250);
      tick();
    }
    function next() {
      clearInterval(clock);
      if (my !== run) return;
      if (index < groups.length - 1) { index++; end = 0; show(); } else submit();
    }
    async function submit() {
      localStorage.removeItem(draft);
      setBusy(false);
      $("content").innerHTML = `<h2 class="text-xl font-bold mb-3">Topshirildi ✅</h2>` + all.map(k => `
        <div class="${box}"><b>${NAMES[k]}</b><p class="whitespace-pre-line text-sm">${h(texts[k] || "(javob yozilmagan)")}</p><div id="wr-${k}" class="text-sm space-y-2">Navbatda...</div></div>`).join("");
      const violations = quizViolations, outs = Object.fromEntries(all.map(k => [k, $("wr-" + k)]));
      // avval hamma javob o'qituvchiga saqlanadi, keyin AI tekshiradi
      if (!user.isAdmin) await Promise.all(all.map(k => save({ type: "writing", name: user.name, code: user.code, test: set.title, part: NAMES[k], q: task[k], text: (texts[k] || "").trim() })
        .catch(e => alert("O'qituvchiga yuborilmadi: " + e.code))));
      const levels = [];
      for (const k of all) {
        const text = (texts[k] || "").trim(), out = outs[k];
        if (!text) { out.textContent = ""; continue; }
        out.textContent = "AI tekshirmoqda...";
        try {
          const res = await fetch("/api/write", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: task[k], text }) });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error);
          levels.push(d.level);
          out.innerHTML = `<div class="font-bold text-amber-300">Taxminiy daraja: ${h(d.level)}</div>
            ${(d.mistakes || []).map(m => `<p><s>${h(m.said)}</s> → <b class="text-emerald-300">${h(m.better)}</b>: ${h(m.why)}</p>`).join("")}
            <p class="whitespace-pre-line"><b>Yaxshilangan variant:</b> ${h(d.improved)}</p>
            <h4 class="font-bold text-blue-300">📘 Grammatika</h4>${(d.grammar || []).map(g => `<p><b>${h(g.rule)}</b>: ${h(g.explanation)}<br><i>${h(g.example)}</i></p>`).join("")}
            <h4 class="font-bold text-emerald-300">📚 Lug'at</h4>${(d.vocabulary || []).map(v => `<p><b>${h(v.word)}</b>: ${h(v.meaning)}<br><i>${h(v.example)}</i></p>`).join("")}<p><b>Maslahat:</b> ${h(d.advice)}</p>`;
        } catch (e) { out.textContent = "Xato: " + e.message; }
      }
      if (!user.isAdmin && typeof submitResult === "function") submitResult({ name: user.name, code: user.code, score: 0, total: 0, violations,
        title: `Writing ${set.title}: ${levels.join(", ")}`.slice(0, 200), date: new Date().toLocaleString("uz-UZ") });
    }
    show();
  }

  // Rasmni kichraytirish (Firestore hujjati 1 MB dan oshmasin)
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * k; c.height = img.height * k;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  }
  const images = id => Promise.all([...$(id).files].slice(0, 2).map(shrink));

  renderAdmin = el => {
    oldAdmin(el);
    const area = (id, label) => `<label class="block text-xs text-slate-400">${label}</label><textarea id="${id}" rows="3" class="${input}"></textarea>`;
    const pic = (id, label) => `<label class="block text-xs text-slate-400">${label}</label><input id="${id}" type="file" accept="image/*" multiple class="text-sm">`;
    el.insertAdjacentHTML("afterbegin", `<div class="${box}"><h3 class="font-semibold">🎙 Yangi Speaking test</h3>
      <input id="s-title" placeholder="Test nomi (Mock 1)" class="${input}">
      <input id="s-code" placeholder="Test kodi (bo'sh bo'lsa hammaga ochiq)" class="${input}">
      ${area("s-11", "Part 1.1: 3 ta savol, har biri alohida qatorda")}
      ${pic("s-img12", "Part 1.2 rasm (1 yoki 2 ta)")}
      ${area("s-12", "Part 1.2: 3 ta savol, har biri alohida qatorda")}
      ${area("s-2", "Part 2 topshirig'i")}${pic("s-img2", "Part 2 rasm (ixtiyoriy)")}
      ${area("s-3", "Part 3 topshirig'i")}${pic("s-img3", "Part 3 rasm (ixtiyoriy)")}
      <button id="s-save" class="px-4 py-2 rounded-lg bg-blue-600 text-sm">Speaking testni saqlash</button></div>
      <div class="${box}"><h3 class="font-semibold">📝 Yangi Writing test</h3>
      <input id="t-title" placeholder="Test nomi" class="${input}"><input id="t-code" placeholder="Test kodi (ixtiyoriy)" class="${input}">
      ${area("t-11", "Part 1.1 topshirig'i")}${area("t-12", "Part 1.2 topshirig'i")}${area("t-2", "Part 2 topshirig'i")}
      <button id="t-save" class="px-4 py-2 rounded-lg bg-blue-600 text-sm">Writing testni saqlash</button></div>
      <div class="${box}"><h3 class="font-semibold">🎧 Topshirilgan ishlar</h3>
      <button id="a-load" class="px-4 py-2 rounded-lg bg-emerald-600 text-sm">Yuklash</button><div id="a-list"></div></div>`);
    $("t-save").onclick = async () => {
      const v = id => $(id).value.trim();
      const t = { section: "writingTest", title: v("t-title"), code: v("t-code").toUpperCase(), w11: v("t-11"), w12: v("t-12"), w2: v("t-2"), createdAt: Date.now() };
      if (!t.title || !(t.w11 || t.w12 || t.w2)) return alert("Nom va kamida bitta topshiriq kerak!");
      try {
        const { f, fs } = await db();
        await f.addDoc(f.collection(fs, "pages"), t);
        alert("Saqlandi ✅");
      } catch (e) { alert("Saqlanmadi: " + e.code); }
    };
    $("a-load").onclick = async () => {
      const list = $("a-list");
      list.textContent = "Yuklanmoqda...";
      try {
        const { f, fs } = await db();
        const snap = await f.getDocs(f.collection(fs, "answers"));
        const items = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.createdAt - a.createdAt);
        list.innerHTML = items.map(a => `<div class="py-2 border-t border-slate-700 text-sm">
          <b>${h(a.name)}</b> (${h(a.code)}) · ${h(a.test)} · ${h(a.part)} · ${h(a.date)} <button data-x="${h(a.id)}" class="text-red-400">O'chirish</button>
          <p class="text-slate-400 whitespace-pre-line">${h(a.q)}</p>
          ${/^data:(audio|video)\//.test(a.audio) ? `<audio controls class="w-full" src="${h(a.audio)}"></audio>` : `<p class="whitespace-pre-line">${h(a.text)}</p>`}</div>`).join("") || "Hali ish yo'q.";
        list.querySelectorAll("[data-x]").forEach(b => b.onclick = async () => {
          if (!confirm("O'chirilsinmi?")) return;
          await f.deleteDoc(f.doc(fs, "answers", b.dataset.x));
          b.parentElement.remove();
        });
      } catch (e) { list.textContent = "O'qib bo'lmadi: " + e.code; }
    };
    $("s-save").onclick = async () => {
      const lines = id => $(id).value.split("\n").map(x => x.trim()).filter(Boolean);
      const t = { section: "speakingTest", title: $("s-title").value.trim(), code: $("s-code").value.trim().toUpperCase(), p11: lines("s-11"), p12: lines("s-12"),
        p2: $("s-2").value.trim(), p3: $("s-3").value.trim(), createdAt: Date.now() };
      if (!t.title || !(t.p11.length || t.p12.length || t.p2 || t.p3) || (t.p12.length && !$("s-img12").files.length)) return alert("Nom va kamida bitta qism kerak. Part 1.2 uchun rasm shart!");
      try {
        Object.assign(t, { img12: await images("s-img12"), img2: await images("s-img2"), img3: await images("s-img3") });
        const { f, fs } = await db();
        await f.addDoc(f.collection(fs, "pages"), t);
        alert("Saqlandi ✅");
        ["s-title", "s-code", "s-11", "s-12", "s-2", "s-3", "s-img12", "s-img2", "s-img3"].forEach(id => $(id).value = "");
      } catch (e) { alert("Saqlanmadi: " + (e.code || e.message)); }
    };
  };
})();