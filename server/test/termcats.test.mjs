// 今学期の授業の分類の決め方。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
new Function(fs.readFileSync(new URL("../../lib.js", import.meta.url), "utf8"))();
const at = (y, m, d) => new Date(y, m - 1, d, 12);
const c = (cat, end = at(2027, 3, 31)) => ({ coursecategory: cat, enddate: end / 1000 });
const go = (all, ev, prev, now) => { const r = globalThis.KYM.termCats(all, ev, prev, now); return [[...r.cats].sort(), r.guess]; };
test("締切がなくても、名前が今の学期の分類は残る", () => {
  const all = [c("お知らせ"), c("2026前期講義", at(2026, 9, 30)), c("2026後期演習"), c("2026後期講義"), c("2025後期講義", at(2026, 3, 31))];
  assert.deepEqual(go(all, [], [], at(2027, 2, 20)), [["2026後期演習", "2026後期講義"], false]);
  assert.deepEqual(go(all, [], [], at(2026, 5, 1)), [["2026前期講義"], false]);
});
test("名前に学期がない大学でも、同じ学期に前に決めた分類は残る", () => {
  const all = [c("お知らせ"), c("経済学部"), c("共通科目")];
  assert.deepEqual(go(all, ["共通科目"], ["経済学部", "共通科目"], at(2026, 12, 24)), [["共通科目", "経済学部"], false]);
  assert.deepEqual(go(all, [], ["経済学部"], at(2027, 2, 20)), [["経済学部"], false]);
});
test("手がかりが何もないときだけ、1つ仮に選ぶ。年度だけの名前では決めない", () => {
  assert.deepEqual(go([c("経済学部"), c("共通科目")], [], [], at(2027, 4, 2)), [[], true]);
  assert.deepEqual(go([c("経済学部", at(2027, 9, 30)), c("共通科目", at(2027, 9, 30))], [], [], at(2027, 4, 2)), [["経済学部"], true]);
  assert.deepEqual(go([c("2026年度")], [null, undefined], [], at(2026, 12, 1)), [["2026年度"], true]);
});
