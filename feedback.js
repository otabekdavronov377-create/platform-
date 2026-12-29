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
    oldShow(tab);
    if (quizActive) return;
    if (tab === "writing") writing();
    if (tab === "fikr") fikr();
  };

  function writing() {
    $("content").innerHTML = `
      <h2 class="text-xl font-bold mb-2">✏️ Yozma ish</h2>
      <p class="text-xs text-slate-400 mb-3">Matn Google AI'ga yuboriladi. Shaxsiy ma'lumot yozmang. Daraja taxminiy.</p>
      <input id="w-topic" placeholder="Mavzu" class="${input} mb-2" />
      <textarea id="w-text" rows="9" maxlength="4000" placeholder="Inglizcha matningiz..." class="${input} mb-2"></textarea>
      <button id="w-send" class="${button}">Tekshirish</button>
      <div id="w-out" class="mt-4 space-y-2 text-sm"></div>`;
    $("w-send").onclick = async () => {
      const out = $("w-out"), btn = $("w-send"), topic = $("w-topic").value.trim();
      btn.disabled = true;
      out.textContent = "AI tekshirmoqda...";
      try {
        const res = await fetch("/api/write", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic, text: $("w-text").value.trim() })
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error);
        out.innerHTML = `<div class="text-2xl font-bold text-amber-300">Taxminiy daraja: ${h(d.level)}</div>
          ${(d.mistakes || []).map(m => `<div class="p-3 rounded-lg bg-slate-800"><s>${h(m.said)}</s> → <b class="text-emerald-300">${h(m.better)}</b><br>${h(m.why)}</div>`).join("")}
          <p><b>Maslahat:</b> ${h(d.advice)}</p>`;
        if (!currentUser.isAdmin && typeof submitResult === "function") {
          submitResult({ name: currentUser.name, code: currentUser.code, score: 0, total: 0, violations: 0,
            title: `Writing ${d.level}: ${topic}`.slice(0, 200), date: new Date().toLocaleString("uz-UZ") });
        }
      } catch (e) { out.textContent = "Xato: " + e.message; }
      btn.disabled = false;
    };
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
      <div class="${box}"><h3 class="font-semibold">👩‍🏫 O'quvchiga izoh</h3>
        <input id="c-name" placeholder="Ism-familiya (natijalar jadvalidagidek)" class="${input}" />
        <input id="c-code" placeholder="Kirish kodi" class="${input}" />
        <textarea id="c-text" rows="3" placeholder="Izoh" class="${input}"></textarea>
        <button id="c-save" class="${button}">Saqlash</button></div>
      <div class="${box}"><h3 class="font-semibold">💬 O'quvchilar fikrlari</h3><div id="fb-list" class="text-sm">Yuklanmoqda...</div></div>`);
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
