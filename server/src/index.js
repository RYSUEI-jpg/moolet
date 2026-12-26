// Moolet サーバー：締切の通知とフレンド（時間割の見せ合い）
// 大学のパスワードとMoodleの合鍵は受け取らない。本人が送った名前・時間割・締切・通知設定だけを置く。
import { sendPush } from "./webpush.js";

const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 見間違えやすい 0 O 1 I L を除く
const MAX_FRIENDS = 100;
const MAX_GROUPS = 20, MAX_MEMBERS = 30, MAX_REQ = 50;
const H = 3600 * 1000;

/* ---------- 小物 ---------- */
const rand = (n, abc) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => abc[b % abc.length]).join("");
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const str = (v, max) => String(v == null ? "" : v).slice(0, max);

function cors(req, env) {
  const o = req.headers.get("Origin") || "";
  const ok = (env.ALLOW_ORIGINS || "").split(",").includes(o);
  return ok ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : {};
}
const json = (data, status, req, env) => new Response(JSON.stringify(data), {
  status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(req, env) },
});
const ng = (msg, status, req, env) => json({ error: msg }, status, req, env);

// 送られてきたデータを、決まった形・大きさに切りそろえる
function cleanTT(tt) {
  if (!Array.isArray(tt)) return [];
  return tt.slice(0, 60).map((x) => ({
    d: Math.max(0, Math.min(6, x.d | 0)), p: Math.max(1, Math.min(8, x.p | 0)),
    cid: x.cid | 0, name: str(x.name, 80),
  })).filter((x) => x.name);
}
// v0.9.102 昔とった授業（フレンドに見せると決めた人だけ）[{tm:"2026-1", name, cid}]
function cleanPast(a) {
  if (!Array.isArray(a)) return [];
  return a.slice(0, 200).map((x) => ({ tm: /^\d{4}-[12]$/.test(x && x.tm) ? x.tm : "", name: str(x && x.name, 80), cid: (x && x.cid) | 0 }))
    .filter((x) => x.tm && x.name);
}
function cleanDL(dl) {
  if (!Array.isArray(dl)) return [];
  return dl.slice(0, 100).map((x) => ({ id: x.id | 0, title: str(x.title, 120), due: x.due | 0, course: str(x.course, 80) }))
    .filter((x) => x.title && x.due > 0);
}
const PERSONAS = ["yasashii", "tomo", "koibito", "tsundere", "omome", "shachiku", "shitsuji", "kansai"];
const isDay = (v) => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
function cleanPrefs(p) {
  p = p || {};
  return { day1: !!p.day1, h3: !!p.h3, h1: !!p.h1, morning: !!p.morning, freq: p.freq !== false,
    att: !!p.att, voice: p.voice !== false,                       // 出席の通知／相棒の口調で届く
    ...(isDay(p.back) ? { back: p.back } : {}),                    // 長い休み：この日の授業から、また出席を知らせる（v0.9.134）
    my: cleanMy(p.my),                                             // 自分で決めた時刻（0時からの分、3つまで。v0.9.55）
    bn: str(p.bn, 10).trim(), ps: PERSONAS.includes(p.ps) ? p.ps : "tomo" };   // 相棒の名前と性格
}
function cleanMy(a) {
  if (!Array.isArray(a)) return [];
  return [...new Set(a.map((x) => x | 0).filter((x) => x >= 0 && x < 1440))].sort((x, y) => x - y).slice(0, 3);
}
// 出席の通知用の時間割：w＝曜日（0＝日）、s＝始まる時刻（0時からの分）、url＝Moodle の出席の画面
function cleanNTT(a) {
  if (!Array.isArray(a)) return [];
  return a.slice(0, 40).map((x) => ({
    w: Math.max(0, Math.min(6, x.w | 0)), s: Math.max(0, Math.min(1439, x.s | 0)), cid: x.cid | 0,
    name: str(x.name, 80), url: typeof x.url === "string" && /^https:\/\//.test(x.url) ? x.url.slice(0, 500) : "",
  })).filter((x) => x.name && x.url);
}
// 通知の宛先は、ブラウザの会社の通知サーバーだけ（このサーバーから好きな所へ送らせない。v0.9.128）
export function pushHost(u) {
  let x; try { x = new URL(u); } catch (e) { return false; }
  if (x.protocol !== "https:" || x.port || x.username || x.password) return false;
  const h = x.hostname;
  return h === "fcm.googleapis.com" || (h.endsWith(".google.com") && x.pathname.startsWith("/fcm/")) || h.endsWith(".push.apple.com")
    || h.endsWith(".push.services.mozilla.com") || h.endsWith(".notify.windows.com");
}
function cleanPush(s) {
  if (!s || typeof s.endpoint !== "string" || !pushHost(s.endpoint) || !s.keys) return null;
  return { endpoint: s.endpoint.slice(0, 1000), keys: { p256dh: str(s.keys.p256dh, 200), auth: str(s.keys.auth, 100) } };
}

async function auth(req, env) {
  const m = /^Bearer ([A-Za-z0-9]+)\.([A-Za-z0-9]+)$/.exec(req.headers.get("Authorization") || "");
  if (!m) return null;
  const u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(m[1]).first();
  if (!u || u.secret_hash !== await sha(m[2])) return null;
  return u;
}
// 相棒となでた回数（月ごと）。b＝相棒の種類、m＝何月の分か、n＝その月になでた回数
const BUDDIES = ["m", "neko", "me", "tuno", "yoru"];
const ICON = new RegExp(`^(${BUDDIES.join("|")})?-[0-5]$`);
export const cleanPet = (p) => {
  p = p && typeof p === "object" ? p : {};
  return {
    ...(p.h ? { h: 1 } : {}),   // v0.9.105 ランキングに出ない人
    b: BUDDIES.includes(p.b) ? p.b : "m",
    m: /^\d{4}-\d{2}$/.test(p.m) ? p.m : "",
    n: Math.max(0, Math.min(1e6, Math.floor(Number(p.n) || 0))),
    l: Math.max(1, Math.min(999, Math.floor(Number(p.l) || 1))),   // v0.9.95 相棒との仲良し度のレベル
    ...(typeof p.i === "string" && ICON.test(p.i) ? { i: p.i } : {}),   // v0.9.131 アイコン「相棒の種類-地の色」。種類が空なら頭文字
  };
};
const petOf = (u) => { try { return cleanPet(JSON.parse(u.pet || "{}")); } catch { return cleanPet({}); } };
const pubMe = (u) => ({ id: u.id, code: u.code, name: u.name, prefs: JSON.parse(u.prefs), push: !!u.push });

async function newCode(env) {
  for (let i = 0; i < 5; i++) {
    const c = rand(8, CODE_ABC);
    if (!await env.DB.prepare("SELECT 1 FROM users WHERE code = ?").bind(c).first()) return c;
  }
  throw new Error("code");
}

/* ---------- 申請が届いたことを知らせる ---------- */
async function notifyRequest(env, to, from, fromName) {
  try {
    const u = await env.DB.prepare("SELECT push, prefs FROM users WHERE id = ?").bind(to).first();
    if (!u || !u.push || JSON.parse(u.prefs || "{}").freq === false) return;
    // 同じ人からは1日1回、全部で1日10回まで（申請と取り消しのくり返しで鳴らし続けられないように。v0.9.128）
    const now = Date.now(), n = await env.DB.prepare("SELECT COUNT(*) AS n FROM sent WHERE user = ? AND key LIKE 'fr:%' AND at > ?").bind(to, now - 24 * H).first();
    if (n.n >= 10) return;
    const r = await env.DB.prepare("INSERT INTO sent (user, key, at) VALUES (?1, ?2, ?3) ON CONFLICT (user, key) DO UPDATE SET at = excluded.at WHERE sent.at <= ?4").bind(to, "fr:" + from, now, now - 24 * H).run();
    if (!r.meta.changes) return;
    await sendPush(JSON.parse(u.push), { title: "友だち申請が届きました", body: `${fromName}さんから友だち申請が届いています。開いて承認するか選んでください。`, url: "./#fr", tag: "moolet-freq" }, env);
  } catch (e) { console.log("freq push", e.message); }
}

