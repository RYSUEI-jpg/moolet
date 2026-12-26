// 10分ごとの見回りを、本物の表（schema.sql）で確かめる。1通だけ失敗したとき、届いたほうを二度送らない。届け先が消えていたら宛先を空にする
// 実行: node --test test/*.test.mjs（node:sqlite を使うので Node 22.5 以上）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tick } from "../src/index.js";
import { b64u } from "../src/webpush.js";

const raw = async (k) => b64u.enc(new Uint8Array(await crypto.subtle.exportKey("raw", k)));
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const v = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const push = JSON.stringify({ endpoint: "https://push.example.test/abc", keys: { p256dh: await raw(ua.publicKey), auth: b64u.enc(crypto.getRandomValues(new Uint8Array(16))) } });
const VAPID = { VAPID_SUBJECT: "https://moolet.pages.dev/", VAPID_PUBLIC: await raw(v.publicKey), VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey("jwk", v.privateKey)) };

// 締切の通知（1時間前）と「決めた時刻」が、いま同時に来る人。answers＝通知の会社の返事を順に
function world(answers, updated = Date.now()) {
  const db = new DatabaseSync(":memory:"), posts = [], now = Date.now(), jm = Math.floor((now / 60000 + 540) % 1440);
  db.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  db.prepare("INSERT INTO users (id, secret_hash, code, name, created, updated, push, prefs, dl, ntt) VALUES ('u1', 'h', 'ABCD2345', '', ?, ?, ?, ?, ?, '[]')").run(now, updated, push,
    JSON.stringify({ h1: true, my: [Math.floor(jm / 10) * 10], voice: false }), JSON.stringify([{ id: 7, title: "レポート", due: Math.floor(now / 1000) + 1800, course: "" }]));
  globalThis.fetch = async (url, init) => { posts.push(+init.headers.TTL); const a = answers.shift(); if (a === "切れた") throw new Error("network"); return { status: a, text: async () => "" }; };
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), all: async () => ({ results: db.prepare(sql.replace(/\?(\d+)/g, "?$1")).all(...a) }), first: async () => db.prepare(sql).get(...a) || null, run: async () => db.prepare(sql).run(...a) });
  return { posts, sent: () => db.prepare("SELECT COUNT(*) AS n FROM sent").get().n, user: () => db.prepare("SELECT push FROM users").get(), env: { ...VAPID, DB: { prepare: (sql) => st(sql), batch: async (l) => { for (const x of l) await x.run(); } } } };
}

test("2通とも届いたら、次の回は送らない", async () => {
  const w = world([201, 201]); await tick(w.env); await tick(w.env);
  assert.equal(w.posts.length, 2); assert.equal(w.sent(), 2);
  assert.ok(w.posts[0] <= 1800 && w.posts[0] > 1700, "締切の通知は、締切まで待つ：" + w.posts[0]);
});

for (const bad of [500, "切れた"]) test(`1通だけ失敗（${bad}）：次の回は、失敗したほうだけ送る`, async () => {
  const w = world([201, bad, 201]); await tick(w.env); assert.equal(w.sent(), 1);
  await tick(w.env); assert.equal(w.posts.length, 3); assert.equal(w.sent(), 2);
});

test("届け先が消えていたら、宛先を空にして、送ったことにはしない", async () => {
  const w = world([410]); await tick(w.env);
  assert.equal(w.posts.length, 1); assert.equal(w.user().push, null); assert.equal(w.sent(), 0);
  await tick(w.env); assert.equal(w.posts.length, 1);
});

test("止めるスイッチが入っていたら、何も送らない", async () => {
  const w = world([201, 201]); await tick({ ...w.env, STOP: "1" });
  assert.equal(w.posts.length, 0);
});

test("120人に同時に通知：1回の問い合わせも送信も50回まで。1時間で全員に1通ずつ（無料プランの上限）", async () => {
  const db = new DatabaseSync(":memory:"), real = Date.now, t0 = real(); let q = 0, out = 0; const got = {};
  db.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  for (let i = 0; i < 120; i++) db.prepare("INSERT INTO users (id, secret_hash, code, name, created, updated, push, prefs, dl, ntt) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, '[]')").run("u" + i, "h" + i, "C" + i, t0, t0,
    push.replace("/abc", "/u" + i), JSON.stringify({ h1: true, voice: false }), JSON.stringify([{ id: 7, title: "レポート", due: Math.floor(t0 / 1000) + 3500, course: "" }]));
  globalThis.fetch = async (url) => { out++; got[url] = (got[url] || 0) + 1; return { status: 201, text: async () => "" }; };
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), all: async () => { q++; return { results: db.prepare(sql).all(...a) }; }, first: async () => { q++; return db.prepare(sql).get(...a) || null; }, run: async () => { q++; return db.prepare(sql).run(...a); }, go: () => db.prepare(sql).run(...a) });
  const env = { ...VAPID, DB: { prepare: (sql) => st(sql), batch: async (l) => { q++; for (const x of l) x.go(); } } };
  try { for (let k = 0; k < 6; k++) { q = out = 0; Date.now = () => t0 + k * 6e5; await tick(env); assert.ok(q <= 50, "問い合わせ " + q); assert.ok(out <= 50, "送信 " + out); } } finally { Date.now = real; }
  assert.equal(Object.keys(got).length, 120); assert.ok(Object.values(got).every((n) => n === 1), "二重に送らない");
});
