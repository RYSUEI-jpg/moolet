// 通知の暗号化を、受け取る側（ブラウザ役）で解いて確かめる。実行: node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { sendPush, b64u } from "../src/webpush.js";

const te = new TextEncoder();
const hmac = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC",
  await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), d));
const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; p.forEach((x) => { o.set(x, i); i += x.length; }); return o; };

test("ブラウザ役が本文を解ける・VAPIDの署名が正しい", async () => {
  // ブラウザ役の鍵
  const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  // サーバーの VAPID 鍵
  const v = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const env = { VAPID_SUBJECT: "https://moolet.pages.dev/", VAPID_PUBLIC: b64u.enc(await crypto.subtle.exportKey("raw", v.publicKey)),
    VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey("jwk", v.privateKey)) };

  let got;
  globalThis.fetch = async (url, init) => { got = { url, init }; return { status: 201 }; };
  const st = await sendPush({ endpoint: "https://push.example.test/abc", keys: { p256dh: b64u.enc(uaPub), auth: b64u.enc(auth) } },
    { title: "締切", body: "テスト" }, env);
  assert.equal(st, 201);

  // 本文を解く（RFC 8291）
  const body = new Uint8Array(got.init.body);
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), cat(te.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce },
    await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
  assert.equal(pt[pt.length - 1], 2);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(pt.slice(0, -1))), { title: "締切", body: "テスト" });

  // VAPID の署名を公開鍵で確かめる
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(got.init.headers.Authorization);
  assert.ok(m);
  assert.equal(m[4], env.VAPID_PUBLIC);
  assert.equal(JSON.parse(new TextDecoder().decode(b64u.dec(m[2]))).aud, "https://push.example.test");
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, v.publicKey, b64u.dec(m[3]), te.encode(m[1] + "." + m[2]));
  assert.ok(ok);
});