/* ---------- 友だちになる（申請を消して、お互いをつなぐ） ---------- */
async function befriend(env, a, b, now) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM friends WHERE a = ?").bind(a).first();
  if (n.n >= MAX_FRIENDS) return `友だちは${MAX_FRIENDS}人までです`;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM freq WHERE (src = ? AND dst = ?) OR (src = ? AND dst = ?)").bind(a, b, b, a),
    env.DB.prepare("INSERT OR IGNORE INTO friends (a, b, created) VALUES (?, ?, ?)").bind(a, b, now),
    env.DB.prepare("INSERT OR IGNORE INTO friends (a, b, created) VALUES (?, ?, ?)").bind(b, a, now),
  ]);
  return "";
}

/* ---------- 申請を送る（f＝相手。コードでも、同じグループの人からでも） ---------- */
async function requestTo(req, env, me, f, now) {
  const pub = { id: f.id, name: f.name, tt: [], updated: 0 };
  if (await env.DB.prepare("SELECT 1 FROM friends WHERE a = ? AND b = ?").bind(me.id, f.id).first())
    return json({ ...pub, tt: JSON.parse(f.tt), updated: f.updated, friend: true }, 200, req, env);
  if (await env.DB.prepare("SELECT 1 FROM freq WHERE src = ? AND dst = ?").bind(f.id, me.id).first()) {
    const r = await befriend(env, me.id, f.id, now);
    if (r) return ng(r, 400, req, env);
    return json({ ...pub, tt: JSON.parse(f.tt), updated: f.updated, friend: true }, 200, req, env);
  }
  // ブロックされていても、申請した人には「申請しました」と同じに見せる（ブロックを知らせない）
  if (!await env.DB.prepare("SELECT 1 FROM blocks WHERE a = ? AND b = ?").bind(f.id, me.id).first()) {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM freq WHERE src = ?").bind(me.id).first();
    if (n.n >= MAX_REQ) return ng(`申請中は${MAX_REQ}人までです`, 400, req, env);
    const r = await env.DB.prepare("INSERT OR IGNORE INTO freq (src, dst, created) VALUES (?, ?, ?)").bind(me.id, f.id, now).run();
    // 新しい申請なら、相手に通知する（通知を使っていて、「フレンド申請」を切っていない人だけ）
    if (r.meta && r.meta.changes) await notifyRequest(env, f.id, me.id, me.name);
  }
  return json({ ...pub, pending: true }, 200, req, env);
}

/* ---------- グループの小物 ---------- */
// 自分が入っている・招待されているグループ。時間割は「参加中」の人どうしにだけ見せる
// 自分をブロックした人の時間割は空で返す（hid。時間割を入れていない人と同じ見え方で、ブロックは知らせない。v0.9.127）
async function myGroups(env, uid) {
  const rs = await env.DB.prepare(
    `SELECT g.id, g.name, m2.user, m2.state, m2.role, m2.inviter AS inv, u.name AS uname, u.tt, u.pet, u.updated, m1.state AS mystate,
       EXISTS (SELECT 1 FROM blocks k WHERE k.a = m2.user AND k.b = m1.user) AS hid
     FROM gmembers m1 JOIN groups g ON g.id = m1.g JOIN gmembers m2 ON m2.g = g.id JOIN users u ON u.id = m2.user
     WHERE m1.user = ? ORDER BY g.created, m2.at`).bind(uid).all();
  const out = new Map();
  for (const r of rs.results) {
    if (!out.has(r.id)) out.set(r.id, { id: r.id, name: r.name, state: r.mystate, members: [] });
    const g = out.get(r.id);
    const show = r.mystate === "in" && r.state === "in";
    g.members.push({ id: r.user, name: r.uname, icon: show ? petOf(r).i || "" : "", state: r.state, lead: r.role === "lead", tt: show && !r.hid ? JSON.parse(r.tt) : [], updated: show ? r.updated : 0 });
    if (r.user === uid && r.inv) g.by = r.inv;
  }
  for (const g of out.values()) if (g.by) { const b = g.members.find((m) => m.id === g.by); g.byName = b ? b.name : ""; delete g.by; }
  return [...out.values()];
}
// 招待できるのは自分の友だちだけ。エラーなら文を返す
const cleanIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map((x) => str(x, 40)))];
async function checkInvite(env, me, ids, have) {
  ids = cleanIds(ids);
  if (!ids.length) return "";
  if (have + ids.length > MAX_MEMBERS - (have ? 0 : 1)) return `グループは${MAX_MEMBERS}人までです`;
  const ok = (await env.DB.prepare(`SELECT b FROM friends WHERE a = ? AND b IN (${ids.map(() => "?").join(",")})`).bind(me.id, ...ids).all()).results;
  return ok.length !== ids.length ? "友だちでない人は招待できません" : "";
}
async function invite(env, me, g, ids, now) {
  ids = cleanIds(ids);
  if (!ids.length) return "";
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM gmembers WHERE g = ?").bind(g).first();
  const bad = await checkInvite(env, me, ids, n.n);
  if (bad) return bad;
  const ok = ids;
  await env.DB.batch(ok.map((id) => env.DB.prepare("INSERT OR IGNORE INTO gmembers (g, user, state, inviter, at) VALUES (?, ?, 'inv', ?, ?)").bind(g, id, me.id, now)));
  await env.DB.prepare("UPDATE groups SET updated = ? WHERE id = ?").bind(now, g).run();
  return "";
}
// 参加中の人がいなくなったグループを消す
async function dropEmptyGroups(env) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM gmembers WHERE g NOT IN (SELECT g FROM gmembers WHERE state = 'in')"),
    env.DB.prepare("DELETE FROM groups WHERE id NOT IN (SELECT g FROM gmembers)"),
    // リーダーがいなくなったグループは、いちばん前から参加している人をリーダーにする（v0.9.119）
    env.DB.prepare(`UPDATE gmembers SET role = 'lead' WHERE state = 'in'
      AND NOT EXISTS (SELECT 1 FROM gmembers l WHERE l.g = gmembers.g AND l.state = 'in' AND l.role = 'lead')
      AND user = (SELECT o.user FROM gmembers o WHERE o.g = gmembers.g AND o.state = 'in' ORDER BY o.at, o.user LIMIT 1)`),
  ]);
}

// 1人分のデータとつながりを全部消す
async function wipeUser(env, id) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM friends WHERE a = ? OR b = ?").bind(id, id),
    env.DB.prepare("DELETE FROM gmembers WHERE user = ?").bind(id),
    env.DB.prepare("DELETE FROM freq WHERE src = ? OR dst = ?").bind(id, id),
    env.DB.prepare("DELETE FROM blocks WHERE a = ? OR b = ?").bind(id, id),
    env.DB.prepare("DELETE FROM sent WHERE user = ? OR key = ?").bind(id, "fr:" + id),
    env.DB.prepare("DELETE FROM inbox WHERE uid = ?").bind(id),
    env.DB.prepare("DELETE FROM msgs WHERE uid = ?").bind(id),
    env.DB.prepare("DELETE FROM reports WHERE uid = ?").bind(id),
    env.DB.prepare("DELETE FROM pics WHERE uid = ?").bind(id),
    env.DB.prepare("DELETE FROM picrep WHERE uid = ? OR src = ?").bind(id, id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
  ]);
  await dropEmptyGroups(env);
}

