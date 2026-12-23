// 写真のアイコンの確かめ。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cleanPic } from "../src/index.js";
new Function(fs.readFileSync(new URL("../../lib.js", import.meta.url), "utf8"))();
const seg = (m, data) => [0xff, m, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
const jpg = (w, h, extra = []) => Buffer.from([0xff, 0xd8, ...seg(0xe0, Array(14).fill(1)), ...extra, ...seg(0xdb, Array(65).fill(9)),
  ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(40).fill(7), 0xff, 0xd9]).toString("base64");

test("写真：小さい JPEG だけ通す", () => {
  assert.ok(cleanPic(jpg(160, 160)));
  for (const d of [jpg(4000, 160), "", null, {}, "A".repeat(200), "<svg>".repeat(40), "A".repeat(50000), Buffer.from("GIF89a" + "x".repeat(200)).toString("base64")]) assert.equal(cleanPic(d), "");
});
test("位置情報などの付け足しは断る。スマホ側で取り除けば通り、絵の部分は変わらない", () => {
  const exif = seg(0xe1, [...Buffer.from("Exif\0\0GPS")]), note = seg(0xfe, [...Buffer.from("memo")]);
  assert.equal(cleanPic(jpg(160, 160, exif)), "");
  assert.equal(cleanPic(jpg(160, 160, note)), "");
  assert.equal(globalThis.KYM.bareJpeg(jpg(160, 160, [...exif, ...note])), jpg(160, 160));
});
