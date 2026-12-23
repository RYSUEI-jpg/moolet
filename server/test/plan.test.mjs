// 通知のタイミングの確かめ。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan } from "../src/index.js";

const H = 3600 * 1000;
// 日本時間 2026-12-21(月) 23:59 締切
const due = Date.UTC(2026, 11, 21, 23 - 9, 59) / 1000;
const user = (prefs) => ({ prefs: JSON.stringify({ voice: false, ...prefs }), dl: JSON.stringify([{ id: 7, title: "第10回レポート", due, course: "統計学基礎" }]) });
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

test("毎朝のまとめと「あと3時間」が同じ回に重なっても、残りの締切が消えない", () => {
  const T = (h, d = 21) => at(2026, 12, d, h) / 1000, dl = [[1, "小テスト", T(11)], [2, "レポート", T(23)], [3, "ゼミ発表", T(17, 22)], [4, "来週の課題", T(17, 28)]].map(([id, title, due]) => ({ id, title, due, course: "" }));
  const r = plan({ prefs: JSON.stringify({ morning: true, h3: true, voice: false }), dl: JSON.stringify(dl) }, at(2026, 12, 21, 8, 0), new Set());
  assert.match(r.msg.title, /^あと3時間で締切：小テスト$/);
  assert.match(r.msg.body, /今日・明日はほかに2件\n・レポート（.*\n・ゼミ発表（/);
  assert.doesNotMatch(r.msg.body, /来週の課題/);
  // 朝のまとめを選んでいない人には足さない
  assert.doesNotMatch(plan({ prefs: JSON.stringify({ h3: true, voice: false }), dl: JSON.stringify(dl) }, at(2026, 12, 21, 8, 0), new Set()).msg.body, /ほかに/);
});

test("古くなった通知は届けない：締切の通知は締切まで、出席は授業のあいだ、まとめは半日", () => {
  assert.equal(plan(user({ h3: true }), at(2026, 12, 21, 21, 0), new Set()).msg.ttl, 2 * 3600 + 59 * 60);
  assert.equal(plan(user({ morning: true }), at(2026, 12, 20, 8, 0), new Set()).msg.ttl, 12 * 3600);
  assert.equal(plan(user({ my: [480] }), at(2026, 12, 20, 8, 0), new Set()).mine.ttl, 12 * 3600);
  const u = { prefs: JSON.stringify({ att: true }), dl: "[]", ntt: JSON.stringify([{ w: 1, s: 540, cid: 3, name: "統計学", url: "https://moodle.example/a" }]) };
  assert.equal(plan(u, at(2026, 12, 21, 9, 0), new Set()).att.ttl, 90 * 60);
});

test("同時に複数あれば1通にまとめる", () => {
  const u = { prefs: JSON.stringify({ h3: true, voice: false }), dl: JSON.stringify([
    { id: 1, title: "A", due, course: "" }, { id: 2, title: "B", due: due + 600, course: "" }]) };
  const r = plan(u, at(2026, 12, 21, 21, 30), new Set());
  assert.equal(r.keys.length, 2);
  assert.match(r.msg.title, /締切が近い課題 2件/);
});

test("相棒の口調：名前が題名、性格のひとこと＋中身", () => {
  const u = { prefs: JSON.stringify({ h3: true, bn: "みけ", ps: "tsundere" }), dl: JSON.stringify([{ id: 7, title: "第10回レポート", due, course: "" }]) };
  const r = plan(u, at(2026, 12, 21, 21, 0), new Set());
  assert.equal(r.msg.title, "みけ");
  assert.match(r.msg.body, /^締切近いわよ。…忘れてないでしょうね\nあと2時間で締切：第10回レポート/);
});

test("出席：始まる5分前〜20分後に1回、出席の画面を開く", () => {
  // 2026-12-21 は月曜（w=1）。9:00 始まり（540分）
  const u = { prefs: JSON.stringify({ att: true, ps: "shitsuji" }), dl: "[]",
    ntt: JSON.stringify([{ w: 1, s: 540, cid: 3, name: "統計学", url: "https://moodle.example/mod/attendance/view.php?id=9" }]) };
  assert.equal(plan(u, at(2026, 12, 21, 8, 50), new Set()).keys.length, 0);
  const r = plan(u, at(2026, 12, 21, 8, 58), new Set());
  assert.deepEqual(r.keys, ["a:2026-12-21:3:540"]);
  assert.equal(r.att.title, "相棒");
  assert.match(r.att.body, /^統計学のお時間でございます。出席をお忘れなく/);
  assert.equal(r.att.url, "https://moodle.example/mod/attendance/view.php?id=9");
  assert.equal(plan(u, at(2026, 12, 21, 9, 8), new Set(r.keys)).keys.length, 0);
  assert.equal(plan(u, at(2026, 12, 21, 9, 30), new Set()).keys.length, 0);       // 20分を過ぎたら送らない
  assert.equal(plan(u, at(2026, 12, 22, 9, 0), new Set()).keys.length, 0);        // 火曜は授業がない
  const off = { ...u, prefs: JSON.stringify({ att: false }) };
  assert.equal(plan(off, at(2026, 12, 21, 9, 0), new Set()).keys.length, 0);       // 設定がオフなら送らない
});