/* ---------- 写真のアイコン（v0.9.133） ----------
   見せるのは承認した友だちだけ。グループ・申請中・授業チャットには渡さない */
const PIC_MAX = 40000, PIC_KEEP = 30 * 24 * H;
// JPEG で、縦横が256以下のものだけ通す。位置情報などの付け足し（APP1〜・コメント）が残っていたら断る
export function cleanPic(d) {
  if (typeof d !== "string" || d.length < 100 || d.length > PIC_MAX || !/^[A-Za-z0-9+/]+={0,2}$/.test(d)) return "";
  let b;
  try { b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); } catch (e) { return ""; }
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return "";
  let i = 2, size = false;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return "";
    const m = b[i + 1], len = b[i + 2] * 256 + b[i + 3];
    if ((m >= 0xe1 && m <= 0xef && m !== 0xe2) || m === 0xfe || len < 2) return "";   // e2＝色の情報は残してよい
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      const h = b[i + 5] * 256 + b[i + 6], w = b[i + 7] * 256 + b[i + 8];
      if (!h || !w || h > 256 || w > 256) return "";
      size = true;
    }
    if (m === 0xda) return size ? d : "";
    i += 2 + len;
  }
  return "";
}
async function pic(req, env, me, body, now) {
  if (req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM pics WHERE uid = ?").bind(me.id).run();
    return json({ ok: true }, 200, req, env);
  }
  if (req.method !== "PUT") return ng("見つかりません", 404, req, env);
  if (!me.name) return ng("先にフレンドを始めてください", 400, req, env);
  const d = cleanPic(body.d);
  if (!d) return ng("この写真は使えませんでした。別の写真で試してください", 400, req, env);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM picrep WHERE uid = ? AND at > ?").bind(me.id, now - PIC_KEEP).first();
  if (n.n >= HIDE_AT) return ng("通報があったため、しばらく写真を使えません", 403, req, env);
  await env.DB.prepare("INSERT INTO pics (uid, d, at) VALUES (?, ?, ?) ON CONFLICT (uid) DO UPDATE SET d = excluded.d, at = excluded.at").bind(me.id, d, now).run();
  return json({ ok: true, pv: now }, 200, req, env);
}
// 友だちの写真を見る・通報する
async function friendPic(req, env, me, other, report, now) {
  if (!await env.DB.prepare("SELECT 1 FROM friends WHERE a = ? AND b = ?").bind(me.id, other).first()) return ng("見つかりません", 404, req, env);
  if (report) {
    await env.DB.prepare("INSERT INTO picrep (uid, src, at) VALUES (?, ?, ?) ON CONFLICT (uid, src) DO UPDATE SET at = excluded.at").bind(other, me.id, now).run();
    await env.DB.prepare("DELETE FROM pics WHERE uid = ?1 AND (SELECT COUNT(*) FROM picrep WHERE uid = ?1 AND at > ?2) >= ?3").bind(other, now - PIC_KEEP, HIDE_AT).run();
    return json({ ok: true }, 200, req, env);
  }
  const p = await env.DB.prepare("SELECT d, at FROM pics WHERE uid = ?1 AND NOT EXISTS (SELECT 1 FROM picrep WHERE uid = ?1 AND src = ?2)").bind(other, me.id).first();
  return p ? json({ d: p.d, pv: p.at }, 200, req, env) : ng("見つかりません", 404, req, env);
}

/* ---------- 授業チャット（v0.9.122） ----------
   部屋＝Moodle のアドレス＋授業の番号。期間（CHAT_FROM〜CHAT_TO、日本時間）の間だけ書ける。
   その授業を取っているかはサーバーでは確かめられない（Moodle の合鍵を受け取らないため） */
const MAX_MSG = 300, MSG_PER_MIN = 8, HIDE_AT = 3, REPORT_AGE = 24 * H, CHAT_KEEP = 7 * 24 * H;
function chatTime(env, now) {
  const day = (v, plus) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? Date.parse(v + "T00:00:00Z") - 9 * H + plus : 0);
  const from = day(env.CHAT_FROM, 0), to = day(env.CHAT_TO, 24 * H);
  return { from, to, open: !!from && !!to && now >= from && now < to, show: !!from && !!to && now >= from && now < to + CHAT_KEEP };
}
const cleanRoom = (site, cid) => { const t = String(site || "").toLowerCase(); return /^[a-z0-9.-]{3,100}$/.test(t) && Number.isInteger(cid) && cid > 0 ? t + ":" + cid : ""; };
// 部屋の中だけの目印。友だちが id から「この発言はあの人」と突き止められないよう、本人の鍵のハッシュを混ぜる
const whoIn = async (room, uid, hash) => (await sha(room + "|" + uid + "|" + hash)).slice(0, 12);
async function chat(req, env, me, url, body, now) {
  const path = url.pathname, t = chatTime(env, now);
  // 部屋の一覧：それぞれの最後の発言
  if (path === "/api/chat/rooms" && req.method === "POST") {
    const ids = [...new Set((Array.isArray(body.cids) ? body.cids : []).slice(0, 40))].map((c) => cleanRoom(body.site, c)).filter(Boolean);
    if (!ids.length || !t.show) return json([], 200, req, env);
    const rs = await env.DB.prepare(`SELECT m.id, m.room, m.nick, m.body, m.at, m.uid, u.secret_hash AS h FROM msgs m JOIN users u ON u.id = m.uid WHERE m.id IN (SELECT MAX(id) FROM msgs WHERE hidden = 0 AND room IN (${ids.map(() => "?").join(",")}) GROUP BY room)`).bind(...ids).all();
    return json(await Promise.all(rs.results.map(async (r) => ({ cid: +r.room.split(":").pop(), id: r.id, who: await whoIn(r.room, r.uid, r.h), nick: r.nick, body: r.body.slice(0, 60), at: r.at, me: r.uid === me.id }))), 200, req, env);
  }
  // やめる：自分の発言を全部消す
  if (path === "/api/chat/me" && req.method === "DELETE") {
    await env.DB.batch([env.DB.prepare("DELETE FROM msgs WHERE uid = ?").bind(me.id), env.DB.prepare("DELETE FROM reports WHERE uid = ?").bind(me.id)]);
    return json({ ok: true }, 200, req, env);
  }
  const mm = /^\/api\/chat\/msg\/(\d{1,12})(\/report)?$/.exec(path);
  if (mm) {
    const id = +mm[1];
    if (!mm[2] && req.method === "DELETE") {
      const r = await env.DB.prepare("DELETE FROM msgs WHERE id = ? AND uid = ?").bind(id, me.id).run();
      return r.meta.changes ? json({ ok: true }, 200, req, env) : ng("その発言は消せません", 404, req, env);
    }
    // 編集：本人の、まだ消えていない発言だけ。期間中だけ。「編集済み」が付く（v0.9.129）
    if (!mm[2] && req.method === "PUT") {
      if (!t.open) return ng("いまはチャットの期間ではありません", 403, req, env);
      const text = str(body.body, MAX_MSG).trim();
      if (!text) return ng("内容を入れてください", 400, req, env);
      const r = await env.DB.prepare("UPDATE msgs SET edited = CASE WHEN body = ?1 THEN edited ELSE 1 END, body = ?1 WHERE id = ?2 AND uid = ?3 AND hidden = 0").bind(text, id, me.id).run();
      return r.meta.changes ? json({ ok: true }, 200, req, env) : ng("その発言は編集できません", 404, req, env);
    }
    if (mm[2] && req.method === "POST") {
      const m = await env.DB.prepare("SELECT uid FROM msgs WHERE id = ?").bind(id).first();
      if (!m || m.uid === me.id) return ng("その発言は通報できません", 404, req, env);
      await env.DB.prepare("INSERT INTO reports (msg, uid, at) VALUES (?, ?, ?) ON CONFLICT (msg, uid) DO UPDATE SET at = excluded.at").bind(id, me.id, now).run();
      // 登録から24時間たっていない人の通報は数えない（使い捨ての登録で発言を消されないように。v0.9.127）
      await env.DB.prepare("UPDATE msgs SET hidden = 1 WHERE id = ?1 AND (SELECT COUNT(*) FROM reports r JOIN users u ON u.id = r.uid WHERE r.msg = ?1 AND r.at - u.created >= ?3) >= ?2").bind(id, HIDE_AT, REPORT_AGE).run();
      return json({ ok: true }, 200, req, env);
    }
  }
  if (path === "/api/chat" && req.method === "GET") {
    const room = cleanRoom(url.searchParams.get("site"), +url.searchParams.get("cid"));
    if (!room) return ng("授業が分かりません", 400, req, env);
    if (!t.show) return json({ ...t, msgs: [] }, 200, req, env);
    const rs = await env.DB.prepare("SELECT m.id, m.uid, m.nick, m.body, m.at, m.edited, u.secret_hash AS h FROM msgs m JOIN users u ON u.id = m.uid WHERE m.room = ? AND m.hidden = 0 ORDER BY m.id DESC LIMIT 100").bind(room).all();
    const who = new Map();
    for (const r of rs.results) if (!who.has(r.uid)) who.set(r.uid, await whoIn(room, r.uid, r.h));
    return json({ ...t, msgs: rs.results.reverse().map((r) => ({ id: r.id, who: who.get(r.uid), nick: r.nick, body: r.body, at: r.at, ...(r.edited ? { ed: true } : {}), me: r.uid === me.id })) }, 200, req, env);
  }
  if (path === "/api/chat" && req.method === "POST") {
    if (!t.open) return ng("いまはチャットの期間ではありません", 403, req, env);
    const room = cleanRoom(body.site, body.cid), nick = str(body.nick, 20).trim(), text = str(body.body, MAX_MSG).trim();
    if (!room) return ng("授業が分かりません", 400, req, env);
    if (!nick || !text) return ng("名前と内容を入れてください", 400, req, env);
    // 連投の制限と書き込みを1つの文で（同時に送られてもすり抜けない）
    const r = await env.DB.prepare("INSERT INTO msgs (room, uid, nick, body, at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM msgs WHERE uid = ?2 AND at > ?6) < ?7")
      .bind(room, me.id, nick, text, now, now - 60000, MSG_PER_MIN).run();
    if (!r.meta.changes) return ng("続けて送りすぎです。1分ほど待ってください", 429, req, env);
    return json({ id: r.meta.last_row_id }, 200, req, env);
  }
  return ng("見つかりません", 404, req, env);
}

