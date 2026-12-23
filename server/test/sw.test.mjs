// 通知を押したとき、アプリの画面を選んで開く（sw.js。v0.9.138）
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const O = "https://moolet.pages.dev";
async function click(url, pages) {
  const on = {}, did = { focused: null, opened: null, message: null };
  const windows = pages.map((p) => ({ url: O + p, postMessage: (m) => { did.message = m; }, focus: async () => { did.focused = p; } }));
  const clients = { matchAll: async () => windows, openWindow: async (u) => { did.opened = u; } };
  const self = { addEventListener: (k, f) => { on[k] = f; }, location: { origin: O }, registration: {}, clients };
  vm.runInNewContext(readFileSync(new URL("../../sw.js", import.meta.url), "utf8"), { self, clients, location: { origin: O }, URL, caches: {}, console });
  let done; on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (p) => { done = p; } });
  await done; return did;
}

test("アプリが開いていれば、その画面に戻る", async () => {
  assert.equal((await click("/", ["/"])).focused, "/");
  assert.equal((await click("/", ["/index.html"])).focused, "/index.html");
});
test("友だち申請：紹介ページではなくアプリを選び、フレンドを開くよう伝える", async () => {
  const r = await click("./#fr", ["/start/", "/?demo&embed=home", "/"]);
  assert.equal(r.focused, "/"); assert.equal(r.message.open, "fr"); assert.equal(r.opened, null);
});
test("アプリが開いていなければ、新しく開く（紹介ページやデモには行かない）", async () => {
  for (const p of ["/start/", "/privacy/", "/?demo", "/?demo&embed=tt"]) {
    const r = await click("./#fr", [p]); assert.equal(r.focused, null, p); assert.equal(r.opened, "./#fr", p);
  }
});
test("出席の通知は、Moodle をそのまま開く", async () => {
  const r = await click("https://moodle.example.ac.jp/mod/attendance/view.php?id=1", ["/"]);
  assert.equal(r.opened, "https://moodle.example.ac.jp/mod/attendance/view.php?id=1"); assert.equal(r.focused, null);
});
