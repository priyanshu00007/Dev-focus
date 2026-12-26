const timeEl = document.getElementById("timeEl"), modeEl = document.getElementById("modeEl"), ringProg = document.getElementById("ringProg");
const streakEl = document.getElementById("streakEl"), minsEl = document.getElementById("minsEl"), goalFill = document.getElementById("goalFill");
const ytChk = document.getElementById("ytStudyChk"), wlChk = document.getElementById("wlChk"), blockChk = document.getElementById("blockChk");
const chInput = document.getElementById("chInput"), chChips = document.getElementById("chChips"), allowCurBtn = document.getElementById("allowCurBtn");
const siteInput = document.getElementById("siteInput"), siteChips = document.getElementById("siteChips"), pomoToggle = document.getElementById("pomoToggle");
const schedChk = document.getElementById("schedChk"), schedStart = document.getElementById("schedStart"), schedEnd = document.getElementById("schedEnd");
const tabLockBtn = document.getElementById("tabLockBtn");

function fmtMs(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }

function renderTagChips(container, list, storageKey) {
  container.innerHTML = "";
  (list || []).forEach((item, idx) => {
    const chip = document.createElement("span"); chip.className = "chip"; chip.textContent = item + " ";
    const x = document.createElement("button"); x.textContent = "×";
    x.onclick = () => chrome.storage.local.set({ [storageKey]: list.filter((_, i) => i !== idx) }, refreshUI);
    chip.appendChild(x); container.appendChild(chip);
  });
}

function refreshUI() {
  chrome.storage.local.get(null, (s) => {
    const today = new Date().toDateString(), mins = s.lastSessionDate === today ? (s.focusMinutesToday || 0) : 0, goal = s.dailyGoalMins || 120;
    streakEl.textContent = `🔥 ${s.streakDays || 0}d`; minsEl.textContent = `⏱ ${mins}/${goal}m`;
    goalFill.style.width = Math.min(100, Math.round((mins / goal) * 100)) + "%";
    const fMin = s.focusMins || 25, bMin = s.breakMins || 5, totalMs = (s.pomoMode === "break" ? bMin : fMin) * 60 * 1000;
    const rem = s.pomoRunning ? Math.max(0, (s.pomoEndTime || 0) - Date.now()) : (s.pomoRemainingMs ?? totalMs);
    timeEl.textContent = fmtMs(rem); modeEl.textContent = s.pomoMode === "break" ? "BREAK" : "FOCUS";
    pomoToggle.textContent = s.pomoRunning ? "Pause" : "Start";
    ringProg.style.strokeDashoffset = String(169.6 * (1 - Math.min(1, Math.max(0, rem / totalMs))));
    ringProg.style.stroke = s.pomoMode === "break" ? "#34d399" : "#38bdf8";
    document.querySelectorAll(".pre-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.f) === fMin));
    ytChk.checked = s.studyMode !== false; wlChk.checked = Boolean(s.channelWhitelistEnabled); blockChk.checked = s.focusBlockEnabled !== false;
    schedChk.checked = Boolean(s.scheduleEnabled);
    if (document.activeElement !== schedStart) schedStart.value = s.schedStart || "09:00";
    if (document.activeElement !== schedEnd) schedEnd.value = s.schedEnd || "18:00";
    tabLockBtn.classList.toggle("locked", Boolean(s.tabLockEnabled));
    tabLockBtn.textContent = s.tabLockEnabled ? "Unlock Current Tab" : "Lock Current Tab (Prevent Tab Switch)";
    allowCurBtn.textContent = s.lastYtChannel ? `+ Allow "${s.lastYtChannel}"` : "+ Allow Current YouTube Channel";
    renderTagChips(chChips, s.allowedChannels || [], "allowedChannels");
    renderTagChips(siteChips, s.blockedSites || [], "blockedSites");
  });
}

refreshUI(); setInterval(refreshUI, 500);
tabLockBtn.onclick = () => chrome.runtime.sendMessage({ type: "TOGGLE_TAB_LOCK" }, refreshUI);
pomoToggle.onclick = () => chrome.runtime.sendMessage({ type: "POMO_ACTION", action: "toggle" }, refreshUI);
document.getElementById("pomoReset").onclick = () => chrome.runtime.sendMessage({ type: "POMO_ACTION", action: "reset" }, refreshUI);
document.querySelectorAll(".pre-btn").forEach((b) => { b.onclick = () => chrome.runtime.sendMessage({ type: "POMO_ACTION", action: "preset", focusMins: +b.dataset.f, breakMins: +b.dataset.b }, refreshUI); });

ytChk.onchange = () => chrome.storage.local.set({ studyMode: ytChk.checked });
wlChk.onchange = () => chrome.storage.local.set({ channelWhitelistEnabled: wlChk.checked });
blockChk.onchange = () => chrome.storage.local.set({ focusBlockEnabled: blockChk.checked });
schedChk.onchange = () => chrome.storage.local.set({ scheduleEnabled: schedChk.checked }, () => chrome.runtime.sendMessage({ type: "CHECK_SCHEDULE" }));
schedStart.onchange = () => chrome.storage.local.set({ schedStart: schedStart.value }, () => chrome.runtime.sendMessage({ type: "CHECK_SCHEDULE" }));
schedEnd.onchange = () => chrome.storage.local.set({ schedEnd: schedEnd.value }, () => chrome.runtime.sendMessage({ type: "CHECK_SCHEDULE" }));

function addTag(inputEl, storageKey, cleanFn) {
  const val = cleanFn(inputEl.value); if (!val) return;
  chrome.storage.local.get(storageKey, (s) => {
    const list = Array.isArray(s[storageKey]) ? [...s[storageKey]] : [];
    if (!list.some((x) => x.toLowerCase() === val.toLowerCase())) list.push(val);
    inputEl.value = ""; chrome.storage.local.set({ [storageKey]: list }, refreshUI);
  });
}
document.getElementById("addChBtn").onclick = () => addTag(chInput, "allowedChannels", (v) => v.trim());
chInput.onkeydown = (e) => { if (e.key === "Enter") addTag(chInput, "allowedChannels", (v) => v.trim()); };
document.getElementById("addSiteBtn").onclick = () => addTag(siteInput, "blockedSites", (v) => v.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0]);
siteInput.onkeydown = (e) => { if (e.key === "Enter") addTag(siteInput, "blockedSites", (v) => v.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0]); };

allowCurBtn.onclick = () => {
  chrome.storage.local.get(["lastYtChannel", "allowedChannels"], (s) => {
    const ch = (s.lastYtChannel || "").trim(); if (!ch) return;
    const list = Array.isArray(s.allowedChannels) ? [...s.allowedChannels] : [];
    if (!list.some((x) => x.toLowerCase() === ch.toLowerCase())) list.push(ch);
    chrome.storage.local.set({ allowedChannels: list }, refreshUI);
  });
};
document.getElementById("vaultBtn").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("notes.html") });
