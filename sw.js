// 画面の部品だけを保存して、電波が弱くても開けるようにする。Moodle とのやりとりは保存しない。
const CACHE = "kym-app-v0.9.2";
const FILES = ["./", "index.html", "style.css?v=0.9.2", "lib.js?v=0.9.2", "app.js?v=0.9.2", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});

// 締切の通知（サーバー機能を使う人だけ）
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "Moolet", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Moolet", {
    body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: "moolet-deadline", renotify: true, data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if ("focus" in w) return w.focus();
    return clients.openWindow(e.notification.data && e.notification.data.url || "./");
  }));
});
