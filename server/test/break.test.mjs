// 長い休みの声かけの時期。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
new Function(fs.readFileSync(new URL("../../lib.js", import.meta.url), "utf8"))();
const k = (y, m, d) => (globalThis.KYM.breakOf(new Date(y, m - 1, d, 12)) || {}).key || "";
test("年末年始は 12/29〜1/3", () => {
  const n = (y, m, d) => globalThis.KYM.newYear(new Date(y, m - 1, d, 12));
  assert.deepEqual([n(2026, 12, 28), n(2026, 12, 29), n(2026, 12, 31), n(2027, 1, 1), n(2027, 1, 3), n(2027, 1, 4), n(2027, 7, 1)], [false, true, true, true, true, false, false]);
});
test("休みの前だけ声をかける。冬休みは年をまたいでも同じ休み", () => {
  assert.deepEqual([k(2026, 12, 14), k(2026, 12, 15), k(2026, 12, 31), k(2027, 1, 3), k(2027, 1, 4)], ["", "2026-winter", "2026-winter", "2026-winter", ""]);
  assert.deepEqual([k(2027, 1, 24), k(2027, 1, 25), k(2027, 3, 20), k(2027, 3, 21)], ["", "2027-spring", "2027-spring", ""]);
  assert.deepEqual([k(2027, 7, 24), k(2027, 7, 25), k(2027, 9, 10), k(2027, 9, 11), k(2027, 11, 1)], ["", "2027-summer", "2027-summer", "", ""]);
});
