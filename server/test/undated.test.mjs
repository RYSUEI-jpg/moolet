// 締切が利用制限で決められている課題の拾い方。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
new Function(fs.readFileSync(new URL("../../lib.js", import.meta.url), "utf8"))();
const { undated } = globalThis.KYM;
const closed = (id, name, d) => ({ id, name, modname: "feedback", uservisible: false, availabilityinfo: `<div><strong>${d}</strong> まで利用可能</div>` });
const open = (id, name, x = {}) => ({ id, name, modname: "feedback", uservisible: true, url: "https://x/" + id, ...x });

const A = [closed(1, "第8回事前学修課題", "2026年 11月 25日 14:50"), closed(2, "第8回事後学修課題", "2026年 12月 2日 14:50")];
test("閉じた課題の締切が同じ曜日・時刻なら、それを添えて開いている課題を出す", () => {
  const r = undated([{ modules: [...A, open(3, "第11回事後学修課題"), open(4, "第11回講義資料", { modname: "resource" })] }]);
  assert.deepEqual(r, { open: [{ id: "m3", title: "第11回事後学修課題", url: "https://x/3" }], past: "水 14:50" });
});
test("締切の日付があるもの・完了したもの・出席は出さない", () => {
  const r = undated([{ modules: [...A, open(5, "a", { dates: [{ dataid: "timeclose", timestamp: 1 }] }), open(6, "b", { completiondata: { state: 1 } }), open(7, "出席"),
    open(8, "c", { dates: [{ dataid: "timeopen", timestamp: 1 }], completiondata: { state: 0 } })] }]);
  assert.deepEqual(r.open.map((x) => x.id), ["m8"]);
});
test("この決め方をしていない授業は何も出さない／曜日がばらばらなら時刻は出さない", () => {
  assert.deepEqual(undated([{ modules: [open(1, "x"), { ...closed(2, "y", ""), availabilityinfo: "2026年 1月 5日 から利用可能" }] }]), { open: [], past: "" });
  assert.equal(undated([{ modules: [A[0], closed(3, "z", "2026年 12月 3日 23:59"), open(4, "w")] }]).past, "");
  assert.deepEqual(undated(undefined), { open: [], past: "" });
});
