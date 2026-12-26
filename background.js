const DEFAULTS = {
  studyMode: true, channelWhitelistEnabled: false, allowedChannels: [], strictSearchHide: true,
  focusBlockEnabled: true, blockedSites: ["instagram.com", "x.com", "twitter.com", "reddit.com", "facebook.com"],
  scheduleEnabled: false, schedStart: "09:00", schedEnd: "18:00",
  tabLockEnabled: false, lockedTabId: null, dailyGoalMins: 120,
  focusMins: 25, breakMins: 5, pomoRunning: false, pomoMode: "focus", pomoEndTime: 0,
  pomoRemainingMs: 25 * 60 * 1000, sessionsToday: 0, focusMinutesToday: 0,
  streakDays: 0, lastSessionDate: new Date().toDateString()
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(Object.keys(DEFAULTS), (cur) => {
    const patch = {};
    for (const [k, v] of Object.entries(DEFAULTS)) if (cur[k] === undefined) patch[k] = v;
    if (Object.keys(patch).length) chrome.storage.local.set(patch);
  });
  chrome.alarms.create("schedCheck", { periodInMinutes: 1 });
});

function inSchedule(start, end) {
  const toMin = (t) => { const [h, m] = String(t || "00:00").split(":").map(Number); return h * 60 + m; };
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes(), s = toMin(start), e = toMin(end);
  return s <= e ? (cur >= s && cur < e) : (cur >= s || cur < e);
}

function applyScheduleIfActive() {
  chrome.storage.local.get(["scheduleEnabled", "schedStart", "schedEnd", "allowedChannels"], (s) => {
    if (!s.scheduleEnabled || !inSchedule(s.schedStart, s.schedEnd)) return;
    const patch = { studyMode: true, focusBlockEnabled: true };
    if (Array.isArray(s.allowedChannels) && s.allowedChannels.length) patch.channelWhitelistEnabled = true;
    chrome.storage.local.set(patch);
  });
}

function checkUrlAndBlock(tabId, url) {
  if (!url || !url.startsWith("http")) return;
  chrome.storage.local.get(["studyMode", "focusBlockEnabled", "blockedSites"], (s) => {
    if (s.studyMode !== false && /youtube\.com\/shorts\//i.test(url)) {
      chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html?reason=shorts") });
      return;
    }
    if (s.focusBlockEnabled && Array.isArray(s.blockedSites)) {
      try {
        const host = new URL(url).hostname.toLowerCase();
        if (s.blockedSites.some((d) => d && (host === d || host.endsWith("." + d)))) {
          chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html?reason=site&host=" + encodeURIComponent(host)) });
        }
      } catch (_) {}
    }
  });
}

let lastLockNotify = 0;
function enforceTabLock(activeTabId) {
  chrome.storage.local.get(["tabLockEnabled", "lockedTabId"], (s) => {
    if (!s.tabLockEnabled || !s.lockedTabId || activeTabId === s.lockedTabId) return;
    chrome.tabs.get(activeTabId, (curTab) => {
      if (chrome.runtime.lastError || !curTab) return;
      const curUrl = curTab.url || curTab.pendingUrl || "";
      // Allow opening our own PDF / Notes Vault pages
      if (curUrl.startsWith(chrome.runtime.getURL(""))) return;

      chrome.tabs.get(s.lockedTabId, (lockedTab) => {
        if (chrome.runtime.lastError || !lockedTab) {
          chrome.storage.local.set({ tabLockEnabled: false, lockedTabId: null });
          return;
        }
        chrome.tabs.update(s.lockedTabId, { active: true });
        chrome.windows.update(lockedTab.windowId, { focused: true });
        if (Date.now() - lastLockNotify > 4000) {
          lastLockNotify = Date.now();
          chrome.notifications.create({
            type: "basic",
            iconUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            title: "Tab Lock Active",
            message: "Stay on your locked study tab! Unlock it from the DevFocus popup when done."
          });
        }
      });
    });
  });
}

