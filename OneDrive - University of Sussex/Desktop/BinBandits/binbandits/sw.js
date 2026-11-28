const LEGACY = "CAMBER15";
const DB = "https://binbandits-c4250-default-rtdb.europe-west1.firebasedatabase.app/";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let body = "Something new happened in Bin Bandits!";
    try {
      let base = DB; const r = await (await caches.open("bb")).match("room"), code = r ? await r.text() : "";
      if (code && code !== LEGACY && code !== "LOCAL") base = DB + "/rooms/" + code;
      const n = await (await fetch(base + "/notif/latest.json")).json(); if (n && n.body) body = n.body;
    } catch (err) {}
    await self.registration.showNotification("Bin Bandits 🗑️", { body, icon: "icon-192.png", badge: "icon-192.png" });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow("/")));
});
