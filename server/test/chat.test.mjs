// チャットの編集と削除：本人だけ、期間中だけ
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import w from "../src/index.js";

const db = new DatabaseSync(":memory:"); db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
const nm = (q, a) => (/\?\d/.test(q) ? [Object.fromEntries(a.map((v, i) => ["?" + (i + 1), v]))] : a);
const st = (q, a = []) => ({ bind: (...x) => st(q, x), first: async () => db.prepare(q).get(...nm(q, a)) ?? null,
  all: async () => ({ results: db.prepare(q).all(...nm(q, a)) }),
  run: async () => { const r = db.prepare(q).run(...nm(q, a)); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } });
const env = { DB: { prepare: (q) => st(q) }, CHAT_FROM: "2020-01-01", CHAT_TO: "2099-12-31" };
const c = async (u, m, p, b) => { const r = await w.fetch(new Request("https://a.test/api" + p, { method: m, headers: u ? { Authorization: `Bearer ${u.id}.${u.secret}` } : {}, body: b && JSON.stringify(b) }), env); return { s: r.status, j: await r.json() }; };
const R = { site: "moodle.example.ac.jp", cid: 7 };

test("編集・削除は本人だけ", async () => {
  const A = (await c(null, "POST", "/register", {})).j, B = (await c(null, "POST", "/register", {})).j;
  const id = (await c(A, "POST", "/chat", { ...R, nick: "n", body: "まちがい" })).j.id;
  const get = async () => (await c(B, "GET", `/chat?site=${R.site}&cid=7`)).j.msgs.find((m) => m.id === id);
  assert.equal((await c(B, "PUT", `/chat/msg/${id}`, { body: "乗っ取り" })).s, 404);
  assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "  " })).s, 400);
  assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "まちがい" })).s, 200);
  assert.equal((await get()).ed, undefined);            // 同じ文なら「編集済み」を付けない
  assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "直した" + "あ".repeat(400) })).s, 200);
  const m = await get(); assert.ok(m.body.startsWith("直した")); assert.equal(m.body.length, 300); assert.equal(m.ed, true); assert.equal(m.me, false);
  assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "x" })).s, 200); assert.equal((await get()).ed, true);
  env.CHAT_TO = "2020-01-02"; assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "y" })).s, 403); env.CHAT_TO = "2099-12-31";
  db.exec("UPDATE msgs SET hidden = 1"); assert.equal((await c(A, "PUT", `/chat/msg/${id}`, { body: "y" })).s, 404); db.exec("UPDATE msgs SET hidden = 0");
  assert.equal((await c(B, "DELETE", `/chat/msg/${id}`)).s, 404);
  assert.equal((await c(A, "DELETE", `/chat/msg/${id}`)).s, 200); assert.equal(await get(), undefined);
});
