// 守りの部品の確かめ
import { test } from "node:test";
import assert from "node:assert/strict";
import { pushHost, net64 } from "../src/index.js";

test("通知の宛先：ブラウザの会社だけ", () => {
  for (const u of ["https://fcm.googleapis.com/fcm/send/x", "https://jmt17.google.com/fcm/send/x", "https://web.push.apple.com/x",
    "https://updates.push.services.mozilla.com/wpush/v2/x", "https://db5p.notify.windows.com/w/?token=x"]) assert.ok(pushHost(u), u);
  for (const u of ["https://example.com/", "http://fcm.googleapis.com/", "https://127.0.0.1/", "https://fcm.googleapis.com.evil.test/", "https://evilpush.apple.com/",
    "https://fcm.googleapis.com:8443/", "https://fcm.googleapis.com@evil.test/", "https://www.google.com/url?q=/fcm/", "x"]) assert.ok(!pushHost(u), u);
});
test("IPv6 は前半でまとめる", () => {
  assert.equal(net64("2001:db8:1:2:3:4:5:6"), net64("2001:DB8:1:2::9"));
  assert.notEqual(net64("2001:db8:1:2::1"), net64("2001:db8:1:3::1"));
  assert.equal(net64("2001:db8::1"), "2001:db8:0:0");
});
