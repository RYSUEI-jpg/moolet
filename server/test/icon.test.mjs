// アイコンの値の確かめ。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPet } from "../src/index.js";

test("アイコン：決まった形だけ通す", () => {
  for (const i of ["neko-2", "-3", "yoru-0"]) assert.equal(cleanPet({ i }).i, i);
  for (const i of ["", undefined, "neko-9", "inu-1", "<b>-1", "neko-2x", { a: 1 }, ["neko-2x"]]) assert.ok(!("i" in cleanPet({ i })));
  assert.equal(typeof (cleanPet({ i: ["neko-2"] }).i ?? ""), "string");
});