test("自分で決めた時刻：その時刻から30分の間に1回だけ、締切が7日以内にあるときだけ", () => {
  const u = user({ my: [20 * 60] });
  assert.equal(plan(u, at(2026, 12, 21, 19, 55), new Set()).keys.length, 0);
  const r = plan(u, at(2026, 12, 21, 20, 5), new Set());
  assert.deepEqual(r.keys, ["my:2026-12-21:1200"]);
  assert.match(r.mine.body, /第10回レポート/);
  assert.equal(plan(u, at(2026, 12, 21, 20, 15), new Set(r.keys)).keys.length, 0);
  assert.equal(plan(u, at(2026, 12, 21, 20, 31), new Set()).keys.length, 0);
  // 締切が過ぎたあとは送らない（鍵だけ残す）
  const r2 = plan(u, at(2026, 12, 22, 20, 0), new Set());
  assert.equal(r2.mine, null);
});

test("自分で決めた時刻：相棒の口調", () => {
  const u = { prefs: JSON.stringify({ my: [1200], ps: "kansai", bn: "みどり" }), dl: JSON.stringify([{ id: 7, title: "第10回レポート", due, course: "" }]) };
  const r = plan(u, at(2026, 12, 21, 20, 0), new Set());
  assert.equal(r.mine.title, "みどり");
  assert.match(r.mine.body, /^自分で決めた時間やで/);
});

test("0:00 締切は前の日の夜：前日の21時は27時間前、表示は24:00", () => {
  const mid = Date.UTC(2026, 11, 22, 0 - 9, 0) / 1000;   // 12/22 0:00 ＝ 12/21 の夜
  const u = { prefs: JSON.stringify({ voice: false, day1: true, morning: true }), dl: JSON.stringify([{ id: 8, title: "小テスト", due: mid, course: "" }]) };
  assert.ok(!plan(u, at(2026, 12, 20, 20, 59), new Set()).keys.some((k) => k.startsWith("d1")));
  const r = plan(u, at(2026, 12, 20, 21, 0), new Set());
  assert.match(r.msg.title, /^明日締切/);
  assert.match(r.msg.body, /12\/21（月）24:00 まで/);
  assert.match(plan(u, at(2026, 12, 20, 8, 0), new Set()).msg.title, /今日・明日の締切 1件/);
});

test("年末年始（12/29〜1/3）：出席は知らせない。締切は届く", () => {
  const u = { prefs: JSON.stringify({ att: true, h3: true, voice: false }), dl: JSON.stringify([{ id: 7, title: "レポート", due: Date.UTC(2026, 11, 29, 12 - 9, 0) / 1000, course: "" }]),
    ntt: JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((w) => ({ w, s: 540, cid: w, name: "統計学", url: "https://moodle.example/a" }))) };
  const got = [[2026, 12, 28], [2026, 12, 29], [2026, 12, 31], [2027, 1, 1], [2027, 1, 3], [2027, 1, 4]].map(([y, m, d]) => !!plan(u, at(y, m, d, 9, 0), new Set()).att);
  assert.deepEqual(got, [true, false, false, false, false, true]);
  assert.ok(plan(u, at(2026, 12, 29, 9, 0), new Set()).msg);
});

test("授業が終わってから開いていない人には、前の学期の出席を知らせない。締切は届く", () => {
  const u = (updated) => ({ updated, prefs: JSON.stringify({ att: true, h3: true, voice: false }), dl: JSON.stringify([{ id: 7, title: "レポート", due: at(2027, 4, 12, 11) / 1000, course: "" }]),
    ntt: JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((w) => ({ w, s: 540, cid: w, name: "統計学", url: "https://moodle.example/a" }))) });
  const got = (upd, now) => !!plan(u(upd), now, new Set()).att;
  const spring = at(2027, 4, 12, 9);   // 4/12（月）9:00
  assert.deepEqual([got(at(2027, 2, 10, 9), spring), got(at(2027, 3, 31, 23, 59), spring), got(at(2027, 4, 1, 0), spring), got(at(2027, 4, 9, 9), spring), got(undefined, spring)], [false, false, true, true, true]);
  assert.ok(plan(u(at(2027, 2, 10, 9)), spring, new Set()).msg);
  const aug = at(2027, 8, 9, 9), sum = at(2027, 8, 16, 9), fall = at(2027, 10, 4, 9), jan = at(2028, 1, 17, 9), feb = at(2028, 2, 14, 9), mar = at(2028, 3, 6, 9);   // どれも月曜 9:00
  assert.deepEqual([got(at(2027, 7, 20, 9), aug), got(at(2027, 7, 20, 9), sum), got(at(2027, 7, 20, 9), fall), got(at(2027, 7, 20, 9), jan)], [true, false, false, false]);   // 7月に開いたきり
  assert.deepEqual([got(at(2027, 9, 10, 9), fall), got(at(2027, 9, 22, 9), fall), got(at(2027, 9, 22, 9), jan), got(at(2027, 9, 22, 9), feb)], [true, true, true, true]);   // 9月に開いて、秋の授業を入れた人は年をまたいでも届く
  assert.deepEqual([got(at(2028, 1, 20, 9), mar), got(at(2028, 2, 20, 9), mar)], [false, true]);
});

test("長い休み：出席だけ止まり、締切は届く。授業が始まる日から戻る", () => {
  const u = (back) => ({ prefs: JSON.stringify({ att: true, h3: true, voice: false, back }), dl: JSON.stringify([{ id: 7, title: "レポート", due, course: "" }]),
    ntt: JSON.stringify([{ w: 1, s: 1260, cid: 3, name: "統計学", url: "https://moodle.example/a" }]) });
  const t = at(2026, 12, 21, 21, 0);   // 月曜21時：授業の始まりで、締切の3時間前
  assert.ok(plan(u(undefined), t, new Set()).att);
  const r = plan(u("2026-12-22"), t, new Set());
  assert.equal(r.att, null); assert.ok(r.msg);
  assert.ok(plan(u("2026-12-21"), t, new Set()).att);        // 始まる日の当日は届く
  assert.ok(plan(u("変な値"), t, new Set()).att);
});