/* ---------- 問い合わせと、アプリを消したあとの削除の依頼（v0.9.109） ---------- */
const DAY = 24 * H, WAIT_DEL = 30 * DAY, KEEP_ASK = 180 * DAY, KEEP_USER = 365 * DAY, MAX_INBOX_DAY = 300;
// 同じ接続元からの1日の回数（大学のWi-Fiは大勢が同じ接続元に見えるので、登録は多めに許す。v0.9.128）
const MAX_IP = { reg: 100, ask: 10 };
// 接続元の住所そのものは置かない。日ごとに変わる、元に戻せない符号だけを置き、2日で消す
async function tooMany(req, env, kind, now) {
  const ip = req.headers.get("CF-Connecting-IP") || "";
  if (!ip) return false;
  const net = ip.includes(":") ? net64(ip) : ip, day = Math.floor((now + 9 * H) / DAY);
  try {
    const k = kind + ":" + (await sha(["rl", env.VAPID_PRIVATE, day, kind, net].join("|"))).slice(0, 32);
    const r = await env.DB.prepare("INSERT INTO hits (k, n, at) VALUES (?, 1, ?) ON CONFLICT (k) DO UPDATE SET n = n + 1 RETURNING n").bind(k, now).first();
    return r.n > MAX_IP[kind];
  } catch (e) { console.log("hits", e.message); return false; }   // 数えられないときは、利用者を止めない
}
// IPv6 は1人が大量の住所を持てるので、前半（/64）でまとめる
export function net64(ip) {
  const [a, b] = ip.toLowerCase().split("::"), l = a ? a.split(":") : [], r = b ? b.split(":") : [];
  const all = b === undefined ? l : [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill("0"), ...r];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
async function contact(req, env, body, now) {
  if (await tooMany(req, env, "ask", now)) return ng("今日はもう送れません。明日もう一度送ってください", 429, req, env);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM inbox WHERE created > ?").bind(now - DAY).first();
  if (n.n >= MAX_INBOX_DAY) return ng("いま受付が混み合っています。明日もう一度送ってください", 429, req, env);
  if (body.kind === "del") {
    const code = normCode(body.code), name = str(body.name, 20).trim();
    if (code.length !== 8 || !name) return ng("フレンドコード（8文字）と名前を入れてください", 400, req, env);
    const u = await env.DB.prepare("SELECT id, push, updated FROM users WHERE code = ? AND name = ?").bind(code, name).first();
    if (!u) return ng("このコードと名前の組み合わせは見つかりませんでした。もう消えているか、入力が違うかもしれません", 404, req, env);
    // 前の依頼のあとでアプリが使われていたら、その依頼は取りやめ。今回の依頼から数え直す（v0.9.127）
    const old = await env.DB.prepare("SELECT id, created FROM inbox WHERE kind = 'del' AND uid = ?").bind(u.id).first();
    if (old && u.updated <= old.created) return json({ ok: true }, 200, req, env);
    if (old) await env.DB.prepare("UPDATE inbox SET created = ? WHERE id = ?").bind(now, old.id).run();
    else await env.DB.prepare("INSERT INTO inbox (kind, uid, created) VALUES ('del', ?, ?)").bind(u.id, now).run();
    if (u.push) try {
      await sendPush(JSON.parse(u.push), { title: "データの削除の依頼が届きました", body: "30日後に、フレンドや通知のデータが消えます。頼んでいないときは、アプリを開けば取りやめになります。", url: "./", tag: "moolet-del" }, env);
    } catch (e) { console.log("del push", e.message); }
    return json({ ok: true }, 200, req, env);
  }
  const text = str(body.text, 1000).trim();
  if (!text) return ng("内容を入れてください", 400, req, env);
  await env.DB.prepare("INSERT INTO inbox (kind, body, reply, created) VALUES ('ask', ?, ?, ?)").bind(text, str(body.reply, 100).trim(), now).run();
  return json({ ok: true }, 200, req, env);
}
// 依頼から30日たったら消す（v0.9.127 で7日から延ばした。長い休みの間に消されないように）。その間にアプリが使われていたら、本人の依頼ではないとみて取りやめる（コードと名前は友だちも知っているため）
// 1年使われていない人のデータと、180日たった問い合わせも消す
export async function sweep(env, now) {
  const due = (await env.DB.prepare("SELECT i.id, i.uid, i.created, u.updated FROM inbox i LEFT JOIN users u ON u.id = i.uid WHERE i.kind = 'del' AND i.created < ? LIMIT 20").bind(now - WAIT_DEL).all()).results;
  for (const r of due) {
    if (r.updated != null && r.updated <= r.created) await wipeUser(env, r.uid);
    else await env.DB.prepare("DELETE FROM inbox WHERE id = ?").bind(r.id).run();
  }
  const old = (await env.DB.prepare("SELECT id FROM users WHERE updated < ? LIMIT 20").bind(now - KEEP_USER).all()).results;
  for (const r of old) await wipeUser(env, r.id);
  await env.DB.prepare("DELETE FROM inbox WHERE kind = 'ask' AND created < ?").bind(now - KEEP_ASK).run();
  try { await env.DB.prepare("DELETE FROM hits WHERE at < ?").bind(now - 24 * H).run(); } catch (e) { console.log("hits", e.message); }
  await env.DB.prepare("DELETE FROM picrep WHERE at < ? AND NOT EXISTS (SELECT 1 FROM pics p WHERE p.uid = picrep.uid)").bind(now - PIC_KEEP).run();
  // チャット：期間が終わって7日たったら全部消す
  const t = chatTime(env, now);
  if (t.to && now >= t.to + CHAT_KEEP) await env.DB.prepare("DELETE FROM msgs WHERE at < ?").bind(t.to).run();
  await env.DB.prepare("DELETE FROM reports WHERE msg NOT IN (SELECT id FROM msgs)").run();
}

/* ---------- 窓口 ---------- */
async function api(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  const now = Date.now();
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: { ...cors(req, env), "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE",
      "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Max-Age": "86400" } });
  }
  // 緊急停止（漏れたときの手順.md）。STOP=1 で公開すると、読み書きも通知も全部止まる。データは消えない
  if (env.STOP === "1") return ng("安全のため、通知・フレンド・チャットを一時的に止めています。課題と時間割は使えます", 503, req, env);

  let body = {};
  if (req.method === "POST" || req.method === "PUT") {
    const t = await req.text();
    if (t.length > 64 * 1024) return ng("大きすぎます", 413, req, env);
    try { body = t ? JSON.parse(t) : {}; } catch (e) { return ng("形が違います", 400, req, env); }
  }

  if (path === "/api/vapid" && req.method === "GET") return json({ key: env.VAPID_PUBLIC }, 200, req, env);

  // はじめて使う：端末ごとの鍵を作る（大学のIDとは無関係）
  if (path === "/api/register" && req.method === "POST") {
    if (await tooMany(req, env, "reg", now)) return ng("いま登録が混み合っています。明日もう一度試すか、大学のWi-Fiを切って試してください", 429, req, env);
    const id = rand(16, "abcdefghijklmnopqrstuvwxyz0123456789");
    const secret = rand(32, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const code = await newCode(env);
    await env.DB.prepare("INSERT INTO users (id, secret_hash, code, name, created, updated) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, await sha(secret), code, str(body.name, 20).trim(), now, now).run();
    return json({ id, secret, code }, 200, req, env);
  }

  if (path === "/api/contact" && req.method === "POST") return contact(req, env, body, now);
  if (path === "/api/chat/info" && req.method === "GET") return json(chatTime(env, now), 200, req, env);

  const me = await auth(req, env);
  if (!me) return ng("鍵が違います", 401, req, env);

  if (path === "/api/chat" || path.startsWith("/api/chat/")) return chat(req, env, me, url, body, now);

  if (path === "/api/me/pic") return pic(req, env, me, body, now);
  const pm = /^\/api\/friends\/([a-z0-9]+)\/pic(\/report)?$/.exec(path);
  if (pm && req.method === (pm[2] ? "POST" : "GET")) return friendPic(req, env, me, pm[1], !!pm[2], now);

  if (path === "/api/me") {
    if (req.method === "GET") return json(pubMe(me), 200, req, env);
    if (req.method === "PUT") {
      const set = [], val = [];
      if ("name" in body) { set.push("name = ?"); val.push(str(body.name, 20).trim()); }
      if ("tt" in body) { set.push("tt = ?"); val.push(JSON.stringify(cleanTT(body.tt))); }
      if ("past" in body) { set.push("past = ?"); val.push(JSON.stringify(cleanPast(body.past))); }
      if ("dl" in body) { set.push("dl = ?"); val.push(JSON.stringify(cleanDL(body.dl))); }
      if ("prefs" in body || "bud" in body) {
        // 相棒の名前・性格・口調は、通知の設定を送り直しても消さない
        const old = JSON.parse(me.prefs || "{}"), np = "prefs" in body ? body.prefs || {} : old, b = body.bud || {};
        set.push("prefs = ?");
        val.push(JSON.stringify(cleanPrefs({ ...np, bn: "bn" in b ? b.bn : old.bn, ps: "ps" in b ? b.ps : old.ps, voice: "voice" in np ? np.voice : old.voice })));
      }
      if ("ntt" in body) { set.push("ntt = ?"); val.push(JSON.stringify(cleanNTT(body.ntt))); }
      if ("pet" in body) { set.push("pet = ?"); val.push(JSON.stringify(cleanPet(body.pet))); }
      if ("push" in body) {
        const p = cleanPush(body.push);
        if (body.push && !p) return ng("このブラウザの通知には対応していません", 400, req, env);
        set.push("push = ?"); val.push(p ? JSON.stringify(p) : null);
      }
      if (set.length) {
        set.push("updated = ?"); val.push(now);
        await env.DB.prepare(`UPDATE users SET ${set.join(", ")} WHERE id = ?`).bind(...val, me.id).run();
      }
      const u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(me.id).first();
      return json(pubMe(u), 200, req, env);
    }
    // やめる：自分のデータと友だちのつながりを全部消す
    if (req.method === "DELETE") {
      await wipeUser(env, me.id);
      return json({ ok: true }, 200, req, env);
    }
  }

  // フレンドコードを作り直す（前のコードは使えなくなる）
  if (path === "/api/me/code" && req.method === "POST") {
    const code = await newCode(env);
    await env.DB.prepare("UPDATE users SET code = ?, updated = ? WHERE id = ?").bind(code, now, me.id).run();
    return json({ code }, 200, req, env);
  }

  if (path === "/api/friends" && req.method === "GET") {
    const rs = await env.DB.prepare(
      `SELECT u.id, u.name, u.tt, u.updated, u.pet, u.past,
         (SELECT p.at FROM pics p WHERE p.uid = u.id AND NOT EXISTS (SELECT 1 FROM picrep r WHERE r.uid = u.id AND r.src = f.a)) AS pv
       FROM friends f JOIN users u ON u.id = f.b WHERE f.a = ? ORDER BY f.created`).bind(me.id).all();
    return json(rs.results.map((u) => ({ id: u.id, name: u.name, tt: JSON.parse(u.tt), updated: u.updated, pet: petOf(u), ...(u.pv ? { pv: u.pv } : {}), past: (() => { try { return JSON.parse(u.past || "[]"); } catch { return []; } })() })), 200, req, env);
  }
  // コードを入れると申請になる。相手が承認したら友だち。相手からも申請が来ていれば、その場で友だち
  if (path === "/api/friends" && req.method === "POST") {
    const code = normCode(body.code);
    if (!me.name) return ng("先にフレンドを始めてください", 400, req, env);
    if (code.length !== 8) return ng("コードは8文字です", 400, req, env);
    const f = await env.DB.prepare("SELECT id, name, tt, updated FROM users WHERE code = ?").bind(code).first();
    if (!f || !f.name) return ng("そのコードの人は見つかりませんでした", 404, req, env);
    if (f.id === me.id) return ng("自分のコードです", 400, req, env);
    return requestTo(req, env, me, f, now);
  }
  // 届いた申請と、出した申請（名前だけ）
  if (path === "/api/friends/requests" && req.method === "GET") {
    const inc = await env.DB.prepare("SELECT u.id, u.name, q.created FROM freq q JOIN users u ON u.id = q.src WHERE q.dst = ? ORDER BY q.created DESC").bind(me.id).all();
    const out = await env.DB.prepare("SELECT u.id, u.name, q.created FROM freq q JOIN users u ON u.id = q.dst WHERE q.src = ? ORDER BY q.created DESC").bind(me.id).all();
    const bl = await env.DB.prepare("SELECT u.id, u.name FROM blocks k JOIN users u ON u.id = k.b WHERE k.a = ? ORDER BY k.created DESC").bind(me.id).all();
    return json({ in: inc.results, out: out.results, blocked: bl.results }, 200, req, env);
  }
  const rq = /^\/api\/friends\/requests\/([a-z0-9]+)(\/accept|\/block)?$/.exec(path);
  if (rq) {
    const other = rq[1];
    // 承認：届いた申請だけ
    if (rq[2] === "/accept" && req.method === "POST") {
      if (!await env.DB.prepare("SELECT 1 FROM freq WHERE src = ? AND dst = ?").bind(other, me.id).first()) return ng("その申請は見つかりませんでした", 404, req, env);
      const r = await befriend(env, me.id, other, now);
      if (r) return ng(r, 400, req, env);
      const u = await env.DB.prepare("SELECT id, name, tt, updated FROM users WHERE id = ?").bind(other).first();
      return json({ id: u.id, name: u.name, tt: JSON.parse(u.tt), updated: u.updated }, 200, req, env);
    }
    // ブロック：申請を消し、これからの申請も届かないようにする
    if (rq[2] === "/block" && req.method === "POST") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM freq WHERE (src = ? AND dst = ?) OR (src = ? AND dst = ?)").bind(other, me.id, me.id, other),
        env.DB.prepare("DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)").bind(other, me.id, me.id, other),
        env.DB.prepare("INSERT OR IGNORE INTO blocks (a, b, created) VALUES (?, ?, ?)").bind(me.id, other, now),
      ]);
      return json({ ok: true }, 200, req, env);
    }
    // 同じグループの人に申請する（v0.9.111）。お互いに「参加中」のグループがあるときだけ
    if (!rq[2] && req.method === "POST") {
      const f = await env.DB.prepare(
        `SELECT id, name, tt, updated FROM users WHERE id = ?1 AND id <> ?2 AND name <> '' AND EXISTS (
           SELECT 1 FROM gmembers x JOIN gmembers y ON y.g = x.g WHERE x.user = ?2 AND x.state = 'in' AND y.user = ?1 AND y.state = 'in')`).bind(other, me.id).first();
      if (!f) return ng("その人は見つかりませんでした", 404, req, env);
      return requestTo(req, env, me, f, now);
    }
    // 断る（届いた申請）・取り消す（出した申請）
    if (!rq[2] && req.method === "DELETE") {
      await env.DB.prepare("DELETE FROM freq WHERE (src = ? AND dst = ?) OR (src = ? AND dst = ?)").bind(other, me.id, me.id, other).run();
      return json({ ok: true }, 200, req, env);
    }
  }
  // ブロックを解除する
  const bm = /^\/api\/blocks\/([a-z0-9]+)$/.exec(path);
  if (bm && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM blocks WHERE a = ? AND b = ?").bind(me.id, bm[1]).run();
    return json({ ok: true }, 200, req, env);
  }
  // フレンドをやめる：つながりを全部切り、名前と時間割を消し、コードも作り直す（通知はそのまま）
  if (path === "/api/friends" && req.method === "DELETE") {
    const code = await newCode(env);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM friends WHERE a = ? OR b = ?").bind(me.id, me.id),
      env.DB.prepare("UPDATE users SET name = '', tt = '[]', past = '[]', pet = '{}', code = ?, updated = ? WHERE id = ?").bind(code, now, me.id),
      env.DB.prepare("DELETE FROM gmembers WHERE user = ?").bind(me.id),
      env.DB.prepare("DELETE FROM pics WHERE uid = ?").bind(me.id),
      env.DB.prepare("DELETE FROM freq WHERE src = ? OR dst = ?").bind(me.id, me.id),
    ]);
    await dropEmptyGroups(env);
    return json({ ok: true, code }, 200, req, env);
  }
  const fm = /^\/api\/friends\/([a-z0-9]+)$/.exec(path);
  if (fm && req.method === "DELETE") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(me.id, fm[1]),
      env.DB.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(fm[1], me.id),
    ]);
    return json({ ok: true }, 200, req, env);
  }

  /* ---------- グループ ---------- */
  if (path === "/api/groups" && req.method === "GET") return json(await myGroups(env, me.id), 200, req, env);
  // 作る：自分は参加中、選んだ友だちは招待中
  if (path === "/api/groups" && req.method === "POST") {
    if (!me.name) return ng("先にフレンドを始めてください", 400, req, env);
    const name = str(body.name, 20).trim();
    if (!name) return ng("グループの名前を入れてください", 400, req, env);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM gmembers WHERE user = ?").bind(me.id).first();
    if (n.n >= MAX_GROUPS) return ng(`グループは${MAX_GROUPS}個までです`, 400, req, env);
    const bad = await checkInvite(env, me, body.invite, 0);
    if (bad) return ng(bad, 400, req, env);
    const id = rand(12, "abcdefghijklmnopqrstuvwxyz0123456789");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO groups (id, name, created, updated) VALUES (?, ?, ?, ?)").bind(id, name, now, now),
      env.DB.prepare("INSERT INTO gmembers (g, user, state, inviter, role, at) VALUES (?, ?, 'in', '', 'lead', ?)").bind(id, me.id, now),
    ]);
    const r = await invite(env, me, id, body.invite, now);
    if (r) return ng(r, 400, req, env);
    return json(await myGroups(env, me.id), 200, req, env);
  }
  const gm = /^\/api\/groups\/([a-z0-9]+)(\/join|\/me)?$/.exec(path);
  if (gm) {
    const g = gm[1];
    const mine = await env.DB.prepare("SELECT state FROM gmembers WHERE g = ? AND user = ?").bind(g, me.id).first();
    if (!mine) return ng("そのグループは見つかりませんでした", 404, req, env);
    // 名前を変える・自分の友だちを招待する（参加中の人だけ）
    if (!gm[2] && req.method === "PUT") {
      if (mine.state !== "in") return ng("先に参加してください", 403, req, env);
      if ("name" in body) {
        const name = str(body.name, 20).trim();
        if (!name) return ng("グループの名前を入れてください", 400, req, env);
        await env.DB.prepare("UPDATE groups SET name = ?, updated = ? WHERE id = ?").bind(name, now, g).run();
      }
      const r = await invite(env, me, g, body.invite, now);
      if (r) return ng(r, 400, req, env);
      return json(await myGroups(env, me.id), 200, req, env);
    }
    if (gm[2] === "/join" && req.method === "POST") {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM gmembers WHERE user = ? AND state = 'in'").bind(me.id).first();
      if (n.n >= MAX_GROUPS) return ng(`グループは${MAX_GROUPS}個までです`, 400, req, env);
      await env.DB.prepare("UPDATE gmembers SET state = 'in', at = ? WHERE g = ? AND user = ?").bind(now, g, me.id).run();
      return json(await myGroups(env, me.id), 200, req, env);
    }
    // 抜ける・招待を断る（誰もいなくなったらグループごと消す）
    if (gm[2] === "/me" && req.method === "DELETE") {
      await env.DB.prepare("DELETE FROM gmembers WHERE g = ? AND user = ?").bind(g, me.id).run();
      await dropEmptyGroups(env);
      return json({ ok: true }, 200, req, env);
    }
  }

  // メンバーをグループから外す・リーダーにする／やめさせる（v0.9.119）。できるのは参加中のリーダーだけ
  const mm = /^\/api\/groups\/([a-z0-9]+)\/members\/([a-z0-9]+)$/.exec(path);
  if (mm && (req.method === "DELETE" || req.method === "PUT")) {
    const [, g, uid] = mm;
    const mine = await env.DB.prepare("SELECT state, role FROM gmembers WHERE g = ? AND user = ?").bind(g, me.id).first();
    if (!mine) return ng("そのグループは見つかりませんでした", 404, req, env);
    if (mine.state !== "in" || mine.role !== "lead") return ng("リーダーだけができます", 403, req, env);
    const t = await env.DB.prepare("SELECT state, role FROM gmembers WHERE g = ? AND user = ?").bind(g, uid).first();
    if (!t) return ng("その人はもうグループにいません", 404, req, env);
    if (req.method === "DELETE") {
      if (uid === me.id) return ng("自分は「抜ける」から抜けてください", 400, req, env);
      if (t.role === "lead") return ng("先にリーダーをやめてもらってください", 400, req, env);
      await env.DB.prepare("DELETE FROM gmembers WHERE g = ? AND user = ? AND role <> 'lead'").bind(g, uid).run();
    } else if (body.lead) {
      if (t.state !== "in") return ng("まだ参加していない人はリーダーにできません", 400, req, env);
      await env.DB.prepare("UPDATE gmembers SET role = 'lead' WHERE g = ? AND user = ?").bind(g, uid).run();
    } else {
      // 最後の1人のリーダーはやめられない（条件を1つの文に入れて、同時に押されても0人にならないように）
      const r = await env.DB.prepare("UPDATE gmembers SET role = '' WHERE g = ?1 AND user = ?2 AND (SELECT COUNT(*) FROM gmembers WHERE g = ?1 AND state = 'in' AND role = 'lead') > 1").bind(g, uid).run();
      if (!r.meta.changes) return ng("リーダーは1人以上必要です。先にほかの人をリーダーにしてください", 400, req, env);
    }
    await env.DB.prepare("UPDATE groups SET updated = ? WHERE id = ?").bind(now, g).run();
    return json(await myGroups(env, me.id), 200, req, env);
  }

  // 試しに通知を1通送る
  if (path === "/api/test-push" && req.method === "POST") {
    if (!me.push) return ng("通知が許可されていません", 400, req, env);
    const st = await sendPush(JSON.parse(me.push), voiced(JSON.parse(me.prefs || "{}"), "m", { title: "", body: "通知が届きました。締切が近づくとお知らせします。" }), env);
    return json({ status: st }, st < 300 ? 200 : 502, req, env);
  }

  return ng("見つかりません", 404, req, env);
}

