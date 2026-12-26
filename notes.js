const listEl = document.getElementById("list"), quizWrap = document.getElementById("quizWrap");
const searchEl = document.getElementById("search"), toggleQuizBtn = document.getElementById("toggleQuizBtn");
let items = [], quizMode = false, cards = [], qIdx = 0;

function extractCards() {
  const out = [];
  items.forEach((it) => {
    it.note.split("\n").forEach((line) => {
      if (line.includes("::")) {
        const [q, ...rest] = line.split("::");
        const a = rest.join("::").trim();
        if (q.trim() && a) out.push({ q: q.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/, "").trim(), a, src: it.title });
      }
    });
  });
  return out;
}

function renderQuiz() {
  if (!cards.length) {
    quizWrap.innerHTML = `<div class="quiz-box"><div class="q-front">No Flashcards Yet</div><p style="color:#94a3b8;">Write lines in your YouTube notes using <code>Question :: Answer</code> (for example: <code>Closure :: Function + lexical scope</code>) to auto-generate flashcards!</p></div>`;
    return;
  }
  const c = cards[qIdx];
  quizWrap.innerHTML = `
    <div class="quiz-box">
      <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">Card ${qIdx + 1} of ${cards.length} • ${c.src}</div>
      <div class="q-front">${c.q}</div>
      <div id="qBack" class="q-back">${c.a}</div>
      <div class="btns" style="justify-content:center;">
        <button id="prevC" class="sec">Prev</button>
        <button id="flipC" class="quiz-btn">Show Answer</button>
        <button id="nextC">Next</button>
      </div>
    </div>`;
  quizWrap.querySelector("#flipC").onclick = () => { const b = quizWrap.querySelector("#qBack"); b.style.display = b.style.display === "block" ? "none" : "block"; };
  quizWrap.querySelector("#prevC").onclick = () => { qIdx = (qIdx - 1 + cards.length) % cards.length; renderQuiz(); };
  quizWrap.querySelector("#nextC").onclick = () => { qIdx = (qIdx + 1) % cards.length; renderQuiz(); };
}

function render(q = "") {
  listEl.innerHTML = "";
  const query = q.trim().toLowerCase();
  const filtered = items.filter((it) => !query || it.title.toLowerCase().includes(query) || it.channel.toLowerCase().includes(query) || it.note.toLowerCase().includes(query));
  if (!filtered.length) { listEl.innerHTML = '<p style="color:#94a3b8;">No matching study notes yet.</p>'; return; }
  filtered.forEach((it) => {
    const c = document.createElement("div"); c.className = "card";
    c.innerHTML = `<h2></h2><div class="meta"></div><pre></pre><div class="btns"><a class="btn" target="_blank">Open Video</a><button class="sec pdf">PDF Sheet</button><button class="sec dl">Download .md</button><button class="del">Delete</button></div>`;
    c.querySelector("h2").textContent = it.title;
    c.querySelector(".meta").textContent = `${it.channel || "YouTube"} • ${it.snapsCount} slide snaps`;
    c.querySelector("pre").textContent = it.note || "(Slide snapshots only)";
    c.querySelector("a").href = `https://www.youtube.com/watch?v=${it.vid}`;
    c.querySelector(".pdf").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("lecture-pdf.html?vid=" + encodeURIComponent(it.vid)) });
    c.querySelector(".dl").onclick = () => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([`# ${it.title}\n\n${it.note}`], { type: "text/markdown" }));
      a.download = it.title.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 50) + ".md"; a.click();
    };
    c.querySelector(".del").onclick = () => if (confirm("Delete notes for this video?")) chrome.storage.local.remove(["yt_note_" + it.vid, "yt_meta_" + it.vid, "yt_snaps_" + it.vid], load);
    listEl.appendChild(c);
  });
}

function load() {
  chrome.storage.local.get(null, (all) => {
    const vids = new Set();
    Object.keys(all).forEach((k) => {
      if (k.startsWith("yt_note_") && all[k].trim()) vids.add(k.replace("yt_note_", ""));
      if (k.startsWith("yt_snaps_") && Array.isArray(all[k]) && all[k].length) vids.add(k.replace("yt_snaps_", ""));
    });
    items = Array.from(vids).map((vid) => {
      const meta = all["yt_meta_" + vid] || {};
      return { vid, title: meta.title || ("YouTube Video " + vid), channel: meta.channel || "", updatedAt: meta.updatedAt || 0, note: all["yt_note_" + vid] || "", snapsCount: (all["yt_snaps_" + vid] || []).length };
    }).sort((a, b) => b.updatedAt - a.updatedAt);
    cards = extractCards();
    render(searchEl.value);
    if (quizMode) renderQuiz();
  });
}

toggleQuizBtn.onclick = () => {
  quizMode = !quizMode;
  toggleQuizBtn.textContent = quizMode ? "Back to Notes" : "Flashcard Quiz Mode";
  listEl.style.display = quizMode ? "none" : "block";
  quizWrap.style.display = quizMode ? "block" : "none";
  if (quizMode) { cards = extractCards(); qIdx = 0; renderQuiz(); }
};
searchEl.oninput = () => render(searchEl.value);
load();
