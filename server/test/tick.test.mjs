// 10分ごとの見回り：1通だけ失敗したとき、届いたほうを二度送らない。届け先が消えていたら宛先を空にする。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { tick } from "../src/index.js";
import { b64u } from "../src/webpush.js";

const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const v = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const push = JSON.stringify({ endpoint: "https://push.example.test/abc", keys: { p256dh: b64u.enc(new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey))), auth: b64u.enc(crypto.getRandomValues(new Uint8Array(16))) } });
const VAPID = { VAPID_SUBJECT: "https://moolet.pages.dev/", VAPID_PUBLIC: b64u.enc(await crypto.subtle.exportKey("raw", v.publicKey)), VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey("jwk", v.privateKey)) };

// 締切の通知（1時間前）と「決めた時刻」が、いま同時に来る人
const now = Date.now(), jm = Math.floor((now / 60000 + 540) % 1440);
const user = () => ({ id: "u1", push, ntt: "[]", prefs: JSON.stringify({ h1: true, my: [Math.floor(jm / 10) * 10], voice: false }), dl: JSON.stringify([{ id: 7, title: "レポート", due: Math.floor(now / 1000) + 1800, course: "" }]) });
function world(answers) {
  const sent = new Set(), users = [user()], posts = [];
  globalThis.fetch = async (url, init) => { posts.push(+init.headers.TTL); const a = answers.shift(); if (a === "切れた") throw new Error("network"); return { status: a, text: async () => "" }; };
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), all: async () => ({ results: /FROM users WHERE push/.test(sql) ? users.filter((u) => u.push) : /SELECT key FROM sent/.test(sql) ? [...sent].map((key) => ({ key })) : [] }),
    run: async () => { if (/INSERT OR IGNORE INTO sent/.test(sql)) sent.add(a[1]); if (/UPDATE users SET push = NULL/.test(sql)) users[0].push = null; } });
  return { sent, users, posts, env: { ...VAPID, DB: { prepare: (sql) => st(sql), batch: async (l) => { for (const x of l) await x.run(); } } } };
}

test("2通とも届いたら、次の回は送らない", async () => {
  const w = world([201, 201]); await tick(w.env); await tick(w.env);
  assert.equal(w.posts.length, 2); assert.equal(w.sent.size, 2);
  assert.ok(w.posts[0] <= 1800 && w.posts[0] > 1700, "締切の通知は、締切まで待つ：" + w.posts[0]);
});

for (const bad of [500, "切れた"]) test(`1通だけ失敗（${bad}）：次の回は、失敗したほうだけ送る`, async () => {
  const w = world([201, bad, 201]); await tick(w.env); assert.equal(w.sent.size, 1);
  await tick(w.env); assert.equal(w.posts.length, 3); assert.equal(w.sent.size, 2);
});

test("届け先が消えていたら、宛先を空にして、送ったことにはしない", async () => {
  const w = world([410]); await tick(w.env);
  assert.equal(w.posts.length, 1); assert.equal(w.users[0].push, null); assert.equal(w.sent.size, 0);
});