/* ---------- 通知（10分ごと） ---------- */
// 日本時間の日付と時刻
const jst = (ms) => { const d = new Date(ms + 9 * H); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() }; };
const jstMidnight = (ms) => { const j = jst(ms); return Date.UTC(j.y, j.m - 1, j.d) - 9 * H; };
const DOW = ["日", "月", "火", "水", "木", "金", "土"];
// 0:00 締切は前の日の夜のこと。前の日の「24:00」と書く（アプリの K.dueAt と同じ）
const fmt = (sec) => { const j = jst(sec * 1000), mid = !j.h && !j.mi, x = mid ? jst(sec * 1000 - 1) : j; return `${x.m}/${x.d}（${DOW[x.dow]}）${mid ? "24:00" : String(j.h).padStart(2, "0") + ":" + String(j.mi).padStart(2, "0")}`; };

// 相棒の口調（通知のひとこと）。d＝締切、m＝毎朝、a＝出席
// 自分で決めた時刻のひとこと（v0.9.55）
const PLAN_V = {
  yasashii: "決めていた時間だよ。少しだけやってみよう", tomo: "決めた時間だぞ。ちょっとやろっか", koibito: "約束の時間だよ。一緒にがんばろ",
  tsundere: "あんたが決めた時間よ。…やるんでしょ", omome: "決めた時間だね。ずっと待ってたよ", shachiku: "定時…じゃなくて、決めた作業時間っす",
  shitsuji: "お決めになった時間でございます", kansai: "自分で決めた時間やで。ちょっとやろか",
};
const VOICE = {
  yasashii: { d: "締切が近いよ。ひとつずつでいいからね", m: "おはよう。今日と明日の締切を見ておこうね", a: "の時間だよ。出席、忘れないでね" },
  tomo: { d: "締切近いぞ！", m: "おはよー。今日・明日の締切だよ", a: "始まるぞ。出席押しとこ" },
  koibito: { d: "締切近いよ？終わったらいっぱいほめるね", m: "おはよ。今日の締切、一緒に確認しよ", a: "の時間だよ。出席したら教えてね" },
  tsundere: { d: "締切近いわよ。…忘れてないでしょうね", m: "…おはよ。締切くらい自分で見なさいよ", a: "始まるわよ。出席、押しなさいよね" },
  omome: { d: "締切、近いね。ちゃんと見てるからね", m: "おはよう。今日の予定、全部知ってるよ", a: "の時間だね。ちゃんと出席してね…見てるから" },
  shachiku: { d: "締切アラートっす…！巻きでいきましょう", m: "おはようございます…本日のタスク共有っす", a: "開始っす！出席の打刻お願いします！" },
  shitsuji: { d: "ご主人様、締切が迫っております", m: "おはようございます。本日と明日のご予定でございます", a: "のお時間でございます。出席をお忘れなく" },
  kansai: { d: "締切近いで！はよやり！", m: "おはようさん。今日と明日の締切やで", a: "始まるで！出席押しときや" },
};
function voiced(p, kind, msg, extra) {
  if (p.voice === false) return msg;
  const v = VOICE[p.ps] || VOICE.tomo, who = p.bn || "相棒";
  if (kind === "p") return { title: who, body: (PLAN_V[p.ps] || PLAN_V.tomo) + "\n" + msg.body };
  const line = kind === "a" ? `${extra}${/^の/.test(v.a) ? "" : "、"}${v.a}` : v[kind];
  const rest = kind === "a" || !msg.title ? msg.body : msg.title + (msg.body ? "\n" + msg.body : "");
  return { title: who, body: line + "\n" + rest };
}

