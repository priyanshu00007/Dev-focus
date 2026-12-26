const vid = new URLSearchParams(location.search).get("vid") || "";
chrome.storage.local.get(["yt_note_" + vid, "yt_meta_" + vid, "yt_snaps_" + vid], (s) => {
  const meta = s["yt_meta_" + vid] || {};
  const title = meta.title || ("YouTube Lecture " + vid);
  document.title = title + " - Study PDF";
  document.getElementById("title").textContent = title;
  document.getElementById("meta").textContent = `${meta.channel || "YouTube"} • https://www.youtube.com/watch?v=${vid} • ${new Date().toLocaleDateString()}`;
  document.getElementById("notes").textContent = s["yt_note_" + vid] || "No written notes for this lecture.";
  const slidesEl = document.getElementById("slides");
  (s["yt_snaps_" + vid] || []).forEach((sn) => {
    const d = document.createElement("div"); d.className = "slide";
    d.innerHTML = `<img src="${sn.dataUrl}" /><div>Captured at ${sn.time}</div>`;
    slidesEl.appendChild(d);
  });
  document.getElementById("printBtn").onclick = () => window.print();
  setTimeout(() => window.print(), 300);
});
