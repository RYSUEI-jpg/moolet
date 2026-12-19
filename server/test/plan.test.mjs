// 通知のタイミングの確かめ。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan } from "../src/index.js";

const H = 3600 * 1000;
// 日本時間 2026-12-21(月) 23:59 締切
const due = Date.UTC(2026, 11, 21, 23 - 9, 59) / 1000;
const user = (prefs) => ({ prefs: JSON.stringify(prefs), dl: JSON.stringify([{ id: 7, title: "第10回レポート", due, course: "統計学基礎" }]) });
const at = (y, mo, d, h, mi = 0) => Date.UTC(y, mo - 1, d, h - 9, mi); // 日本時間で指定

test("3時間前：まだ早いと送らない、過ぎたら1回だけ", () => {
  const u = user({ h3: true });
  assert.equal(plan(u, at(2026, 12, 21, 20, 50), new Set()).keys.length, 0);
  const r = plan(u, at(2026, 12, 21, 21, 0), new Set());
  assert.deepEqual(r.keys, [`h3:7:${due}`]);
  assert.match(r.msg.title, /^あと2時間で締切：第10回レポート$/);
  assert.equal(plan(u, at(2026, 12, 21, 21, 10), new Set(r.keys)).keys.length, 0);
});

test("前日の21時", () => {
  const u = user({ day1: true });
  assert.equal(plan(u, at(2026, 12, 20, 20, 59), new Set()).keys.length, 0);
  const r = plan(u, at(2026, 12, 20, 21, 0), new Set());
  assert.deepEqual(r.keys, [`d1:7:${due}`]);
  assert.match(r.msg.title, /明日締切/);
});

test("締切を過ぎたら送らない／設定が全部オフなら送らない", () => {
  assert.equal(plan(user({ h1: true, h3: true, day1: true }), due * 1000 + 60000, new Set()).keys.length, 0);
  assert.equal(plan(user({}), at(2026, 12, 21, 23, 0), new Set()).keys.length, 0);
});

test("毎朝：8時〜11時に1回、今日と明日の締切をまとめる", () => {
  const u = user({ morning: true });
  assert.equal(plan(u, at(2026, 12, 20, 7, 50), new Set()).keys.length, 0);
  const r = plan(u, at(2026, 12, 20, 8, 0), new Set());
  assert.deepEqual(r.keys, ["m:2026-12-20"]);
  assert.match(r.msg.title, /今日・明日の締切 1件/);
  assert.equal(plan(u, at(2026, 12, 20, 9, 0), new Set(r.keys)).keys.length, 0);
  // 3日後の締切だけなら、記録はするが通知は出さない
  const far = plan(u, at(2026, 12, 18, 8, 0), new Set());
  assert.equal(far.msg, null);
});

test("同時に複数あれば1通にまとめる", () => {
  const u = { prefs: JSON.stringify({ h3: true }), dl: JSON.stringify([
    { id: 1, title: "A", due, course: "" }, { id: 2, title: "B", due: due + 600, course: "" }]) };
  const r = plan(u, at(2026, 12, 21, 21, 30), new Set());
  assert.equal(r.keys.length, 2);
  assert.match(r.msg.title, /締切が近い課題 2件/);
});
