(function () {
  if (window.__DEVFOCUS_YT_INIT__) return;
  window.__DEVFOCUS_YT_INIT__ = true;

  const STYLE_ID = "devfocus-yt-style", PANEL_ID = "devfocus-study-panel";
  const STUDY_CSS = `
    ytd-browse[page-subtype="home"] #contents, ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer,
    ytd-guide-entry-renderer a[title="Shorts"], ytd-mini-guide-entry-renderer[aria-label="Shorts"],
    ytd-watch-metadata, #above-the-fold, #below #title, #below #description, #below #bottom-row,
    #below #actions, #below #owner, #info-container, #comments, #related,
    ytd-watch-next-secondary-results-renderer, .ytp-ce-element, .ytp-endscreen-content, .ytp-show-cards-title { display: none !important; }
    ytd-browse[page-subtype="home"]::before {
      content: "Study Mode Active — Search a topic or open an allowed study channel.";
      display: block; max-width: 560px; margin: 90px auto; padding: 26px 30px;
      background: linear-gradient(135deg,#0f172a,#1e1b4b); color: #f8fafc; border-radius: 16px; text-align: center;
      font-family: system-ui, sans-serif; font-size: 15.5px; font-weight: 600;
      box-shadow: 0 14px 36px rgba(0,0,0,0.28); border: 1px solid #334155;
    }
    .df-dimmed { opacity: 0.22 !important; filter: grayscale(85%); transition: opacity 0.2s; }
    .df-allowed-badge { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: #059669; color: #fff; font-size: 10px; font-weight: 700; vertical-align: middle; }
  `;

  const fmtTime = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h > 0 ? h + ":" : "") + (h > 0 ? String(m).padStart(2, "0") : String(m)) + ":" + String(s).padStart(2, "0");
  };
  const parseTime = (str) => { const p = str.split(":").map(Number); return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : 0; };
  const fmtMs = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  const getVideoId = () => new URLSearchParams(location.search).get("v");
  const norm = (s) => String(s || "").trim().toLowerCase().replace(/^@/, "");

  let cachedMeta = { vid: null, title: "", channel: "", handle: "" };
  let loopA = null, loopB = null, audioCtx = null, noiseSrc = null, noiseOn = false;

  function toggleFocusNoise(btn) {
    if (noiseOn) {
      try { if (noiseSrc) noiseSrc.stop(); if (audioCtx) audioCtx.close(); } catch (_) {}
      audioCtx = noiseSrc = null; noiseOn = false;
      btn.textContent = "Focus Sound: Off"; btn.style.background = "#1e293b";
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 3, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.8;
      }
      noiseSrc = audioCtx.createBufferSource();
      noiseSrc.buffer = buf; noiseSrc.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.value = 420;
      const gain = audioCtx.createGain(); gain.gain.value = 0.09;
      noiseSrc.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
      noiseSrc.start(); noiseOn = true;
      btn.textContent = "Focus Sound: On"; btn.style.background = "#0284c7";
    } catch (_) {}
  }

  async function fetchVideoMeta(vid) {
    if (!vid) return null;
    if (cachedMeta.vid === vid && cachedMeta.channel) return cachedMeta;
    try {
      const r = await fetch(`/oembed?url=${encodeURIComponent("https://www.youtube.com/watch?v=" + vid)}&format=json`);
      if (r.ok) {
        const d = await r.json(), hm = (d.author_url || "").match(/\/(@[^/?#]+)/);
        cachedMeta = { vid, title: d.title || document.title.replace(/ - YouTube$/i, "").trim(), channel: d.author_name || "", handle: hm ? hm[1] : "" };
        chrome.storage.local.set({ lastYtChannel: cachedMeta.channel, ["yt_meta_" + vid]: { title: cachedMeta.title, channel: cachedMeta.channel, updatedAt: Date.now() } });
        return cachedMeta;
      }
    } catch (_) {}
    const chEl = document.querySelector("ytd-watch-metadata ytd-channel-name a, #owner #channel-name a");
    if (chEl && chEl.textContent.trim()) {
      const hm = (chEl.getAttribute("href") || "").match(/\/(@[^/?#]+)/);
      cachedMeta = { vid, title: document.title.replace(/ - YouTube$/i, "").trim(), channel: chEl.textContent.trim(), handle: hm ? hm[1] : "" };
      chrome.storage.local.set({ lastYtChannel: cachedMeta.channel, ["yt_meta_" + vid]: { title: cachedMeta.title, channel: cachedMeta.channel, updatedAt: Date.now() } });
      return cachedMeta;
    }
    return null;
  }

  function isChannelAllowed(channelName, handle, list) {
    if (!Array.isArray(list) || !list.length) return true;
    const ch = norm(channelName), h = norm(handle);
    return list.some((raw) => { const e = norm(raw); return e && (ch === e || h === e || (e.length >= 3 && (ch.includes(e) || h.includes(e)))); });
  }

  let checkingVid = null;
  async function enforceWhitelistAndFilter(s) {
    const enabled = Boolean(s.channelWhitelistEnabled) && Array.isArray(s.allowedChannels) && s.allowedChannels.length > 0;
    if (!enabled) { document.querySelectorAll(".df-dimmed").forEach((el) => el.classList.remove("df-dimmed")); return; }
    const vid = getVideoId();
    if (vid) {
      if (checkingVid !== vid + "_ok") {
        checkingVid = vid;
        const meta = await fetchVideoMeta(vid);
        if (!meta || getVideoId() !== vid) return;
        if (!isChannelAllowed(meta.channel, meta.handle, s.allowedChannels)) {
          const v = document.querySelector("video"); if (v) { v.pause(); v.muted = true; }
          location.replace(chrome.runtime.getURL("blocked.html?reason=channel&ch=" + encodeURIComponent(meta.channel || "Unknown")));
          return;
        }
        checkingVid = vid + "_ok";
      }
      return;
    }
    const pm = location.pathname.match(/^\/(@[^/]+|c\/[^/]+|channel\/[^/]+)/i);
    if (pm) {
      const handle = pm[1].replace(/^c\//i, ""), hEl = document.querySelector("yt-page-header-view-model h1, #channel-header #text");
      const chName = hEl ? hEl.textContent.trim() : handle;
      if (!isChannelAllowed(chName, handle, s.allowedChannels)) location.replace(chrome.runtime.getURL("blocked.html?reason=channel&ch=" + encodeURIComponent(chName)));
      return;
    }
    if (location.pathname === "/results") {
      document.querySelectorAll("ytd-video-renderer").forEach((card) => {
        const link = card.querySelector("#channel-info ytd-channel-name a, #channel-name a");
        if (!link) return;
        const name = link.textContent.trim(), hm = (link.getAttribute("href") || "").match(/\/(@[^/?#]+)/);
        const ok = isChannelAllowed(name, hm ? hm[1] : "", s.allowedChannels);
        card.classList.toggle("df-dimmed", !ok);
        if (ok && !card.querySelector(".df-allowed-badge")) {
          const b = document.createElement("span"); b.className = "df-allowed-badge"; b.textContent = "ALLOWED";
          link.parentElement.appendChild(b);
        }
      });
    }
  }

  function applyStudyMode(enabled) {
    let st = document.getElementById(STYLE_ID);
    if (enabled) {
      if (/^\/shorts\//i.test(location.pathname)) { location.replace(chrome.runtime.getURL("blocked.html?reason=shorts")); return; }
      if (!st) { st = document.createElement("style"); st.id = STYLE_ID; st.textContent = STUDY_CSS; (document.head || document.documentElement).appendChild(st); }
    } else if (st) st.remove();
  }

  function saveVideoSnapshot(panel) {
    const v = document.querySelector("video"), vid = getVideoId();
    if (!v || !v.videoWidth || !vid) return;
    try {
      const maxW = 960, scale = Math.min(1, maxW / v.videoWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/jpeg", 0.82);
      const time = fmtTime(v.currentTime);
      const key = "yt_snaps_" + vid;
      chrome.storage.local.get(key, (res) => {
        const list = Array.isArray(res[key]) ? res[key] : [];
        list.push({ time, dataUrl });
        chrome.storage.local.set({ [key]: list }, () => renderSnaps(panel, list, key));
      });
      fetchVideoMeta(vid);
    } catch (_) { alert("Could not capture frame."); }
  }

  function renderSnaps(panel, list, key) {
    const strip = panel.querySelector("#dfSnapStrip");
    if (!strip) return;
    strip.innerHTML = "";
    (list || []).forEach((item, idx) => {
      const box = document.createElement("div");
      box.style.cssText = "position:relative;width:72px;height:44px;border-radius:6px;overflow:hidden;border:1px solid #334155;flex-shrink:0;";
      box.innerHTML = `<img src="${item.dataUrl}" style="width:100%;height:100%;object-fit:cover;cursor:pointer;" title="Jump to ${item.time}" /><span style="position:absolute;bottom:1px;left:2px;background:rgba(0,0,0,0.75);color:#fff;font-size:9px;padding:0 3px;border-radius:3px;">${item.time}</span><button style="position:absolute;top:1px;right:1px;background:rgba(0,0,0,0.75);color:#f87171;border:none;font-size:10px;cursor:pointer;padding:0 3px;border-radius:3px;">×</button>`;
      box.querySelector("img").onclick = () => { const v = document.querySelector("video"); if (v) { v.currentTime = parseTime(item.time); v.play(); } };
      box.querySelector("button").onclick = () => {
        const next = list.filter((_, i) => i !== idx);
        chrome.storage.local.set({ [key]: next }, () => renderSnaps(panel, next, key));
      };
      strip.appendChild(box);
    });
  }

  async function grabTranscript(btn) {
    btn.textContent = "Loading...";
    let segs = Array.from(document.querySelectorAll("ytd-transcript-segment-renderer"));
    if (!segs.length) {
      const openBtn = document.querySelector("ytd-video-description-transcript-section-renderer button, button[aria-label*='transcript' i]");
      if (openBtn) {
        openBtn.click();
        for (let i = 0; i < 15; i++) {
          await new Promise((r) => setTimeout(r, 150));
          segs = Array.from(document.querySelectorAll("ytd-transcript-segment-renderer"));
          if (segs.length) break;
        }
      }
    }
    if (!segs.length) { btn.textContent = "No Captions"; setTimeout(() => (btn.textContent = "Transcript"), 1600); return; }
    const text = segs.map((s) => {
      const tm = s.querySelector(".segment-timestamp")?.textContent.trim() || "";
      const tx = s.querySelector(".segment-text")?.textContent.trim() || "";
      return `[${tm}] ${tx}`;
    }).join("\n");
    await navigator.clipboard.writeText(text);
    btn.textContent = "Copied!";
    setTimeout(() => (btn.textContent = "Transcript"), 1600);
  }

  function updatePlaylistProgress(panel) {
    const progEl = panel.querySelector("#dfPlProg");
    if (!progEl) return;
    if (!new URLSearchParams(location.search).get("list")) { progEl.style.display = "none"; return; }
    const items = document.querySelectorAll("ytd-playlist-panel-video-renderer");
    if (!items.length) { progEl.style.display = "none"; return; }
    let idx = 0;
    items.forEach((el, i) => { if (el.hasAttribute("selected")) idx = i + 1; });
    const pct = idx ? Math.round((idx / items.length) * 100) : 0;
    progEl.style.display = "block";
    progEl.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:10.5px;color:#94a3b8;margin-bottom:4px;"><span>Course Progress</span><span>${idx}/${items.length} (${pct}%)</span></div><div style="height:5px;background:#1e293b;border-radius:999px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#38bdf8,#10b981);"></div></div>`;
  }

  function drawStudyCardPng(meta, notes, sessions, mins) {
    const c = document.createElement("canvas"); c.width = 920; c.height = 580;
    const ctx = c.getContext("2d"), grad = ctx.createLinearGradient(0, 0, 920, 580);
    grad.addColorStop(0, "#0b1120"); grad.addColorStop(0.55, "#1e1b4b"); grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 920, 580);
    ctx.fillStyle = "#38bdf8"; ctx.fillRect(0, 0, 920, 6);
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.fillText(`DEVFOCUS STUDY CARD  •  ${(meta && meta.channel) || "YouTube"}  •  ${new Date().toLocaleDateString()}`, 44, 48);
    ctx.fillStyle = "#ffffff"; ctx.font = "bold 24px system-ui, sans-serif";
    const wrap = (text, x, y, maxW, lineH, maxLines) => {
      let line = "", lines = 0;
      for (const w of String(text).split(/\s+/)) {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); y += lineH; if (++lines >= maxLines) return y; line = w; }
        else line = test;
      }
      if (line && lines < maxLines) { ctx.fillText(line, x, y); y += lineH; }
      return y;
    };
    const nextY = wrap((meta && meta.title) || "YouTube Lecture", 44, 88, 830, 32, 2);
    ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fillRect(44, nextY + 10, 832, 580 - nextY - 76);
    ctx.fillStyle = "#e2e8f0"; ctx.font = "15.5px system-ui, sans-serif";
    let noteY = nextY + 42;
    for (const rawLine of (notes || "No notes written yet.").split("\n").slice(0, 12)) {
      if (noteY > 490) break;
      noteY = wrap(rawLine || " ", 64, noteY, 792, 24, 2);
    }
    ctx.fillStyle = "#34d399"; ctx.font = "bold 13.5px system-ui, sans-serif";
    ctx.fillText(`Pomodoros: ${sessions || 0}  •  Focus Today: ${mins || 0}m  •  youtube.com/watch?v=${getVideoId() || ""}`, 44, 546);
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "study-card-" + (getVideoId() || "notes") + ".png"; a.click();
  }

  let currentVid = null;
  function mountPanel() {
    const vid = getVideoId();
    if (!vid) { const ex = document.getElementById(PANEL_ID); if (ex) ex.remove(); currentVid = null; loopA = loopB = null; return; }
    const host = document.querySelector("#secondary-inner, #secondary");
    if (!host) return;

    let panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = document.createElement("div");
      panel.id = PANEL_ID;
      panel.style.cssText = "background:linear-gradient(180deg,#0b1120,#0f172a);color:#f8fafc;border:1px solid #1e293b;border-top:3px solid #38bdf8;border-radius:14px;padding:14px;margin-bottom:16px;font-family:system-ui,-apple-system,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.35);";
      panel.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;">
          <div style="display:flex;align-items:center;gap:7px;"><span style="width:8px;height:8px;border-radius:50%;background:#10b981;"></span><strong style="font-size:14px;">DevFocus Studio</strong></div>
          <label style="display:flex;align-items:center;gap:5px;font-size:11.5px;cursor:pointer;color:#94a3b8;"><input type="checkbox" id="dfStudyChk" /> Study Mode</label>
        </div>
        <div id="dfPlProg" style="display:none;margin-bottom:9px;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;background:#1e293b;padding:8px 11px;border-radius:10px;margin-bottom:8px;border:1px solid #334155;">
          <div><span id="dfPomoMode" style="font-size:9.5px;font-weight:700;letter-spacing:0.08em;color:#34d399;display:block;">FOCUS</span><span id="dfPomoTime" style="font-size:19px;font-weight:800;font-variant-numeric:tabular-nums;">25:00</span></div>
          <div style="display:flex;gap:5px;">
            <button id="dfPomoToggle" style="background:#2563eb;color:#fff;border:none;border-radius:7px;padding:6px 10px;font-size:11.5px;font-weight:600;cursor:pointer;">Start</button>
            <button id="dfPomoReset" style="background:#334155;color:#e2e8f0;border:none;border-radius:7px;padding:6px 8px;font-size:11.5px;cursor:pointer;">Reset</button>
          </div>
        </div>
        <div style="display:flex;gap:4px;margin-bottom:7px;">
          <button class="df-spd" data-spd="1" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;">1x</button>
          <button class="df-spd" data-spd="1.25" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;">1.25x</button>
          <button class="df-spd" data-spd="1.5" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;">1.5x</button>
          <button class="df-spd" data-spd="1.75" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;">1.75x</button>
          <button class="df-spd" data-spd="2" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:4px 0;font-size:11px;font-weight:600;cursor:pointer;">2x</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin-bottom:7px;">
          <button id="dfLoopA" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:5px;font-size:11px;font-weight:600;cursor:pointer;">Loop A: --</button>
          <button id="dfLoopB" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:5px;font-size:11px;font-weight:600;cursor:pointer;">Loop B: --</button>
          <button id="dfLoopClr" style="background:#1e293b;color:#94a3b8;border:1px solid #334155;border-radius:6px;padding:5px;font-size:11px;cursor:pointer;">Clear</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:7px;">
          <button id="dfNoiseBtn" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:6px;font-size:11px;font-weight:600;cursor:pointer;">Focus Sound: Off</button>
          <button id="dfTransBtn" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:6px;font-size:11px;font-weight:600;cursor:pointer;">Transcript</button>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:6px;margin-bottom:8px;">
          <button id="dfAddTs" style="background:#10b981;color:#052e16;border:none;border-radius:7px;padding:7px;font-size:12px;font-weight:700;cursor:pointer;">+ Timestamp (Alt+T)</button>
          <button id="dfSnapBtn" style="background:#0284c7;color:#fff;border:none;border-radius:7px;padding:7px;font-size:12px;font-weight:600;cursor:pointer;">Snap Slide</button>
        </div>
        <textarea id="dfNotes" placeholder="Notes... Use 'Term :: Definition' for Quiz Flashcards, Alt+T for [MM:SS]." style="width:100%;height:175px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.5;resize:vertical;box-sizing:border-box;"></textarea>
        <div id="dfChips" style="display:flex;flex-wrap:wrap;gap:5px;margin:7px 0;"></div>
        <div id="dfSnapStrip" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:6px;"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:5px;">
          <button id="dfPdfBtn" style="background:#2563eb;color:#fff;border:none;border-radius:6px;padding:7px 2px;font-size:11px;font-weight:600;cursor:pointer;">PDF Sheet</button>
          <button id="dfCardPng" style="background:#4f46e5;color:#fff;border:none;border-radius:6px;padding:7px 2px;font-size:11px;font-weight:600;cursor:pointer;">Card PNG</button>
          <button id="dfSaveMd" style="background:#334155;color:#fff;border:none;border-radius:6px;padding:7px 2px;font-size:11px;font-weight:600;cursor:pointer;">Save .md</button>
          <button id="dfShare" style="background:#334155;color:#fff;border:none;border-radius:6px;padding:7px 2px;font-size:11px;font-weight:600;cursor:pointer;">Share</button>
        </div>
      `;
      host.prepend(panel);

      const notesEl = panel.querySelector("#dfNotes"), chipsEl = panel.querySelector("#dfChips"), studyChk = panel.querySelector("#dfStudyChk");
      function renderChips() {
        chipsEl.innerHTML = "";
        [...new Set((notesEl.value.match(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g) || []).map((m) => m.slice(1, -1)))].forEach((ts) => {
          const b = document.createElement("button"); b.textContent = "▶ " + ts;
          b.style.cssText = "background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;";
          b.onclick = () => { const v = document.querySelector("video"); if (v) { v.currentTime = parseTime(ts); v.play(); } };
          chipsEl.appendChild(b);
        });
      }

      notesEl.addEventListener("input", () => {
        const vId = getVideoId();
        if (vId) { chrome.storage.local.set({ ["yt_note_" + vId]: notesEl.value }); fetchVideoMeta(vId); }
        renderChips();
      });
      studyChk.onchange = () => chrome.storage.local.set({ studyMode: studyChk.checked });
      panel.querySelector("#dfAddTs").onclick = insertTimestamp;
      panel.querySelector("#dfSnapBtn").onclick = () => saveVideoSnapshot(panel);
      panel.querySelector("#dfNoiseBtn").onclick = (e) => toggleFocusNoise(e.target);
      panel.querySelector("#dfTransBtn").onclick = (e) => grabTranscript(e.target);
      panel.querySelector("#dfPomoToggle").onclick = () => chrome.runtime.sendMessage({ type: "POMO_ACTION", action: "toggle" });
      panel.querySelector("#dfPomoReset").onclick = () => chrome.runtime.sendMessage({ type: "POMO_ACTION", action: "reset" });
      panel.querySelector("#dfPdfBtn").onclick = () => { fetchVideoMeta(getVideoId()); chrome.runtime.sendMessage({ type: "OPEN_LECTURE_PDF", vid: getVideoId() }); };

      panel.querySelectorAll(".df-spd").forEach((b) => {
        b.onclick = () => {
          const v = document.querySelector("video"); if (v) v.playbackRate = Number(b.dataset.spd);
          panel.querySelectorAll(".df-spd").forEach((x) => { x.style.background = x === b ? "#2563eb" : "#1e293b"; x.style.color = x === b ? "#fff" : "#cbd5e1"; });
        };
      });
      panel.querySelector("#dfLoopA").onclick = () => { const v = document.querySelector("video"); if (v) { loopA = v.currentTime; panel.querySelector("#dfLoopA").textContent = "A: " + fmtTime(loopA); } };
      panel.querySelector("#dfLoopB").onclick = () => { const v = document.querySelector("video"); if (v) { loopB = v.currentTime; panel.querySelector("#dfLoopB").textContent = "B: " + fmtTime(loopB); if (loopA !== null && loopB > loopA) v.currentTime = loopA; } };
      panel.querySelector("#dfLoopClr").onclick = () => { loopA = loopB = null; panel.querySelector("#dfLoopA").textContent = "Loop A: --"; panel.querySelector("#dfLoopB").textContent = "Loop B: --"; };

      panel.querySelector("#dfCardPng").onclick = async () => {
        const meta = await fetchVideoMeta(getVideoId());
        chrome.storage.local.get(["sessionsToday", "focusMinutesToday"], (s) => drawStudyCardPng(meta, notesEl.value, s.sessionsToday, s.focusMinutesToday));
      };
      panel.querySelector("#dfSaveMd").onclick = async () => {
        const meta = await fetchVideoMeta(getVideoId()), t = (meta && meta.title) || document.title.replace(/ - YouTube$/i, "").trim();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([`# ${t}\n\n- **Channel:** ${(meta && meta.channel) || ""}\n- **URL:** ${location.href}\n\n## Notes\n\n${notesEl.value}\n`], { type: "text/markdown" }));
        a.download = t.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 50) + ".md"; a.click();
      };
      panel.querySelector("#dfShare").onclick = async (e) => {
        const meta = await fetchVideoMeta(getVideoId()), t = (meta && meta.title) || document.title.replace(/ - YouTube$/i, "").trim();
        const txt = `${t}\n${location.href}\n\n${notesEl.value}`;
        if (navigator.share) { try { await navigator.share({ title: t, text: txt }); return; } catch (_) {} }
        await navigator.clipboard.writeText(txt);
        const btn = e.target; btn.textContent = "Copied!"; setTimeout(() => (btn.textContent = "Share"), 1300);
      };
      panel._renderChips = renderChips;
    }

    updatePlaylistProgress(panel);
    if (currentVid !== vid) {
      currentVid = vid; loopA = loopB = null;
      panel.querySelector("#dfLoopA").textContent = "Loop A: --"; panel.querySelector("#dfLoopB").textContent = "Loop B: --";
      fetchVideoMeta(vid);
      const notesEl = panel.querySelector("#dfNotes");
      chrome.storage.local.get(["yt_note_" + vid, "yt_snaps_" + vid, "studyMode"], (res) => {
        notesEl.value = res["yt_note_" + vid] || "";
        panel.querySelector("#dfStudyChk").checked = res.studyMode !== false;
        if (panel._renderChips) panel._renderChips();
        renderSnaps(panel, res["yt_snaps_" + vid] || [], "yt_snaps_" + vid);
      });
    }
  }

  function insertTimestamp() {
    const v = document.querySelector("video"), notesEl = document.querySelector("#dfNotes");
    if (!v || !notesEl) return;
    const stamp = `[${fmtTime(v.currentTime)}] `;
    const start = notesEl.selectionStart || notesEl.value.length, end = notesEl.selectionEnd || notesEl.value.length;
    const prefix = start > 0 && notesEl.value[start - 1] !== "\n" ? "\n" : "";
    notesEl.value = notesEl.value.slice(0, start) + prefix + stamp + notesEl.value.slice(end);
    notesEl.selectionStart = notesEl.selectionEnd = start + prefix.length + stamp.length;
    notesEl.focus(); notesEl.dispatchEvent(new Event("input"));
  }

  document.addEventListener("keydown", (e) => {
    if (e.altKey && e.key.toLowerCase() === "t" && getVideoId()) { e.preventDefault(); insertTimestamp(); }
  });

  function syncAll() {
    if (loopA !== null && loopB !== null && loopB > loopA) {
      const v = document.querySelector("video");
      if (v && v.currentTime >= loopB) v.currentTime = loopA;
    }
    chrome.storage.local.get(["studyMode", "channelWhitelistEnabled", "allowedChannels", "pomoRunning", "pomoMode", "pomoEndTime", "pomoRemainingMs", "focusMins"], (s) => {
      applyStudyMode(s.studyMode !== false);
      enforceWhitelistAndFilter(s);
      const p = document.getElementById(PANEL_ID);
      if (!p) return;
      p.querySelector("#dfStudyChk").checked = s.studyMode !== false;
      const rem = s.pomoRunning ? Math.max(0, (s.pomoEndTime || 0) - Date.now()) : (s.pomoRemainingMs ?? (s.focusMins || 25) * 60 * 1000);
      p.querySelector("#dfPomoMode").textContent = s.pomoMode === "break" ? "BREAK" : "FOCUS";
      p.querySelector("#dfPomoTime").textContent = fmtMs(rem);
      p.querySelector("#dfPomoToggle").textContent = s.pomoRunning ? "Pause" : "Start";
    });
  }

  syncAll();
  setInterval(() => { mountPanel(); syncAll(); }, 500);
  window.addEventListener("yt-navigate-finish", () => { checkingVid = null; setTimeout(() => { mountPanel(); syncAll(); }, 250); });
  chrome.storage.onChanged.addListener(() => { checkingVid = null; syncAll(); });
})();