chrome.tabs.onActivated.addListener(({ tabId }) => enforceTabLock(tabId));
chrome.tabs.onCreated.addListener((tab) => { if (tab && tab.id) enforceTabLock(tab.id); });
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.get(["tabLockEnabled", "lockedTabId"], (s) => {
    if (s.lockedTabId === tabId) chrome.storage.local.set({ tabLockEnabled: false, lockedTabId: null });
  });
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url) checkUrlAndBlock(tabId, info.url);
  else if (info.status === "loading" && tab && tab.url) checkUrlAndBlock(tabId, tab.url);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "schedCheck") { applyScheduleIfActive(); return; }
  if (alarm.name !== "pomoFinish") return;
  chrome.storage.local.get(["pomoMode", "focusMins", "breakMins", "sessionsToday", "focusMinutesToday", "streakDays", "lastSessionDate"], (s) => {
    const today = new Date().toDateString(), same = s.lastSessionDate === today;
    let count = same ? (s.sessionsToday || 0) : 0, mins = same ? (s.focusMinutesToday || 0) : 0, streak = s.streakDays || 0;
    const fMin = s.focusMins || 25, bMin = s.breakMins || 5, wasFocus = s.pomoMode !== "break";
    if (wasFocus) { if (count === 0) streak += 1; count += 1; mins += fMin; }
    const nextMode = wasFocus ? "break" : "focus", nextMs = (wasFocus ? bMin : fMin) * 60 * 1000;
    chrome.storage.local.set({ pomoRunning: false, pomoMode: nextMode, pomoEndTime: 0, pomoRemainingMs: nextMs, sessionsToday: count, focusMinutesToday: mins, streakDays: streak, lastSessionDate: today });
    chrome.notifications.create({
      type: "basic",
      iconUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      title: wasFocus ? "Focus Block Complete!" : "Break Complete!",
      message: wasFocus ? `Great work! Take a ${bMin}-minute break.` : `Ready for another ${fMin}-minute study sprint.`
    });
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "OPEN_LECTURE_PDF") {
    chrome.tabs.create({ url: chrome.runtime.getURL("lecture-pdf.html?vid=" + encodeURIComponent(msg.vid || "")) });
    sendResponse({ ok: true });
    return;
  }
  if (msg.type === "CHECK_SCHEDULE") { applyScheduleIfActive(); sendResponse({ ok: true }); return; }
  if (msg.type === "TOGGLE_TAB_LOCK") {
    chrome.storage.local.get(["tabLockEnabled"], (s) => {
      if (s.tabLockEnabled) {
        chrome.storage.local.set({ tabLockEnabled: false, lockedTabId: null }, () => sendResponse({ locked: false }));
      } else {
        chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
          const tid = msg.tabId || (sender.tab && sender.tab.id) || (tab && tab.id);
          if (!tid) { sendResponse({ locked: false }); return; }
          chrome.storage.local.set({ tabLockEnabled: true, lockedTabId: tid }, () => sendResponse({ locked: true }));
        });
      }
    });
    return true;
  }
  if (msg.type === "POMO_ACTION") {
    chrome.storage.local.get(["pomoRunning", "pomoMode", "pomoEndTime", "pomoRemainingMs", "focusMins", "breakMins"], (s) => {
      const fMin = s.focusMins || 25, bMin = s.breakMins || 5;
      if (msg.action === "toggle") {
        if (s.pomoRunning) {
          const rem = Math.max(0, (s.pomoEndTime || 0) - Date.now());
          chrome.alarms.clear("pomoFinish");
          chrome.storage.local.set({ pomoRunning: false, pomoEndTime: 0, pomoRemainingMs: rem }, () => sendResponse({ ok: true }));
        } else {
          const rem = s.pomoRemainingMs > 0 ? s.pomoRemainingMs : (s.pomoMode === "break" ? bMin : fMin) * 60 * 1000;
          const end = Date.now() + rem;
          chrome.alarms.create("pomoFinish", { when: end });
          chrome.storage.local.set({ pomoRunning: true, pomoEndTime: end, pomoRemainingMs: rem }, () => sendResponse({ ok: true }));
        }
      } else if (msg.action === "reset" || msg.action === "preset") {
        chrome.alarms.clear("pomoFinish");
        const nf = msg.focusMins || fMin, nb = msg.breakMins || bMin, mode = msg.mode || "focus";
        const ms = (mode === "break" ? nb : nf) * 60 * 1000;
        chrome.storage.local.set({ focusMins: nf, breakMins: nb, pomoRunning: false, pomoMode: mode, pomoEndTime: 0, pomoRemainingMs: ms }, () => sendResponse({ ok: true }));
      }
    });
    return true;
  }
});
