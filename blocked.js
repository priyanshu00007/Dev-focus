const params = new URLSearchParams(location.search);
const reason = params.get("reason"), host = params.get("host"), ch = params.get("ch");
const txt = document.getElementById("reasonTxt"), allowChBtn = document.getElementById("allowChBtn");

if (reason === "shorts") txt.textContent = "YouTube Shorts is blocked while Study Mode is active.";
else if (reason === "channel") {
  txt.textContent = `Channel "${ch || "Unknown"}" is NOT in your Allowed Channels list.`;
  if (ch) {
    allowChBtn.style.display = "inline-block"; allowChBtn.textContent = `Allow "${ch}"`;
    allowChBtn.onclick = () => {
      chrome.storage.local.get("allowedChannels", (s) => {
        const list = Array.isArray(s.allowedChannels) ? [...s.allowedChannels] : [];
        if (!list.some((x) => x.toLowerCase() === ch.toLowerCase())) list.push(ch);
        chrome.storage.local.set({ allowedChannels: list }, () => history.back());
      });
    };
  }
} else if (host) txt.textContent = `"${host}" is on your Blocked Sites list.`;

document.getElementById("ytBtn").onclick = () => { location.href = "https://www.youtube.com/results?search_query=programming+lecture"; };
document.getElementById("unblockBtn").onclick = () => {
  chrome.storage.local.set({ studyMode: false, channelWhitelistEnabled: false, focusBlockEnabled: false }, () => history.back());
};
