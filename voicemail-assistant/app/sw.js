// Caches the app shell so it opens fast; data always comes from the network.
const CACHE = "call-assistant-v5";
const SHELL = ["./", "index.html", "app.js", "calls.js", "styles.css", "manifest.webmanifest", "icon.svg"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});

// Phone alerts for new messages and bookings (sent by the server, see lib/push.mjs).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: "New message", body: e.data?.text() || "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "New message", {
    body: d.body || "",
    tag: d.tag,
    icon: "icon.svg",
    badge: "icon.svg",
    requireInteraction: !!d.urgent,
    vibrate: d.urgent ? [400, 200, 400, 200, 400] : [200, 100, 200],
    data: { url: self.registration.scope },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.postMessage("refresh"); return w.focus(); }
    return self.clients.openWindow(e.notification.data?.url || "./");
  }));
});
