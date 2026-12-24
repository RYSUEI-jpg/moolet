// 画面の部品だけを保存して、電波が弱くても開けるようにする。Moodle とのやりとりは保存しない。
const CACHE = "kym-app-v0.9.144";
const FILES = ["./", "index.html", "style.css?v=0.9.144", "lib.js?v=0.9.144", "talk.js?v=0.9.144", "app.js?v=0.9.144", "manifest.webmanifest", "icon-m-192.png", "icon-m-512.png"];
// 新しい版は、古い版が閉じるのを待たずにすぐ入れ替わる（通知を受け取る部分を古いまま残さない）
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// アプリから「いまの版は？」と聞かれたら答える（通知のページの「受け取りの準備」用）
self.addEventListener("message", (e) => { if (e.data === "ver" && e.ports[0]) e.ports[0].postMessage(CACHE); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  // 電波が弱くて3秒待っても来ないときは、保存してある部品で先に開く。失敗の返事は保存しない（v0.9.129）
  const net = fetch(e.request).then((r) => {
    if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  });
  net.catch(() => {});
  const kept = () => caches.match(e.request).then((m) => m || (e.request.mode === "navigate" && /^\/(index\.html)?$/.test(u.pathname) ? caches.match("./") : undefined));
  const slow = new Promise((ok) => setTimeout(ok, 3000)).then(kept).then((m) => m || net);
  e.respondWith(Promise.race([net.catch(kept), slow.catch(kept)]).then((r) => r || Response.error()));
});

// 締切の通知（サーバー機能を使う人だけ）
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "Moolet", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Moolet", {
    body: d.body || "", icon: "icon-m-192.png", badge: "icon-m-192.png", tag: d.tag || "moolet-deadline", renotify: true, data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const url = e.notification.data && e.notification.data.url || "./";
    // 開いている画面があれば、そこで目当ての画面（例：フレンド）に切り替える
    // Moodle の出席の画面など、外のページはそのまま開く
    if (/^https?:/.test(url) && !url.startsWith(self.location.origin)) return clients.openWindow(url);
    // アプリの画面だけ（同じ住所の紹介ページや、その中の見本は選ばない。v0.9.138）
    const w = ws.find((x) => { const p = new URL(x.url); return "focus" in x && /^\/(index\.html)?$/.test(p.pathname) && !/[?&](demo|embed)\b/.test(p.search); });
    if (w) { if (url.includes("#")) w.postMessage({ open: url.split("#")[1] }); return w.focus(); }
    return clients.openWindow(e.notification.data && e.notification.data.url || "./");
  }));
});