// 1人分：いま送るべき通知と、その記録用の鍵を決める（テストしやすいよう外に出す）
export function plan(user, now, sentKeys) {
  const p = JSON.parse(user.prefs || "{}");
  const dl = JSON.parse(user.dl || "[]").filter((e) => e.due * 1000 > now);
  const keys = [], hits = [];
  for (const e of dl) {
    const due = e.due * 1000;
    const rules = [
      ["h1", p.h1, due - 1 * H],
      ["h3", p.h3, due - 3 * H],
      ["d1", p.day1, jstMidnight(due - 1) - 3 * H], // 前日の21時（0:00 締切は、その前の晩が締切の日）
    ];
    let hit = false;
    for (const [k, on, at] of rules) {
      const key = `${k}:${e.id}:${e.due}`;
      if (on && now >= at && !sentKeys.has(key)) { keys.push(key); hit = true; }
    }
    if (hit) hits.push(e);
  }
  let morning = null;
  const j = jst(now);
  const mKey = `m:${j.y}-${j.m}-${j.d}`;
  if (p.morning && j.h >= 8 && j.h < 11 && !sentKeys.has(mKey)) {
    keys.push(mKey);
    const end = jstMidnight(now) + 48 * H; // 明日いっぱい
    morning = dl.filter((e) => e.due * 1000 <= end);
  }
  let msg = null;
  if (hits.length) {
    hits.sort((a, b) => a.due - b.due);
    const left = hits[0].due * 1000 - now;
    // 「あと40分で締切」「あと3時間で締切」「明日締切」
    const lt = left < H ? `あと${Math.max(1, Math.round(left / 60000))}分で締切`
      : left < 24 * H ? `あと${Math.floor(left / H)}時間で締切` : "明日締切";
    msg = hits.length === 1
      ? { title: `${lt}：${hits[0].title}`, body: `${hits[0].course ? hits[0].course + "・" : ""}${fmt(hits[0].due)} まで` }
      : { title: `締切が近い課題 ${hits.length}件（いちばん近いのは${lt.replace("で締切", "").replace("明日締切", "明日")}）`,
        body: hits.slice(0, 4).map((e) => `・${e.title}（${fmt(e.due)}）`).join("\n") };
    // 朝のまとめと同じ回に重なったら、残りの締切も同じ1通に載せる（前は、まとめのほうが消えていた。v0.9.141）
    const rest = (morning || []).filter((e) => !hits.includes(e)).sort((a, b) => a.due - b.due);
    if (rest.length) msg.body += `\n今日・明日はほかに${rest.length}件\n` + rest.slice(0, 3).map((e) => `・${e.title}（${fmt(e.due)}）`).join("\n");
  } else if (morning && morning.length) {
    msg = { title: `今日・明日の締切 ${morning.length}件`, body: morning.slice(0, 4).map((e) => `・${e.title}（${fmt(e.due)}）`).join("\n") };
  }
  // ttl：古くなった通知は届けない（電源を切っていたスマホに、締切のあとで「あと1時間」と出さない。v0.9.141）
  if (msg) msg = { ...voiced(p, hits.length ? "d" : "m", msg), ttl: hits.length ? Math.min(24 * H, hits[hits.length - 1].due * 1000 - now) / 1000 | 0 : TTL_DAY };
  // 出席：授業が始まる5分前〜20分後に1回。Moodle に出席の画面がある授業だけ（v0.9.51）
  let att = null;
  const today = `${j.y}-${String(j.m).padStart(2, "0")}-${String(j.d).padStart(2, "0")}`;
  const newYear = (j.m === 12 && j.d >= 29) || (j.m === 1 && j.d <= 3);   // 年末年始は授業がない（v0.9.141）
  // 授業が終わったころ（2/15・8/10）と新しい年度（4/1）から一度も開いていない人は、時間割が前の学期のまま。終わった授業の出席を知らせ続けない
  // 開いた人にはアプリが「次の授業はいつから？」と聞くので、ここでは止めない（v0.9.142）
  const since = Math.max(...[[j.y - 1, 8, 10], [j.y, 2, 15], [j.y, 4, 1], [j.y, 8, 10]].map(([y, m, d]) => Date.UTC(y, m - 1, d) - 9 * H).filter((t) => t <= now));
  if (p.att && !newYear && !(user.updated < since) && !(isDay(p.back) && today < p.back)) {
    const mins = j.h * 60 + j.mi;
    const tt = JSON.parse(user.ntt || "[]").filter((x) => x.w === j.dow && mins >= x.s - 5 && mins <= x.s + 20);
    for (const x of tt) {
      const key = `a:${j.y}-${j.m}-${j.d}:${x.cid}:${x.s}`;
      if (sentKeys.has(key)) continue;
      keys.push(key);
      if (!att) att = { ...voiced(p, "a", { title: `${x.name}の出席`, body: "押すとMoodleの出席の画面を開きます" }, x.name), url: x.url, tag: "moolet-att", ttl: TTL_ATT };
    }
  }
  // 自分で決めた時刻：その時刻から30分の間に1回。7日以内の締切が無ければ送らない（v0.9.55）
  let mine = null;
  const mins2 = j.h * 60 + j.mi;
  for (const t of cleanMy(p.my)) {
    const key = `my:${j.y}-${j.m}-${j.d}:${t}`;
    if (mins2 < t || mins2 >= t + 30 || sentKeys.has(key)) continue;
    keys.push(key);
    const wk = dl.filter((e) => e.due * 1000 < now + 7 * 24 * H).sort((a, b) => a.due - b.due);
    if (!mine && wk.length) {
      const m = { title: "決めた時間です", body: `7日以内の締切 ${wk.length}件。いちばん近いのは「${wk[0].title}」（${fmt(wk[0].due)}）` };
      mine = { ...(p.voice === false ? m : voiced(p, "p", m)), tag: "moolet-plan", ttl: TTL_DAY };
    }
  }
  return { keys, msg, att, mine };
}

