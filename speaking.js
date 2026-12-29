(function () {
  const MAX_SECONDS = 60;
  const h = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const $ = id => document.getElementById(id);
  const questions = () => window.db.speaking || [];
  let recorder = null, timer = null, wav = null, question = "";

  const btn = document.createElement("button");
  btn.className = "tab-btn px-4 py-2 rounded-lg bg-slate-800 text-sm font-medium";
  btn.dataset.tab = "speaking";
  btn.textContent = "🎙 Speaking";
  btn.onclick = () => showTab("speaking");
  $("main-nav").insertBefore(btn, $("admin-tab-btn"));

  const oldShow = showTab, oldAdmin = renderAdmin;
  showTab = tab => {
    if (recorder) recorder.stop();
    oldShow(tab);
    if (tab === "speaking" && !quizActive) render();
  };

  function render() {
    wav = null;
    const list = questions().length ? questions() : ["Describe your hometown."];
    $("content").innerHTML = `
      <h2 class="text-xl font-bold mb-3">🎙 Speaking</h2>
      <p class="text-xs text-slate-400 mb-3">Ovozingiz tekshirish uchun Google AI'ga yuboriladi. Ism yoki shaxsiy ma'lumot aytmang. Eng ko'pi ${MAX_SECONDS} soniya.</p>
      <select id="sp-q" class="w-full px-3 py-2 mb-3 rounded-lg bg-slate-900 border border-slate-700">${list.map(q => `<option>${h(q)}</option>`).join("")}</select>
      <div class="flex flex-wrap gap-2 items-center">
        <button id="sp-rec" class="px-4 py-2 rounded-lg bg-red-600 font-semibold">Yozishni boshlash</button>
        <button id="sp-send" class="px-4 py-2 rounded-lg bg-emerald-600 font-semibold hidden">Tekshirishga yuborish</button>
        <span id="sp-time" class="text-sm text-slate-300"></span>
      </div>
      <audio id="sp-play" controls class="hidden w-full mt-3"></audio>
      <div id="sp-out" class="mt-4 space-y-2 text-sm"></div>`;
    $("sp-rec").onclick = toggle;
    $("sp-send").onclick = send;
  }

  async function toggle() {
    if (recorder) return recorder.stop();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return alert("Mikrofonga ruxsat bering. Telegram ichida bo'lsa, Chrome yoki Safari'da oching."); }
    question = $("sp-q").value;
    const chunks = [];
    let seconds = 0;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      clearInterval(timer);
      stream.getTracks().forEach(t => t.stop());
      const type = recorder.mimeType;
      recorder = null;
      if (!$("sp-rec")) return;
      $("sp-rec").textContent = "Qayta yozish";
      try {
        wav = await toWav(new Blob(chunks, { type }));
        $("sp-play").src = URL.createObjectURL(wav);
        $("sp-play").classList.remove("hidden");
        $("sp-send").classList.remove("hidden");
      } catch (e) { console.error(e); alert("Yozuvni qayta ishlab bo'lmadi."); }
    };
    recorder.start();
    $("sp-rec").textContent = "⏹ To'xtatish";
    $("sp-send").classList.add("hidden");
    timer = setInterval(() => {
      seconds++;
      if ($("sp-time")) $("sp-time").textContent = `${seconds} / ${MAX_SECONDS} s`;
      if (seconds >= MAX_SECONDS) recorder?.stop();
    }, 1000);
  }

  // Har qanday brauzer yozuvini 16 kHz mono WAV ga aylantiradi
  async function toWav(blob) {
    const ctx = new AudioContext();
    const input = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close();
    const off = new OfflineAudioContext(1, Math.ceil(Math.min(input.duration, MAX_SECONDS) * 16000), 16000);
    const src = off.createBufferSource();
    src.buffer = input;
    src.connect(off.destination);
    src.start();
    const data = (await off.startRendering()).getChannelData(0);
    const v = new DataView(new ArrayBuffer(44 + data.length * 2));
    const text = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); text(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true);
    v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, data.length * 2, true);
    data.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return new Blob([v], { type: "audio/wav" });
  }

  async function send() {
    if (!wav) return;
    const out = $("sp-out"), button = $("sp-send");
    button.disabled = true;
    out.textContent = "AI tekshirmoqda, kuting...";
    try {
      const audio = await new Promise((ok, fail) => {
        const r = new FileReader();
        r.onload = () => ok(r.result.split(",")[1]);
        r.onerror = fail;
        r.readAsDataURL(wav);
      });
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio, question })
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      out.innerHTML = `
        <div class="text-2xl font-bold text-amber-300">Taxminiy daraja: ${h(d.level)}</div>
        <p><b>Siz aytdingiz:</b> ${h(d.transcript)}</p>
        ${(d.mistakes || []).map(m => `<div class="p-3 rounded-lg bg-slate-800"><s>${h(m.said)}</s> → <b class="text-emerald-300">${h(m.better)}</b><br>${h(m.why)}</div>`).join("")}
        <p><b>Ravonlik:</b> ${h(d.fluency)}</p>
        <p><b>Talaffuz:</b> ${h(d.pronunciation)}</p>
        <p><b>Maslahat:</b> ${h(d.advice)}</p>`;
      if (!currentUser.isAdmin && typeof submitResult === "function") {
        submitResult({ name: currentUser.name, code: currentUser.code, score: 0, total: 0, violations: 0,
          title: `Speaking ${d.level}: ${question}`.slice(0, 200), date: new Date().toLocaleString("uz-UZ") });
      }
    } catch (e) {
      out.textContent = "Xato: " + e.message;
      button.disabled = false;
    }
  }

  renderAdmin = el => {
    oldAdmin(el);
    el.insertAdjacentHTML("afterbegin", `
      <div class="mb-6 p-4 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
        <h3 class="font-semibold">🎙 Speaking savollari</h3>
        <input id="sp-new" placeholder="Masalan: Describe a memorable trip." class="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm" />
        <button id="sp-add" class="px-4 py-2 rounded-lg bg-blue-600 text-sm">Qo'shish</button>
        ${questions().map((q, i) => `<div class="flex justify-between gap-2 text-sm"><span>${h(q)}</span><button data-del="${i}" class="text-red-400">O'chirish</button></div>`).join("")}
      </div>`);
    $("sp-add").onclick = () => {
      const q = $("sp-new").value.trim();
      if (!q) return;
      window.db.speaking = [...questions(), q];
      saveDB();
      renderAdmin(el);
    };
    el.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
      window.db.speaking.splice(+b.dataset.del, 1);
      saveDB();
      renderAdmin(el);
    });
  };
})();
