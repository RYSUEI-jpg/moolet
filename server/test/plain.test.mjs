// Moodle の名前の書き方（&amp; など）を元の字に戻す（lib.js の plain。v0.9.138）
import test from "node:test";
import assert from "node:assert/strict";
import "../../lib.js";
const { plain } = globalThis.KYM;

test("Moodle の書き方を元の字に戻す", () => {
  assert.equal(plain("M&amp;A戦略論"), "M&A戦略論");
  assert.equal(plain("会計学 &lt;基礎&gt;"), "会計学 <基礎>");
  assert.equal(plain("&quot;A&quot; &#039;B&#39; &#x3042;"), "\"A\" 'B' あ");
});
test("ふつうの名前・1回だけ戻す・空", () => {
  assert.equal(plain("統計学Ⅱ（月1）"), "統計学Ⅱ（月1）");
  assert.equal(plain("Q&A と R&D"), "Q&A と R&D");
  assert.equal(plain("&amp;lt;"), "&lt;");
  assert.equal(plain("&unknown; &"), "&unknown; &");
  assert.equal(plain(null), ""); assert.equal(plain(undefined), ""); assert.equal(plain(12), "12");
});