const TTL_DAY = 12 * 3600, TTL_ATT = 90 * 60;   // 朝のまとめ・決めた時刻は半日、出席は授業のあいだ
const MAX_PUSH = 20;
export async function tick(env) {
  if (env.STOP === "1") return;
  const now = Date.now();
  const users = (await env.DB.prepare("SELECT id, prefs, dl, ntt, push, updated FROM users WHERE push IS NOT NULL").all()).results;
  // 無料プランは1回の実行で、DBへの問い合わせも外への送信も50回まで、計算は10ミリ秒まで。送った記録は1回でまとめて読む。
  // 送るのは1回20通まで。残りは10分後の次の回に（毎回ちがう人から始めるので、同じ人が後回しになり続けない）
  const sentOf = new Map(), todo = [];
  (await env.DB.prepare("SELECT s.user, s.key FROM sent s JOIN users u ON u.id = s.user WHERE u.push IS NOT NULL").all()).results
    .forEach((r) => { if (!sentOf.has(r.user)) sentOf.set(r.user, new Set()); sentOf.get(r.user).add(r.key); });
  const save = async () => { try { if (todo.length) await env.DB.batch(todo.splice(0)); } catch (e) { console.log("sent", e.message); } };
  const from = users.length ? Math.floor(now / 6e5) * MAX_PUSH % users.length : 0;
  const auth = new Map();
  let pushes = 0;
  for (const u of [...users.slice(from), ...users.slice(0, from)]) {
    if (pushes >= MAX_PUSH) break;
    try {
      const { keys, msg, att, mine } = plan(u, now, sentOf.get(u.id) || new Set());
      if (!keys.length) continue;
      const before = pushes;
      // 届いた分だけ「送った」と記録する。1通だけ失敗したとき、届いたほうを次の回にもう一度送らないように（v0.9.141）
      const kind = (k) => k.startsWith("a:") ? 1 : k.startsWith("my:") ? 2 : 0, done = [], sub = JSON.parse(u.push);
      let gone = false;
      for (const [i, m] of [msg && { ...msg, url: "/" }, att, mine && { ...mine, url: "/" }].entries()) {
        const ks = keys.filter((k) => kind(k) === i);
        if (!ks.length) continue;
        if (m) {
          if (pushes >= MAX_PUSH) break;   // 残りは次の回に
          pushes++;
          const { ttl, ...body } = m, st = await sendPush(sub, body, env, ttl, auth).catch((e) => { console.log("push", u.id, e.message); return 599; });
          if (st === 404 || st === 410) { gone = true; break; }
          if (st >= 300) continue;   // 次の回にもう一度
        }
        done.push(...ks);
      }
      if (gone) todo.push(env.DB.prepare("UPDATE users SET push = NULL WHERE id = ? AND push = ?").bind(u.id, u.push));
      else done.forEach((k) => todo.push(env.DB.prepare("INSERT OR IGNORE INTO sent (user, key, at) VALUES (?, ?, ?)").bind(u.id, k, now)));
      if (pushes > before) await save();   // 送った人の分は、すぐ記録する（途中で止まっても二度送らない）
    } catch (e) { console.log("tick", u.id, e.message); }
  }
  await save();
  await env.DB.prepare("DELETE FROM sent WHERE at < ?").bind(now - 40 * 24 * H).run();
  try { await sweep(env, now); } catch (e) { console.log("sweep", e.message); }
}

export default {
  async fetch(req, env) {
    try { return await api(req, env); }
    catch (e) { console.log(e.stack); return ng("サーバーで問題が起きました", 500, req, env); }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(tick(env)); },
};
