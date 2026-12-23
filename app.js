// Moolet
// サーバーを使わない Web アプリ。スマホのブラウザから大学の Moodle の
// モバイル用 Web サービス（公式アプリと同じ入り口）を直接呼ぶ。
// 保存するのはこの端末の localStorage だけ。パスワードは保存しない。
(function () {
  "use strict";
  const K = globalThis.KYM;
  const APP_VERSION = "0.9.142"
  const TERMS_VER = 3;                         // 「はじめに確認」の内容を変えたら上げる; // 拡張機能と共通の表示用の関数（lib.js）
  // デモ：?demo で開くと、自分のデータ（kym:）とは別の保存場所（kymdemo:）で動く。
  // 新しく開くたびに（タブごとに）デモの分を消して、最初の確認画面から始める。Moodle にも作者のサーバーにもつながない
  const DEMO = new URLSearchParams(location.search).has("demo");
  // 紹介サイトの中（v0.9.123）。?demo&embed=home はスマホの画面まるごと、tasks・tt・group はその部分だけ（v0.9.124）
  const EMBED = DEMO && window.parent !== window ? new URLSearchParams(location.search).get("embed") : null;
  const OVERDUE_S = 7 * 86400;
  const PFX = DEMO ? "kymdemo:" : "kym:";
  if (DEMO && !sessionStorage.getItem("moolet-demo")) {
    Object.keys(localStorage).filter((k) => k.startsWith("kymdemo:")).forEach((k) => localStorage.removeItem(k));
    sessionStorage.setItem("moolet-demo", "1");
  }
  const $ = (id) => document.getElementById(id);
  /* ---------- キャラ：M の谷間から目がのぞく相棒 ----------
     mood: look（ふつう）/ sleep（寝てる）/ worry（焦る）/ happy（にっこり）/ wink */
  const M_D = (document.querySelector("#splash .sp-m") || { getAttribute: () => "" }).getAttribute("d");
  const SVGNS = "http://www.w3.org/2000/svg";
  // 相棒の種類。色と飾りがちがう。サーバー（server/src/index.js の BUDDIES）と同じ名前
  const BUDDY = { m: "みどり", neko: "ねこ", me: "めばえ", tuno: "つの", yoru: "よる" };
  const myBuddy = () => (BUDDY[store.get("buddy", "m")] ? store.get("buddy", "m") : "m");
  // v0.9.73 空の画面：相棒＋ひとこと（よそのイラストは使わず、相棒でまとめる）
  function emptyBuddy(title, sub, mood = "happy", size = 84) {
    const w = el("div", "empty-buddy");
    const m = mascot(mood, size);   // なでられる
    w.append(m, el("b", "", title));
    if (sub) w.append(el("span", "", sub));
    return w;
  }
  function mascot(mood = "look", size = 72, b = myBuddy()) {
    const sv = document.createElementNS(SVGNS, "svg");
    sv.dataset.b = b;
    sv.setAttribute("viewBox", "-20 -880 850 920"); sv.setAttribute("width", size); sv.setAttribute("height", size);
    sv.setAttribute("class", "mascot m-" + mood + " b-" + b); sv.setAttribute("aria-hidden", "true");
    const E = (tag, at) => { const n = document.createElementNS(SVGNS, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
    const eyes = E("g", { class: "mc-eyes" });
    const CY = -680, R = 92;                              // 目は大きめに、Mの上から少しはみ出してのぞく
    [292, 516].forEach((x, i) => {
      const g = E("g", { class: "mc-eye" });
      if (mood === "sleep" || (mood === "wink" && i === 1)) {
        g.append(E("path", { d: `M${x - 70} ${CY} Q${x} ${CY + 60} ${x + 70} ${CY}`, class: "mc-line" }));
      } else if (mood === "happy") {
        g.append(E("path", { d: `M${x - 70} ${CY + 20} Q${x} ${CY - 75} ${x + 70} ${CY + 20}`, class: "mc-line" }));
      } else {
        g.append(E("circle", { cx: x, cy: CY, r: R, class: "mc-white" }));
        const dy = mood === "worry" ? -28 : 14;
        g.append(E("circle", { cx: x + (mood === "worry" ? (i ? -14 : 14) : 0), cy: CY + dy, r: 44, class: "mc-pupil" }));
        if (mood === "worry") g.append(E("path", { d: i ? `M${x - 75} ${CY - 150} L${x + 60} ${CY - 120}` : `M${x - 60} ${CY - 120} L${x + 75} ${CY - 150}`, class: "mc-line" }));
      }
      eyes.append(g);
    });
    if (mood === "sleep") { const z = E("text", { x: 640, y: -760, class: "mc-z" }); z.textContent = "z"; sv.append(z); }
    // 飾り（Mより後ろに置くので、Mの形はそのまま）
    sv.append(accOf(b, E), eyes, E("path", { d: M_D, class: "mc-m" }));
    return sv;
  }
  // 相棒の飾り（起動のアニメでも使う）
  function accOf(b, E) {
    const acc = E("g", { class: "mc-acc" });
    if (b === "neko") acc.append(E("path", { d: "M40 -600 L90 -850 L250 -690 Z M770 -600 L720 -850 L560 -690 Z" }));
    if (b === "me") acc.append(E("path", { d: "M404 -560 L404 -800", class: "mc-stem" }), E("path", { d: "M404 -790 C340 -880 240 -860 230 -810 C300 -770 370 -770 404 -790 Z M404 -790 C470 -880 570 -860 580 -810 C510 -770 440 -770 404 -790 Z" }));
    if (b === "tuno") acc.append(E("path", { d: "M150 -640 L90 -800 M660 -640 L720 -800", class: "mc-stem" }), E("circle", { cx: 90, cy: -810, r: 42 }), E("circle", { cx: 720, cy: -810, r: 42 }));
    if (b === "yoru") acc.append(E("path", { d: "M700 -870 A70 70 0 1 0 790 -760 A55 55 0 1 1 700 -870 Z" }), E("path", { d: "M110 -820 l14 30 32 4 -24 22 6 32 -28 -16 -28 16 6 -32 -24 -22 32 -4 Z" }));
    return acc;
  }
  if (location.hostname === "localhost") window.__mascot = mascot;
  // なでる：どこに出ているキャラも、タップでにっこり・ぷにっと縮んでハート。横にこするとうっとり
  function setMood(sv, mood) {
    const nw = mascot(mood, sv.getAttribute("width"), sv.dataset.b);
    sv.replaceChildren(...nw.childNodes);
    const keep = [...sv.classList].filter((c) => !/^(mascot|petted|m-|b-)/.test(c));   // home-buddy などは残す
    sv.setAttribute("class", [nw.getAttribute("class"), ...keep, "petted"].join(" "));
  }
  function heartAt(x, y) {
    const h = el("span", "pet-heart", "♥︎");
    h.style.left = x + "px"; h.style.top = y + "px";
    h.style.setProperty("--dx", Math.round(Math.random() * 40 - 20) + "px");
    document.body.append(h); setTimeout(() => h.remove(), 900);
  }
  // 上の相棒をタップしたときのひとこと（v0.9.51）。状況で選ぶ：締切が近い／夜中／朝／課題ゼロ／ふだん
  function talk() {
    const p = persona(), t = p.talk || {}, h = new Date().getHours();
    const ev = data ? live() : [], first = ev.length ? Math.min(...ev.map((e) => e.due)) : 0;
    const k = first && first - Date.now() / 1000 < 24 * 3600 && t.soon ? "soon"
      : (h < 5 || h >= 23) && t.night ? "night"
      : h < 10 && t.morning ? "morning"
      : !ev.length && t.free ? "free" : "gen";
    const pool = (t[k] || []).concat(k === "gen" ? [] : t.gen || []);
    return pool.length ? pickLine(pool) : pickLine(p.done);
  }
  let talkAt = 0;
  function pet(sv, x, y) {
    if (sv.closest("#topBuddy") && Date.now() - talkAt > 1500) { talkAt = Date.now(); setTimeout(() => cheer(talk(), "happy"), 60); }
    if (!sv.dataset.mood) sv.dataset.mood = (sv.getAttribute("class").match(/m-(\w+)/) || [])[1] || "look";
    setMood(sv, "happy");
    sv.classList.remove("petted"); void sv.getBoundingClientRect(); sv.classList.add("petted");
    heartAt(x, y);
    if (Date.now() - lastCount < 1000) return;   // 回数は1秒に1回まで（ランキングを公平に）
    lastCount = Date.now();
    store.set("pets", store.get("pets", 0) + 1);
    const mon = monthKey(), pm = store.get("petm", {});
    store.set("petm", pm.m === mon ? { m: mon, n: pm.n + 1 } : { m: mon, n: 1 });
    { const b = bond(); if (b.d !== todayKey()) { b.d = todayKey(); b.dp = 0; } if (b.dp < 3) { b.dp++; store.set("bond", b); addBond(1); } }
    srvSync();
    document.querySelectorAll(".pet-count").forEach((n) => { n.textContent = petText(); });
    clearTimeout(sv._t);
    sv._t = setTimeout(() => { setMood(sv, sv.dataset.mood); sv.classList.remove("petted"); }, 1100);
  }
  let lastCount = 0;
  // v0.9.95 相棒との仲良し度：出席できた +3、課題を済 +2（締切前なら +1）、なでる +1（1日3回まで）。下がらない
  const weekKey = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const w1 = new Date(d.getFullYear(), 0, 4); return d.getFullYear() + "-" + String(1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7)).padStart(2, "0"); };
  const bondLv = (t) => 1 + Math.floor(Math.sqrt(t / 2));
  const bondNext = (lv) => 2 * lv * lv;   // このレベルを抜けるのに要る合計
  function bond() { const b = store.get("bond", { t: 0, w: "", wn: 0, d: "", dp: 0 }); if (b.w !== weekKey()) { b.w = weekKey(); b.wn = 0; } return b; }
  function addBond(n) {
    const b = bond(), before = bondLv(b.t);
    b.t += n; b.wn += n; store.set("bond", b);
    document.querySelectorAll(".pet-count").forEach((x) => { x.textContent = petText(); });
    srvSync();
    const lv = bondLv(b.t);
    if (lv > before && !buddyOff()) setTimeout(() => cheer(`${store.get("buddyName", "") || "相棒"}との仲良し度が Lv.${lv} になった！`, "wink"), 1600);
  }
  function attBond(cid) {
    const b = bond(); b.ad = b.ad || {};
    if (b.ad[cid] === todayKey()) return;
    b.ad[cid] = todayKey(); store.set("bond", b); addBond(3);
  }
  const monthKey = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  const monthPets = () => { const pm = store.get("petm", {}); return pm.m === monthKey() ? pm.n : 0; };
  const petText = () => { const b = bond(), lv = bondLv(b.t); return `仲良し度 Lv.${lv}（次まで あと${bondNext(lv) - b.t}）・今週 +${b.wn}`; };
  {
    // なでるのは指を離したとき（v0.9.52）。長押し・スクロールしようとして触っただけでは数えない
    let cur = null, lx = 0, ly = 0, run = 0, moved = 0, hold = 0, rubbed = false, held = false;
    document.addEventListener("pointerdown", (e) => {
      const sv = e.target.closest && e.target.closest("svg.mascot");
      if (!sv || sv.classList.contains("no-pet")) return;
      cur = sv; lx = e.clientX; ly = e.clientY; run = 0; moved = 0; rubbed = false; held = false;
      // 上の相棒は長押しで相棒の画面へ
      clearTimeout(hold);
      if (sv.closest("#topBuddy")) hold = setTimeout(() => { held = true; cur = null; setTab("tabBuddy"); }, 600);
    });
    document.addEventListener("pointermove", (e) => {
      if (!cur) return;
      const dx = Math.abs(e.clientX - lx);
      run += dx; moved += dx + Math.abs(e.clientY - ly); lx = e.clientX; ly = e.clientY;
      if (moved > 10) clearTimeout(hold);
      if (run > 45) { run = 0; rubbed = true; pet(cur, e.clientX, e.clientY); }   // こするたびにハート
    });
    document.addEventListener("pointerup", (e) => {
      const sv = cur; cur = null; clearTimeout(hold);
      if (sv && !held && !rubbed && moved < 10) pet(sv, e.clientX, e.clientY);
    });
    document.addEventListener("pointercancel", () => { cur = null; clearTimeout(hold); });
    // キーボード・読み上げ：上の相棒のボタンを押すとなでる
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("#topBuddy");
      if (!b || e.detail !== 0) return;
      const sv = b.querySelector("svg.mascot"), r = b.getBoundingClientRect();
      if (sv) pet(sv, r.left + r.width / 2, r.top + r.height / 2);
    });
    // キャラがリンクの中にいても、なでたときはリンクを開かない
    document.addEventListener("click", (e) => { const m = e.target.closest && e.target.closest("svg.mascot"); if (m && !m.classList.contains("no-pet")) { e.preventDefault(); e.stopPropagation(); } }, true);
  }   // 手元で表情を見比べる用
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  let shut = false;   // ログアウト・引き継ぎで中身を入れ替えたあと、読み込み中だったものが前の分を書き戻さないように（v0.9.138）
  const mem = {};   // 紹介サイトの中では保存しない（同じページに何枚も並ぶので、混ざらないように）
  const store = EMBED ? { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); }, del: (k) => { delete mem[k]; } } : {
    get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(PFX + k)); return v == null ? d : v; } catch (e) { return d; } },   // 中身が null でも、初めの値に戻す
    set: (k, v) => { if (shut) return; try { localStorage.setItem(PFX + k, JSON.stringify(v)); } catch (e) {} },
    del: (k) => localStorage.removeItem(PFX + k),
  };
  const ATT_WORDS = /出席|出欠|点呼|受講(確認|登録|報告)|リアクション\s*ペーパー|コメント\s*シート|ミニッツ\s*ペーパー|attendance|roll\s*call|check-?in/i;

  // v0.9.86 外観：auto（スマホに合わせる）／light／dark。CSS の prefers-color-scheme:dark の規則を切り替える
  function applyTheme(v) {
    const cond = v === "dark" ? "all" : v === "light" ? "not all" : "(prefers-color-scheme:dark)";
    for (const sh of document.styleSheets) {
      let rules; try { rules = sh.cssRules; } catch (e) { continue; }
      for (const r of rules) if (r.media && (r.__dk || /prefers-color-scheme:\s*dark/.test(r.media.mediaText))) { r.__dk = 1; r.media.mediaText = cond; }
    }
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (!m.dataset.m) m.dataset.m = m.media;
      const dark = /dark/.test(m.dataset.m);
      m.media = v === "auto" ? m.dataset.m : (dark === (v === "dark") ? "all" : "not all");
    });
  }
  applyTheme(EMBED ? "light" : store.get("theme", "auto"));
  // v0.9.105 相棒・ランキングを隠す設定。相棒を隠すとランキングも隠れる。仲良し度は裏で数え続け、戻せば続きから
  const buddyOff = () => store.get("buddyOff", false);
  const rankOff = () => buddyOff() || store.get("rankOff", false);
  const applyBuddy = () => document.documentElement.classList.toggle("no-buddy", buddyOff());
  applyBuddy();
  let auth = store.get("auth", null);         // { site, token, userid, sitename }
  let data = store.get("data", null);         // { events, courses, others, fetchedAt }
  let tt = store.get("tt", {});               // 授業id → {d,p} | "none"
  let done = store.get("done", {});           // 課題id → 締切
  let att = store.get("att", {});             // 授業id → { url, at }
  /* ---------- 下から出る画面（Base UI の Drawer にならった動き） ----------
     ・下から滑らかに出る。指に吸い付いて動き、引いた分だけ後ろの暗さが薄くなる
     ・下へ3割以上引くか、さっと払うと閉じる。上へ引くとゴムのように少しだけ伸びる
     ・外の暗いところ・Esc・「閉じる」でも、下へ滑って閉じる
     閉じるときは、その画面の「閉じる」ボタンを押したことにする（各画面の後片付けを通すため） */
  const EASE = "cubic-bezier(.32,.72,0,1)", DIM = 0.45;
  const dimOf = (p) => `rgba(10,14,24,${(DIM * Math.max(0, 1 - p)).toFixed(3)})`;
  let closingBy = null;                                   // 滑り終えてから本当に押す「閉じる」
  const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function slideAway(back, then, ms = 280) {
    if (RM()) ms = 0;
    const sh = back.querySelector(".sheet");
    if (!sh || back.dataset.closing) return then();
    back.dataset.closing = "1";
    sh.style.transition = `transform ${ms}ms ${EASE}`; sh.style.transform = "translateY(100%)";
    back.style.transition = `background-color ${ms}ms ${EASE}`; back.style.backgroundColor = dimOf(1);
    setTimeout(then, ms);
  }
  // その画面を閉じる役のボタン：「閉じる」「×」、下にある「やめておく」「やめる」「できた」（v0.9.140 でそろえた）
  const isCloser = (b) => { const t = b.textContent.trim(); return t === "閉じる" || b.getAttribute("aria-label") === "閉じる" || (b.classList.contains("sheet-close") && ["やめておく", "やめる", "できた"].includes(t)); };
  function closeSheet(back, ms) {
    if (!back || !back.isConnected) return;
    const cl = [...back.querySelectorAll(".sheet button")].find(isCloser);
    slideAway(back, () => { if (cl) { closingBy = cl; cl.click(); closingBy = null; } if (back.isConnected) back.remove(); }, ms);
  }
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.classList && t.classList.contains("sheet-back")) { e.stopImmediatePropagation(); return closeSheet(t); }   // 各画面の「外を押したら消す」より先に、滑らせる
    // 画面の中の「閉じる」を押したとき：先に下へ滑らせてから、本来の処理をする
    const b = t.closest && t.closest(".sheet-back .sheet button");
    if (b && b !== closingBy && isCloser(b)) {
      e.preventDefault(); e.stopImmediatePropagation();
      closeSheet(b.closest(".sheet-back"));
    }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const all = document.querySelectorAll(".sheet-back"); if (all.length) closeSheet(all[all.length - 1]);
  });
  // 新しく出た画面に取っ手を付ける
  // 開いている間は後ろを押せない・読まれないようにし（inert）、閉じたら開いたボタンへフォーカスを戻す（v0.9.52）
  const BEHIND = ["header.top", "#viewApp", "#tabs"];
  let opener = null, lastOut = null;
  document.addEventListener("focusin", (e) => { if (!e.target.closest(".sheet-back")) lastOut = e.target; });
  document.addEventListener("pointerdown", (e) => { const b = e.target.closest && e.target.closest("button, a, [tabindex]"); if (b && !b.closest(".sheet-back")) lastOut = b; }, true);
  new MutationObserver((ms) => {
    ms.forEach((m) => m.addedNodes.forEach((n) => {
      const sh = n.nodeType === 1 && n.classList.contains("sheet-back") && n.querySelector(".sheet");
      if (!sh) return;
      if (!sh.querySelector(".grip")) sh.prepend(el("div", "grip"));
      if (!sh.getAttribute("aria-label") && !sh.getAttribute("aria-labelledby")) {
        const h = sh.querySelector("h2, h3, b");
        if (h) { h.id = h.id || "sh" + Math.random().toString(36).slice(2, 8); sh.setAttribute("aria-labelledby", h.id); }
      }
      if (!opener) opener = lastOut;
    }));
    const open = document.querySelector(".sheet-back");
    BEHIND.forEach((q) => { const x = document.querySelector(q); if (x) x.inert = !!open; });
    if (!open && opener) {   // 描き直しで消えていたら、同じ文字のボタンを探す
      const o = opener; opener = null;
      const t = o.isConnected ? o : [...document.querySelectorAll(o.tagName)].find((x) => x.textContent === o.textContent && x.offsetParent);
      if (t) t.focus({ preventScroll: true });
    }
  }).observe(document.body, { childList: true });
  {
    let inner = null;   // 画面の中で別に動く所（授業を選ぶ一覧・色の一覧・グループ・チャット）。送ってある間は、下へ引いても画面を閉じず、一覧を戻す（v0.9.139）
    const mover = (n, s) => { for (; n && n !== s; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n; return null; };
    const scrolled = (s) => s.scrollTop > 0 || (inner && inner.scrollTop > 0);
    let sh = null, back = null, y0 = 0, dy = 0, fromTop = false, h = 1, pts = [];
    document.addEventListener("touchstart", (e) => {
      const s = e.target.closest && e.target.closest(".sheet");
      if (!s || s.closest(".sheet-back").dataset.closing) return;
      // 取っ手のあたりを触ったか、いちばん上まで巻き戻っているときだけ引っぱれる
      const top = s.getBoundingClientRect().top, ty = e.touches[0].clientY;
      fromTop = ty - top < 48; inner = mover(e.target, s);
      if (!fromTop && scrolled(s)) return;
      sh = s; back = s.closest(".sheet-back"); y0 = ty; dy = 0; h = s.offsetHeight || 1; pts = [[ty, e.timeStamp]];
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (!sh) return;
      const y = e.touches[0].clientY;
      dy = y - y0; pts.push([y, e.timeStamp]); if (pts.length > 6) pts.shift();
      if (dy < 0 && !fromTop) return;                     // 上へは中身のスクロールに任せる
      if (dy > 0 && !fromTop && scrolled(sh)) return;
      const off = dy >= 0 ? dy : -Math.sqrt(-dy) * 2;     // 上へはゴムのように少しだけ
      sh.style.transition = "none"; back.style.transition = "none";
      sh.style.transform = `translateY(${off}px)`;
      back.style.backgroundColor = dimOf(Math.max(0, dy) / h);
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    document.addEventListener("touchend", () => {
      if (!sh) return;
      const s = sh, bk = back; sh = null;
      const [a, b] = [pts[0], pts[pts.length - 1]];
      const v = b && a && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;   // px/ms、下向きが正
      if (dy > 0 && (dy > h * 0.3 || (v > 0.45 && dy > 12))) {
        // 速く払ったほど速く閉じる
        const ms = Math.round(Math.min(320, Math.max(140, (h - dy) / Math.max(v, 1.2))));
        closeSheet(bk, ms);
      } else {
        s.style.transition = `transform 360ms ${EASE}`; s.style.transform = "";
        bk.style.transition = `background-color 360ms ${EASE}`; bk.style.backgroundColor = "";
      }
    });
  }

  // ログイン：URL の欄は閉じてあるので、入力に問題があれば開いて見せる
  $("site").addEventListener("invalid", () => { const d = $("site").closest("details"); if (d) d.open = true; });
  const MAXP = 5;                                // 時限は5限まで（6限はない）
  let periods = store.get("periods", K.DEFAULTS.periods).slice(0, MAXP);
  let cnt = store.get("cnt", {});             // 授業id → { dates: ["2026-12-20"…], adj: 手で足し引きした数 }
  const dayKey = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const todayKey = () => dayKey(new Date());
  const attN = (id) => { const x = cnt[id]; return x ? Math.max(0, x.dates.length + (x.adj || 0)) : 0; };
  let ccol = store.get("ccol", {});           // v0.9.81 授業id → 自分で選んだ色（"rainbow" は虹）
  const CC_SWATCH = ["#f4a6a6", "#f6c48f", "#f3df85", "#a8d8a0", "#8fd0c8", "#9cc1ee", "#b9a8e8", "#eaa8d2", "#c9c2b6"];
  let nick = store.get("nick", {});           // 授業id → 時間割に出す短い名前
  let viewTerm = null;                         // 時間割で見ている学期（null は今の学期）

  /* ---------- Moodle との通信 ---------- */
  function flat(obj, prefix, out) {
    Object.entries(obj).forEach(([k, v]) => {
      const key = prefix ? `${prefix}[${k}]` : k;
      if (v && typeof v === "object") flat(v, key, out);
      else out.append(key, v === true ? 1 : v === false ? 0 : v);
    });
    return out;
  }
  // v0.9.125 電波が弱いときに待ち続けない。つながらない・Moodleの返事が読めないときは net のしるしを付けて投げる
  const netErr = (t) => Object.assign(new Error(t), { net: true });
  async function getJSON(url, opt = {}, ms = 25000) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
    try { return await (await fetch(url, Object.assign({ signal: ac.signal }, opt))).json(); }
    catch (e) { throw netErr("Moodleにつながりませんでした。電波を確かめて、もう一度押してください。"); }
    finally { clearTimeout(tm); }
  }
  async function ws(fn, args = {}) {
    if (DEMO) throw new Error("デモなのでMoodleにはつなぎません");
    const body = flat(args, "", new URLSearchParams({ wstoken: auth.token, wsfunction: fn, moodlewsrestformat: "json" }));
    const j = await getJSON(auth.site + "/webservice/rest/server.php", { method: "POST", body });
    if (j && j.exception) {
      const err = new Error(j.message || j.errorcode);
      err.code = j.errorcode;
      throw err;
    }
    return j;
  }

  async function login(site, user, pass) {
    // 大学の設定をログイン前に確かめる（ログイン不要の公開 API）
    let cfg = null;
    try {
      const r = await getJSON(site + "/lib/ajax/service-nologin.php?info=tool_mobile_get_public_config", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ index: 0, methodname: "tool_mobile_get_public_config", args: {} }]),
      }, 10000);
      cfg = r[0].data;
    } catch (e) { /* 古い Moodle などで取れなくても、ログインは試す */ }
    if (cfg && !cfg.enablemobilewebservice) throw new Error("この大学のMoodleは、スマホアプリ用の機能が止められているため使えません。");
    if (cfg && cfg.typeoflogin && cfg.typeoflogin !== 1) {
      throw new Error("この大学は大学独自のログイン画面（SSO）を使っているため、今は対応していません。");
    }
    const body = new URLSearchParams({ username: user, password: pass, service: "moodle_mobile_app" });
    const j = await getJSON(site + "/login/token.php", { method: "POST", body });
    if (!j.token) throw Object.assign(new Error(j.error || "ログインできませんでした。"), { idpw: true });
    auth = { site, token: j.token };
    let info;
    try { info = await ws("core_webservice_get_site_info"); } catch (e) { auth = null; throw e; }   // 途中で切れたら、ログインしていない状態に戻す
    auth.userid = info.userid;
    auth.sitename = info.sitename;
    store.set("auth", auth);
  }

  async function loadData() {
    const now = Math.floor(Date.now() / 1000);
    const [ev, all, up] = await Promise.allSettled([
      ws("core_calendar_get_action_events_by_timesort", { timesortfrom: now - OVERDUE_S, limitnum: 50 }),   // 7日前から（期限切れも出す、v0.9.53）
      ws("core_course_get_enrolled_courses_by_timeline_classification", { classification: "all", limit: 0, offset: 0, sort: "fullname" }),
      ws("core_calendar_get_calendar_upcoming_view", { courseid: 1, categoryid: 0 }),
    ]);
    if (ev.status !== "fulfilled") throw ev.reason;
    const rawEv = (ev.value.events || []).filter((e) => e.timesort > now - OVERDUE_S);
    const allCourses = all.status === "fulfilled" ? all.value.courses || [] : [];
    allCourses.forEach((c) => { c.fullname = K.plain(c.fullname); c.coursecategory = K.plain(c.coursecategory); });

    const events = rawEv.map((e) => ({
      id: e.id, title: K.plain(e.activityname || e.name), due: e.timesort,
      url: e.url || (e.action && e.action.url) || auth.site + "/my/",
      course: e.course ? { id: e.course.id, name: K.plain(e.course.fullname) } : null,
    }));
    // タイムラインに出ない締切（カレンダーにだけ出るもの）を足す
    if (up.status === "fulfilled") {
      const have = new Set(events.map((e) => e.id));
      const haveKey = new Set(events.map((e) => (e.course && e.course.id) + ":" + e.title));
      (up.value.events || []).forEach((e) => {
        const due = e.timesort || e.timestart;
        const title = K.plain(e.activityname || e.name);
        if (!e.modulename || have.has(e.id) || !(due > now) || !/due|close|expectcompletionon/.test(e.eventtype || "")) return;
        if (haveKey.has((e.course && e.course.id) + ":" + title)) return;
        events.push({ id: e.id, title, due, extra: true, url: e.url || auth.site + "/calendar/view.php?view=upcoming",
          course: e.course ? { id: e.course.id, name: K.plain(e.course.fullname) } : null });
      });
    }
    events.sort((a, b) => a.due - b.due);

    // 今学期 = 締切のある授業と同じカテゴリ・名前が今の学期のカテゴリ・同じ学期に前に決めたカテゴリ（K.termCats、v0.9.137）。ほかは検索して置ける
    const sure = data && (data.guess === false || (data.guess === undefined && data.events.length));   // 仮に選んだ分類は引き継がない
    const prev = sure && termOfDate(new Date(data.fetchedAt || 0)) === curTerm() ? data.courses.map((c) => K.plain(c.cat)) : [];
    const { cats, guess } = K.termCats(allCourses, rawEv.map((e) => e.course && K.plain(e.course.coursecategory)), prev, new Date());
    const courses = [], others = [];
    allCourses.forEach((c) => {
      const x = { id: c.id, name: c.fullname, url: c.viewurl, cat: c.coursecategory || "", start: c.startdate || 0, end: c.enddate || 0,
        hint: [c.shortname, c.idnumber, (c.summary || "").replace(/<[^>]*>/g, " ")].join(" ") };
      (cats.has(c.coursecategory) ? courses : others).push(x);
    });
    // v0.9.125 授業の一覧だけ取れなかったときは、前の一覧のまま（時間割が空になり、友だちにも空で送られていた）
    if (all.status !== "fulfilled") {
      if (!data) throw all.reason;
      courses.push(...data.courses); others.push(...(data.others || []));
    }
    others.sort((a, b) => (b.end || 9e9) - (a.end || 9e9));
    data = { events, courses, others, guess, fetchedAt: Date.now() };
    store.set("data", data);
  }

  // 出席用の活動を探す。探し中・失敗はこの起動の間だけ覚える
  const attBusy = new Set(), attFail = new Set();
  async function findAtt(c) {
    attBusy.add(c.id); attFail.delete(c.id);
    try {
      const sections = await ws("core_course_get_contents", { courseid: c.id, options: [{ name: "excludecontents", value: true }] });
      let url = null;
      const mods = sections.flatMap((s) => s.modules || []).filter((m) => m.uservisible !== false && m.url);
      const hit = mods.find((m) => m.modname === "attendance") ||
        mods.filter((m) => ATT_WORDS.test(m.name)).pop();
      if (hit) url = hit.url;
      const u = K.undated(sections);   // v0.9.132 締切の日付が載っていない課題
      att[c.id] = Object.assign({ url, at: Date.now() }, u);
      store.set("att", att);
      return true;
    } catch (e) { attFail.add(c.id); return false; }
    finally { attBusy.delete(c.id); }
  }
  store.del("attRec");   // v0.9.67 Moodleの出席の記録を読む仕組みは消した（大学の自動出欠は読めないため）
  async function checkAttendance() {
    if (DEMO) return;
    const OLD = 3 * 3600000;   // v0.9.132 新しく開いた課題も拾うので、1日→3時間
    const wd = new Date().getDay() - 1, today = (c) => { const q = place(c); return !!q && q.d === wd; };
    let changed = false;
    // 今日の授業から先に調べて、すぐ画面に出す（ホームの出席ボタンを待たせない。v0.9.138）
    for (const some of [today, (c) => !today(c)]) {
      for (const c of ttCourses().filter(some)) {
        if (!attBusy.has(c.id) && !(att[c.id] && att[c.id].open && Date.now() - att[c.id].at < OLD) && await findAtt(c)) changed = true;
      }
      if (changed) { changed = false; render(); }
    }
  }


  // 起動のアニメーション：終わったら取り除く。押せばすぐ消える
  (() => {
    const sp = document.getElementById("splash");
    if (!sp) return;
    const bye = () => sp.remove();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return bye();
    // アプリを新しく開いたときだけ出す。裏に残っていたアプリに戻ったとき・読み直したとき（新しい版への入れ替えも）は出さない。
    // sessionStorage はアプリ（タブ）を閉じると消えるので、「閉じてから開いた」が分かる
    if (sessionStorage.getItem("moolet-splash") || /[?&]embed/.test(location.search)) return bye();
    try { sessionStorage.setItem("moolet-splash", "1"); } catch (e) {}
    // 起動（v0.9.51）：Android の起動画面（クリーム地に緑のアイコン）からつなぎ、横から「Moolet」の字がシュッと出て終わり。
    // 相棒の場面はやめた（入りだけで十分）
    try {
      sp.replaceChildren();
      const intro = document.createElement("div"); intro.className = "sp-intro";
      const ic = document.createElement("img"); ic.src = "icon-m-192.png"; ic.alt = ""; ic.className = "sp-icon";
      const lw = document.createElement("div"); lw.className = "sp-logo";
      const lg = document.querySelector("h1 svg.logo"); if (lg) lw.append(lg.cloneNode(true));
      intro.append(ic, lw);
      sp.classList.add("sp-v2"); sp.append(intro);
    } catch (e) { /* 元の画面のまま */ }
    sp.addEventListener("click", bye);
    sp.addEventListener("animationend", (e) => { if (e.target === sp) bye(); });
    setTimeout(bye, 1800);
  })();

  /* ---------- 画面 ---------- */
  let curView = "";
  // v0.9.110 ログインしたままの人も、確認の内容が変わったら先に見せる。同意するまで読み込みもサーバーへの送信もしない（デモは除く）
  const termsOld = () => !DEMO && !!auth && store.get("terms", 0) < TERMS_VER;
  function drawTerms() {
    const old = termsOld();
    $("termsH").textContent = old ? "確認の内容が新しくなりました" : "はじめに確認してください";
    $("termsLead").textContent = old ? "続けて使う前に、一度だけ読んでください。ログインやデータは、そのまま残っています。" : "Mooletを使う前に、次の内容を読んでください。";
    $("termsNew").hidden = !old;
    $("btnAgree").textContent = old ? "同意して続ける" : "同意してはじめる";
  }
  function show(view) {
    $("viewAbout").hidden = view !== "about";
    if ((view === "login" && store.get("terms", 0) < TERMS_VER) || (view === "app" && termsOld())) view = "terms";
    curView = view;
    $("viewTerms").hidden = view !== "terms";
    if (view === "terms") drawTerms();
    $("viewLogin").hidden = view !== "login";
    if (view === "login") drawDest();
    $("viewApp").hidden = view !== "app";
    $("tabs").hidden = view !== "app";
    drawTopBuddy();   // 更新ボタンは、相棒を消した人とパソコンでだけ出す（v0.9.52）
    $("btnSet").hidden = view !== "app";
    $("btnProf").hidden = view !== "app";
    $("btnNt").hidden = view !== "app" || !API;
    // 入れ方の案内を出している間は、確認やログインを隠す（v0.9.121。並んでいると、そのままブラウザで始めて人が重複する）
    const pre = view === "terms" || view === "login", guide = drawInApp(pre && !auth) || drawA2HS(view);
    if (pre && !auth && guide) { $("viewTerms").hidden = true; $("viewLogin").hidden = true; }
  }

  /* LINEなどアプリの中のブラウザで開いたとき：ホーム画面のアプリにデータが引き継がれないので、ブラウザで開き直すよう案内する */
  const INAPP = (() => {
    const ua = navigator.userAgent;
    const list = [[/\bLine\//i, "LINE"], [/Instagram/i, "Instagram"], [/FBAN|FBAV|FB_IAB/i, "Facebook"], [/Twitter|TwitterAndroid/i, "X"], [/TikTok|musical_ly|BytedanceWebview/i, "TikTok"], [/KAKAOTALK/i, "カカオトーク"], [/DiscordBot|Discord\//i, "Discord"]];
    const hit = list.find(([re]) => re.test(ua));
    return hit ? hit[1] : null;
  })();
  // ホーム画面に入れる案内（v0.9.121）。スマホのブラウザで開いた人に、始める前に出す。ログイン後はホームの上に、「あとで」で3日休む
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent), IOS_SAFARI = IOS && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent), ANDROID = /Android/.test(navigator.userAgent);
  const STANDALONE = !!navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  let askInstall = null, installed = false;   // Android：ボタン1つで入れるための合図
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); askInstall = e; if (curView === "app") drawA2HS("app"); });
  window.addEventListener("appinstalled", () => { askInstall = null; installed = true; drawA2HS(curView); });
  function drawA2HS(view) {
    const box = $("a2hs"), pre = (view === "terms" || view === "login") && !auth;
    const rest = Date.now() < store.get("a2Skip", 0);
    const on = !DEMO && !STANDALONE && !INAPP && (IOS || ANDROID) && !rest
      && (pre || (view === "app" && !$("tabHome").hidden && (IOS || askInstall || installed)));
    box.hidden = !on;
    if (!on) return false;
    $("a2Done").hidden = !installed;
    $("a2Go").hidden = !ANDROID || installed;
    if (IOS || installed) $("a2And").hidden = true;
    $("a2Ios").hidden = !IOS || installed;
    $("a2Bar").hidden = !IOS_SAFARI;
    $("a2Share").textContent = IOS_SAFARI ? "画面の下の「共有」を押す" : "アドレスの横の「共有」を押す";
    $("a2Note").textContent = pre ? "そこでログインします" : "もう一度ログインします。今の記録は、設定の「データの引き継ぎ」で移せます";
    $("a2Demo").hidden = !pre;
    $("a2Skip").textContent = pre ? "ブラウザのまま使う" : "あとで";
    if (view === "app") $("viewApp").before(box); else $("viewTerms").before(box);
    return true;
  }
  $("a2Go").addEventListener("click", async () => {
    if (!askInstall) { $("a2And").hidden = false; return; }   // ボタンで入れられないブラウザは手順を出す
    const p = askInstall; askInstall = null; p.prompt();
    const r = await p.userChoice.catch(() => null);
    if (!r || r.outcome !== "accepted") $("a2And").hidden = false;
  });
  $("a2Skip").addEventListener("click", () => { store.set("a2Skip", Date.now() + 3 * 864e5); $("a2hs").hidden = true; if (curView !== "app") show(curView); });
  let inappSkip = false;
  function drawInApp(on) {
    const box = $("inapp");
    if (!INAPP || inappSkip || !on) { box.hidden = true; return false; }
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    const browser = ios ? "Safari" : "Chrome";
    $("inappName").textContent = INAPP;
    $("inappTitle").textContent = browser + "で開き直してください";
    const url = location.origin + location.pathname;
    const open = $("inappOpen");
    if (INAPP === "LINE") {
      open.hidden = false; open.href = url + "?openExternalBrowser=1"; open.textContent = browser + "で開く";
      $("inappHow").textContent = "";
    } else {
      open.hidden = true;
      $("inappHow").textContent = "右上や右下の「…」→「ブラウザで開く」。なければ、アドレスをコピーして" + browser + "に貼り付けてください。";
    }
    box.hidden = false;
    return true;
  }
  $("inappCopy").addEventListener("click", async (e) => {
    const url = location.origin + location.pathname;
    try { await navigator.clipboard.writeText(url); e.target.textContent = "コピーしました"; }
    catch { prompt("このアドレスをコピーしてください", url); }
  });
  $("inappSkip").addEventListener("click", () => { inappSkip = true; $("inapp").hidden = true; show(curView); });
  let lastTab = "tabHome";                    // 設定を閉じたときに戻る先
  let loading = false;                         // Moodle から読み込み中
  function setTab(id) {
    if (!["tabSet", "tabNt", "tabHelp", "tabProf", "tabBuddy"].includes(id)) lastTab = id;
    ["tabHome", "tabTasks", "tabTT", "tabFr", "tabSet", "tabNt", "tabHelp", "tabProf", "tabBuddy"].forEach((t) => { $(t).hidden = t !== id; });
    document.querySelectorAll("#tabs button").forEach((b) => {
      if (b.dataset.tab === id) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    $("btnSet").setAttribute("aria-pressed", String(id === "tabSet"));
    $("btnNt").setAttribute("aria-pressed", String(id === "tabNt"));
    $("btnProf").setAttribute("aria-pressed", String(id === "tabProf"));
    window.scrollTo(0, 0);
    if (!data && ["tabHome", "tabTasks", "tabTT"].includes(id)) $(id).replaceChildren(notYet());
    if (id === "tabHome" && data) renderHome();
    if (id === "tabTT") renderTT();
    if (id === "tabFr") renderFriends(true);
    if (id === "tabSet") renderSettings();
    if (id === "tabNt") renderNotify();
    if (id === "tabHelp") renderHelp();
    if (id === "tabProf") renderProfile();
    if (id === "tabBuddy") renderBuddy();
    drawA2HS("app");
  }

  // まだ一度も読めていないとき：真っ白にせず、いまの様子と「もう一度」を出す（v0.9.138）
  function notYet() {
    const w = loading ? emptyBuddy("Moodleから読み込んでいます", "", "look", 84) : emptyBuddy("Moodleにつながりませんでした", "少し待ってから、もう一度試してください。", "worry", 84);
    if (!loading) { const b = el("button", "ghost home-go", "もう一度読み込む"); b.type = "button"; b.addEventListener("click", () => refresh()); w.append(b); }
    return w;
  }
  const live = () => (data ? data.events.filter((e) => !done[e.id] && e.due > Date.now() / 1000) : []);
  // 期限切れ（7日以内・済にしていないもの）。Moodle のタイムラインは提出済みを出さないので、残っているのは未提出のはず
  const overdue = () => (data ? data.events.filter((e) => !done[e.id] && e.due <= Date.now() / 1000 && e.due > Date.now() / 1000 - OVERDUE_S) : []);

  // 締切の日付が Moodle に載っていない課題（v0.9.132、K.undated）。済の記録は120日残す
  function undatedTasks() {
    if (!data) return [];
    const have = new Set(data.events.map((e) => (e.course && e.course.id) + ":" + e.title)), far = Math.floor(Date.now() / 1000) + 120 * 86400;
    return ttCourses().flatMap((c) => ((att[c.id] || {}).open || []).filter((m) => !have.has(c.id + ":" + K.plain(m.title)))
      .map((m) => ({ id: m.id, title: K.plain(m.title), url: m.url, due: far, past: att[c.id].past, course: { id: c.id, name: c.name } })));
  }

  const DOW = ["日", "月", "火", "水", "木", "金", "土"];
  const pad = (n) => String(n).padStart(2, "0");
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
  function setStatus(text, ng) { $("status").textContent = text; $("status").className = "status" + (ng ? " ng" : ""); }
  function fetchedText() {
    if (!data) return "";
    const m = Math.round((Date.now() - data.fetchedAt) / 60000);
    return m < 1 ? "いま更新しました" : K.agoText(m * 60) + "に更新";
  }
  function drawDate() {
    const d = new Date();
    $("today").textContent = `${d.getMonth() + 1}月${d.getDate()}日（${DOW[d.getDay()]}）`;
  }

  // アイコンのバッジ（v0.9.54）：今日・明日の締切と期限切れの数。ホーム画面のアプリで通知を許可していると出る（WebKit の Badging API）
  function drawBadge() {
    if (!("setAppBadge" in navigator)) return;
    const end = new Date(); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + 2);
    const n = store.get("badge", true) && data ? live().filter((e) => e.due <= end / 1000).length + overdue().length : 0;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  }
  function render() {
    if (!data || termsOld()) return;
    drawBadge();
    drawDate();
    setStatus(fetchedText());
    renderTasks(live(), Date.now() / 1000);
    renderHome();
    renderTT();
    srvSync();
    drawBell();
    if (addGo) { addGo = false; setTab("tabFr"); }   // QRコードから開いた
    if (!polled) { polled = true; pollReqs(); dropSrvIfUnused(); if (location.hash === "#fr") { history.replaceState(null, "", location.pathname); setTab("tabFr"); } }
    if (!EMBED && !store.get("tour", 0) && !tourOn && !addCode && $("tabFr").hidden) setTimeout(startTour, 500);
    else setTimeout(askAtt, 800);
    if (sessionStorage.getItem("moolet-imported")) { sessionStorage.removeItem("moolet-imported"); setTimeout(() => cheer("データを引き継いだよ。おかえり！", "happy"), 900); }
  }
  let polled = false;

  // はじめてのツアー：周りを暗くして、光っているところを押しながら覚える
  let tourOn = false;
  function startTour() {
    if (tourOn || !data || $("btnSet").hidden) return;   // ログイン後の画面でだけ
    tourOn = true;
    setTab("tabHome");
    // 「a, b」と書いたら、a があれば a、なければ b（見えていて大きさのあるものだけ）
    const vis = (q) => {
      for (const one of q.split(",")) {
        const n = [...document.querySelectorAll(one.trim())].find((x) => x.offsetParent !== null && x.offsetHeight > 0);
        if (n) return n;
      }
      return null;
    };
    // v0.9.108 5画面だけ（前は約20）。残りは「使い方」に。pet＝相棒をタップ、pre＝見せる前に開く画面
    const bell = $("btnNt").offsetParent !== null;
    const STEPS = [
      { q: "#tabHome .home-now", pre: "tabHome", t: "ようこそ！ここがホーム", b: "いまの授業か、次の授業が出ます。出席の画面がある授業は、右上の「出席」でMoodleの出席画面が開きます。" },
      { q: "#topBuddy", pre: "tabHome", t: "相棒をなでてみよう", b: "光っている相棒をタップしてください。長押しすると、名前や性格を変えられます。", pet: true },
      { q: "#tabTasks .next-wrap, #tabTasks .empty, #tabTasks", pre: "tabTasks", t: "課題", b: "締切の近い順に並びます。提出したら「済」を押すと、一覧から外れます。" + (bell ? "締切の通知は、右上のベルから始められます。" : "") },
      { q: "#tabTT .grid-card", pre: "tabTT", t: "時間割", b: "空いているマスを押すと、授業を入れられます。" },
      { q: "#tabFr .sec, #tabFr .card, #tabFr .note", pre: "tabFr", t: "フレンド", b: "友だちと時間割を見せ合うと、同じ授業や空きコマが分かります。くわしい説明は、設定の「使い方」にあります。", last: true },
    ];
    const curTab = () => ["tabHome", "tabTasks", "tabTT", "tabFr", "tabSet", "tabNt", "tabHelp", "tabProf", "tabBuddy"].find((t) => !$(t).hidden);
    const ov = el("div", "tour"), hole = el("div", "tour-hole"), tip = el("div", "tour-tip");
    const ti = el("b", ""), bo = el("p", ""), row = el("div", "tour-row");
    const skip = el("button", "plain", "とばす"), nx = el("button", "", "次へ");
    skip.type = nx.type = "button";
    row.append(skip, nx); tip.append(ti, bo, row);
    // 読み上げ・キーボードでも進めるように（v0.9.61）：ダイアログとして名前を付け、押す手順にも「代わりに押す」を出す
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    ti.id = "tourTitle"; bo.id = "tourBody"; ov.setAttribute("aria-labelledby", "tourTitle"); ov.setAttribute("aria-describedby", "tourBody");
    tip.tabIndex = -1;
    ov.append(hole, tip); document.body.append(ov);
    let i = -1, target = null;
    const end = () => { tourOn = false; store.set("tour", 1); ov.remove(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
    function place() {
      if (!target) return;
      const r = target.getBoundingClientRect(), pad = 6;
      Object.assign(hole.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
      const below = r.top + r.height / 2 < innerHeight / 2;
      tip.style.top = below ? Math.min(r.bottom + 14, innerHeight - tip.offsetHeight - 10) + "px" : "";
      tip.style.bottom = below ? "" : Math.min(innerHeight - r.top + 14, innerHeight - tip.offsetHeight - 10) + "px";
    }
    function go() {
      i++;
      for (; i < STEPS.length; i++) {
        if (STEPS[i].pre && curTab() !== STEPS[i].pre) setTab(STEPS[i].pre);
        if (vis(STEPS[i].q)) break;
      }   // 出ていない部品（通知の準備中など）はとばす
      if (i >= STEPS.length) return end();
      const st = STEPS[i];
      target = vis(st.q);
      target.scrollIntoView({ block: "center" });
      ti.textContent = st.t; bo.textContent = st.b;
      const act = st.pet;
      nx.hidden = false; nx.textContent = st.last ? "はじめる" : act ? "代わりに押す" : "次へ";
      nx.classList.toggle("quiet", !!act);
      setTimeout(() => tip.focus({ preventScroll: true }), 50);
      ov.classList.toggle("tap", !!act);
      requestAnimationFrame(place);
    }
    // 暗いところは押せない。光っているところを押したときだけ、その部品を押して次へ
    const inHole = (e) => { const r = hole.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    let petAt = -1;
    ov.addEventListener("click", (e) => {
      if (tip.contains(e.target)) return;
      const st = STEPS[i];
      if (st && st.pet && inHole(e) && petAt !== i) {
        petAt = i;
        const sv = target.querySelector("svg.mascot");
        if (sv) pet(sv, e.clientX, e.clientY);
        bo.textContent = "なでると、相棒がひとこと返してくれます。";
        setTimeout(go, 1600); return;
      }
    });
    nx.addEventListener("click", () => {
      const st = STEPS[i]; if (!st) return;
      if (st.last) { end(); return setTab("tabHome"); }
      if (st.pet && petAt === i) return;   // もうなでた（次の画面に進むところ）
      if (st.pet) { petAt = i; const sv = target.querySelector("svg.mascot"), r = target.getBoundingClientRect(); if (sv) pet(sv, r.left + r.width / 2, r.top + r.height / 2); return setTimeout(go, 900); }
      go();
    });
    skip.addEventListener("click", end);
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    go();
  }

  function dot(id) { const d = el("span", "dot"); d.style.background = K.courseColor(id); return d; }
  // キャラの返事：画面の下に小さな吹き出し。押したことに返事をする（「もどす」を付けられる）
  let cheerT = 0;
  // v0.9.66 出席は「戻ってきたら聞く」：出席ボタンでMoodleへ行き、アプリに戻ったら相棒が「出席できた？」。できた、で1回数える
  // （大学の自動出欠は記録をアプリから読めないため。押しただけでは数えない）
  function goAtt(c) {
    store.set("attAsk", { cid: c.id, at: Date.now(), day: todayKey() });
    setTimeout(() => cheer(persona().att, "wink"), 400);
  }
  function askAtt() {
    const q = store.get("attAsk", null);
    if (!q) return;
    const age = Date.now() - q.at;
    if (q.day !== todayKey() || age > 3 * 3600e3) { store.del("attAsk"); return; }
    if (age < 4000) return;   // 開いてすぐ戻ったときは聞かない（まだ送っていない）
    const c = ttCourses().find((x) => x.id === q.cid);   // ゼミなど、今学期の分類の外から置いた授業も（v0.9.138）
    if (!c) { store.del("attAsk"); return; }
    const x = cnt[c.id] || { dates: [], adj: 0 };
    if (x.dates.includes(todayKey())) { store.del("attAsk"); return; }
    const name = nick[c.id] || K.shortName(c.name);
    cheer(`${name}、出席できた？`, "look", () => {
      x.dates = x.dates.concat(todayKey()); cnt[c.id] = x; store.set("cnt", cnt); store.del("attAsk"); attBond(c.id);
      renderHome(); renderTT(); setTimeout(() => cheer(buddyOff() ? "出席を1回記録しました" : pickLine(persona().done), "happy"), 200);
    }, "できた");
    const box = document.querySelector(".cheer");
    if (!box) return;
    clearTimeout(cheerT);   // 答えるまで出しておく
    const no = el("button", "cheer-undo cheer-no", "まだ"); no.type = "button";
    no.addEventListener("click", () => { store.del("attAsk"); box.remove(); cheer("Moodleで「出席」を送ってから、もう一度ボタンを押してね", "worry"); });
    box.append(no);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(askAtt, 500); });
  // 通信の失敗は alert ではなく相棒の吹き出しで（v0.9.61）
  const oops = (e) => cheer(/fetch|network|load failed/i.test((e && e.message) || "") || !(e && e.message) ? "通信できませんでした。電波を確かめて、もう一度押してね" : e.message, "worry");
  function cheer(text, mood = "happy", undo, undoLabel = "もどす") {
    document.querySelectorAll(".cheer").forEach((n) => n.remove());
    const c = el("div", "cheer"); c.setAttribute("role", "status");
    // 上のバーに相棒がいれば、その相棒の口から吹き出しを出す（顔は上の相棒が変える）。いなければ下に顔つきで
    const tb = $("topBuddy"), face = tb && !tb.hidden && tb.querySelector(".tb-face svg");
    if (face) {
      c.classList.add("from-top");
      const r = tb.getBoundingClientRect();
      c.style.top = Math.round(r.bottom + 8) + "px";
      setMood(face, mood); face.classList.remove("petted");
      clearTimeout(face._t);
      face._t = setTimeout(() => { face.setAttribute("class", "mascot"); drawTopBuddy(); }, undo ? 6000 : 1800);
      c.append(el("span", "cheer-t", text));
    } else c.append(mascot(mood, 40), el("span", "cheer-t", text));
    if (undo) {
      const u = el("button", "cheer-undo", undoLabel); u.type = "button";
      u.addEventListener("click", () => { undo(); c.remove(); });
      c.append(u);
    }
    document.body.append(c);
    clearTimeout(cheerT);
    // 「もどす」付きは6秒。指やフォーカスが乗っている間は消さない
    const bye = () => { if (c.matches(":hover, :focus-within")) { cheerT = setTimeout(bye, 1000); return; } c.classList.add("out"); setTimeout(() => c.remove(), 300); };
    cheerT = setTimeout(bye, Math.min(9000, Math.max(undo ? 6000 : 1800, String(text).length * 110)));   // 長い文は読める時間だけ残す（v0.9.58）
  }
  // 相棒の性格（v0.9.51）。済・全部片づいた・出席のときのセリフ。傷つける言い方・脅し・束縛はしない
  // 性格（v0.9.56）：セリフは talk.js の MOOLET_LINES に性格ごと100個。all と att は読むたびに1つ選ぶ
  const PNAME = { yasashii: "やさしい", tomo: "ともだち", koibito: "恋人", tsundere: "ツンデレ", omome: "重め", shachiku: "社畜", shitsuji: "執事", kansai: "関西" };
  const LINES = globalThis.MOOLET_LINES || {};
  const PERSONA = {}, TALK = {};
  Object.keys(PNAME).forEach((k) => {
    const L = LINES[k] || { done: ["おつかれ！"], all: ["ぜんぶ片づいた！"], att: ["いってらっしゃい"] };
    TALK[k] = { gen: L.gen, soon: L.soon, night: L.night, morning: L.morning, free: L.free };
    PERSONA[k] = { name: PNAME[k], done: L.done, talk: TALK[k],
      get all() { return pickLine(L.all); }, get att() { return pickLine(L.att); }, allList: L.all, attList: L.att };
  });
  // 相棒を隠している人には、口調のないふつうの文
  const PLAIN = { name: "ふつう", done: ["済にしました"], talk: {}, all: "すべて済にしました", att: "出席を送ったら、Mooletに戻ってください", allList: [], attList: [] };
  const persona = () => buddyOff() ? PLAIN : PERSONA[store.get("persona", "tomo")] || PERSONA.tomo;
  const pickLine = (a) => a[Math.floor(Math.random() * a.length)];
  function checkBtn(e) {
    const b = el("button", "check");
    b.type = "button";
    b.innerHTML = CHECK + '<span class="check-lab">済</span>';   // 丸だけでは伝わらないので字を添える（v0.9.53）
    b.title = "済にする（一覧から外す）";
    b.setAttribute("aria-label", e.title + " を済にする");
    b.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (b.classList.contains("pop")) return;
      done[e.id] = e.due;
      // v0.9.96 同じ課題で点が入るのは1回だけ（済→戻す→済 で無限に上がらないように）
      const bb0 = bond(); bb0.got = bb0.got || {};
      const gain = bb0.got[e.id] ? 0 : 2 + (e.due > Date.now() / 1000 ? 1 : 0);
      if (gain) { bb0.got[e.id] = e.due; Object.keys(bb0.got).forEach((k) => { if (bb0.got[k] < Date.now() / 1000 - 60 * 86400) delete bb0.got[k]; }); store.set("bond", bb0); addBond(gain); }
      Object.keys(done).forEach((k) => { if (done[k] < Date.now() / 1000 - 7 * 86400) delete done[k]; });
      store.set("done", done);
      // 丸が緑にふくらんでから一覧が変わる。キャラが返事をして、「もどす」で取り消せる
      b.classList.add("pop");
      const row = b.closest(".item, .next-wrap"); if (row) row.classList.add("leaving");
      const left = live().length;
      setTimeout(() => {
        render();
        cheer(left ? pickLine(persona().done) : persona().all, left ? "happy" : "wink",
          () => { delete done[e.id]; store.set("done", done); if (gain) { const bb = bond(); bb.t = Math.max(0, bb.t - gain); bb.wn = Math.max(0, bb.wn - gain); if (bb.got) delete bb.got[e.id]; store.set("bond", bb); } render(); });
      }, 320);
    });
    return b;
  }
  function courseLine(e, cls) {
    const c = el("span", cls);
    if (e.course) { c.append(dot(e.course.id)); c.append(el("span", "", e.course.name)); }
    return c;
  }
  // 締切の日のまとまり：今日・明日・今週・それ以降
  function groupOf(due) {
    const d = K.dueAt(due).day, t = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(d) - day(t)) / 86400000);
    if (diff <= 0) return "今日";
    if (diff === 1) return "明日";
    if (diff < 7) return "7日以内";
    return "それ以降";
  }

  const udAll = new Set();   // 残りも開いた授業
  let taskFilter = null;   // v0.9.76 授業で絞り込み（授業id）。アプリを開き直すと「すべて」に戻る
  function renderTasks(ev, now) {
    const box = $("tabTasks"), doneOpen = !!box.querySelector(".done-box[open]");   // 続けて戻せるように、開いたままにする
    box.textContent = "";
    const ud0 = undatedTasks();
    const dl = data.events.filter((e) => done[e.id] && e.due > now).sort((a, b) => a.due - b.due).concat(ud0.filter((e) => done[e.id]));
    const doneN = dl.length;
    let od = overdue(), ud = ud0.filter((e) => !done[e.id]);
    // 授業で絞り込むチップ（よその課題アプリの定番）。課題のある授業が2つ以上のときだけ
    const cids = new Map();
    od.concat(ev, ud).forEach((e) => { if (e.course) cids.set(e.course.id, nick[e.course.id] || K.shortName(e.course.name)); });
    if (taskFilter && !cids.has(taskFilter)) taskFilter = null;
    if (cids.size >= 2) {
      const bar = el("div", "task-chips");
      const chip = (label, id, n) => {
        const b = el("button", "chip");
        b.type = "button"; b.setAttribute("aria-pressed", String(taskFilter === id));
        if (id) { b.append(dot(id)); }
        b.append(el("span", "", label), el("small", "", String(n)));
        b.addEventListener("click", () => { taskFilter = id; render(); });
        return b;
      };
      bar.append(chip("すべて", null, od.length + ev.length + ud.length));
      [...cids].forEach(([id, name]) => bar.append(chip(name, id, od.concat(ev, ud).filter((e) => e.course && e.course.id === id).length)));
      box.append(bar);
    }
    if (taskFilter) { const f = (e) => e.course && e.course.id === taskFilter; od = od.filter(f); ev = ev.filter(f); ud = ud.filter(f); }
    if (od.length) {
      const sec = el("div", "sec od-sec");
      sec.append(el("h2", "", "期限切れ（未提出のまま）"), el("span", "count", od.length + "件"));
      const ul = el("div", "list od-list");
      od.forEach((e) => {
        const row = el("div", "item u-over"), a = el("a");
        a.href = e.url; a.target = "_blank"; a.rel = "noopener";
        a.append(el("span", "t", e.title), courseLine(e, "c"));
        const when = el("span", "when");
        when.append(el("b", "", K.dueAt(e.due).md), el("small", "", K.agoText(now - e.due)));
        row.append(a, when, checkBtn(e));
        ul.append(row);
      });
      box.append(sec, ul, el("p", "muted small od-note", "遅れて出せるかは Moodle で確かめてね。"));
    }

    if (!ev.length) {
      const odN = od.length, rest = odN || ud.length;
      const em = emptyBuddy(rest ? "これからの締切はありません" : "ぜんぶ片づいてる", odN ? "上の期限切れだけ、Moodleで確かめてください" : rest ? "下の課題は、Moodleで締切を確かめてください" : "今出せる課題はありません。ひと休みしよう", rest ? "look" : "happy", 96);
      em.classList.add("empty");
      box.append(em);
    } else {
      // 次の締切
      const f = ev[0], fl = f.due - now;
      const wrap = el("div", "next-wrap");
      const next = el("a", "next u-" + K.urgency(fl));
      next.href = f.url; next.target = "_blank"; next.rel = "noopener";
      const ttl = el("div", "ttl", f.title);
      if (f.mod === "quiz") ttl.append(el("span", "tag tag-quiz", "小テスト"));
      next.append(el("div", "lab", "次の締切"), el("div", "left", K.leftText(fl)), ttl,
        courseLine(f, "meta"), el("div", "due", K.fmtDue(f.due) + " まで"));
      wrap.append(next, checkBtn(f));
      box.append(wrap);

      // 残りを日ごとに
      const groups = new Map();
      ev.slice(1).forEach((e) => { const g = groupOf(e.due); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); });
      groups.forEach((list, g) => {
        const sec = el("div", "sec");
        sec.append(el("h2", "", g), el("span", "count", list.length + "件"));
        const ul = el("div", "list");
        list.forEach((e) => {
          const left = e.due - now, at = K.dueAt(e.due);
          const row = el("div", "item u-" + K.urgency(left));
          if (e.course) row.style.setProperty("--cc", K.courseColor(e.course.id));
          const a = el("a");
          a.href = e.url; a.target = "_blank"; a.rel = "noopener";
          const t = el("span", "t", e.title);
          if (e.mod === "quiz") t.append(el("span", "tag tag-quiz", "小テスト"));
          if (e.extra) t.append(el("span", "tag", "タイムライン外"));
          a.append(t, courseLine(e, "c"));
          const when = el("span", "when");
          // 今日：時刻＋残り時間、明日：時刻だけ（見出しが「明日」）、それ以降：日付＋残り日数
          when.append(el("b", "", g === "今日" || g === "明日" ? at.hm : at.md));
          if (g !== "明日") when.append(el("small", "", K.leftText(left).replace("あと", "")));
          row.append(a, when, checkBtn(e));
          ul.append(row);
        });
        box.append(sec, ul);
      });
    }
    // 締切の日付が載っていない課題（v0.9.132）：1つの授業につき3件まで。残りは押すと出る
    if (ud.length && !EMBED) {
      const sec = el("div", "sec"), ul = el("div", "list"), by = new Map();
      sec.append(el("h2", "", "その他の課題"), el("span", "count", ud.length + "件"));
      ud.forEach((e) => { if (!by.has(e.course.id)) by.set(e.course.id, []); by.get(e.course.id).push(e); });
      by.forEach((list, id) => {
        const rows = list.map((e) => {
          const row = el("div", "item u-calm"), a = el("a"); a.href = e.url; a.target = "_blank"; a.rel = "noopener";
          a.append(el("span", "t", e.title), courseLine(e, "c")); row.append(a);
          if (e.past) { const w = el("span", "when"); w.append(el("b", "", e.past), el("small", "", "これまで")); row.append(w); }
          row.append(checkBtn(e)); return row;
        });
        const all = udAll.has(id) || rows.length <= 4;
        ul.append(...(all ? rows : rows.slice(0, 3)));
        if (!all) {
          const m = el("button", "plain rank-all", `${nick[id] || K.shortName(list[0].course.name)}の残り${rows.length - 3}件`); m.type = "button";
          m.addEventListener("click", () => { udAll.add(id); render(); }); ul.append(m);
        }
      });
      box.append(sec, ul);
    }
    // 済にした課題：たたんだ一覧で1件ずつ戻せる（よその課題アプリの「完了済み」）。全部戻すボタンもその中に（v0.9.76）
    if (doneN) {
      const det = el("details", "done-box"); det.open = doneOpen;
      det.append(el("summary", "", `済にした課題（${doneN}件）`));
      const ul = el("div", "list");
      dl.forEach((e) => {
        const row = el("div", "item done-row");
        const a = el("a"); a.href = e.url; a.target = "_blank"; a.rel = "noopener";
        a.append(el("span", "t", e.title), courseLine(e, "c"));
        const back = el("button", "plain", "戻す"); back.type = "button";
        back.addEventListener("click", () => {
          const v = done[e.id]; delete done[e.id]; store.set("done", done); render();
          cheer("一覧に戻したよ", "happy", () => { done[e.id] = v; store.set("done", done); render(); });
        });
        row.append(a, back); ul.append(row);
      });
      det.append(ul);
      if (doneN > 1) {
        const u = el("button", "plain", `${doneN}件ぜんぶ戻す`);
        u.type = "button";
        u.style.cssText = "display:block;margin:10px auto 0";
        u.addEventListener("click", () => {
          const ids = dl.map((e) => e.id), prev = ids.map((id) => [id, done[id]]);
          ids.forEach((id) => delete done[id]); store.set("done", done); render();
          cheer(`${ids.length}件を一覧に戻したよ`, "happy", () => { prev.forEach(([id, v]) => { done[id] = v; }); store.set("done", done); render(); });
        });
        det.append(u);
      }
      box.append(det);
    }
  }

  /* ---------- プロフィール：名前・入学年度・卒業見込み（このスマホの中に保存） ---------- */
  let prof = store.get("prof", {});            // { name, enroll: 2024, grad: "2028-3" }
  // 相棒の画面（v0.9.51）：上の相棒の長押し、またはプロフィールの一番下から
  function renderBuddy() {
    const box = $("tabBuddy");
    box.textContent = "";
    const head = el("div", "set-head");
    const bk = el("button", "plain", "‹ もどる"); bk.type = "button";
    bk.addEventListener("click", () => setTab(lastTab));
    head.append(bk, el("h2", "", buddyName()));
    box.append(head);
    // 相棒：いつでもここにいる。なでられる
    const buddy = el("div", "card buddy");
    buddy.append(mascot("look", 110), el("p", "muted small pet-count", petText()));
    const pick = el("div", "buddy-pick");
    Object.keys(BUDDY).forEach((k) => {
      const bt = el("button", "bp" + (k === myBuddy() ? " on" : "")); bt.type = "button";
      bt.setAttribute("aria-pressed", k === myBuddy()); bt.setAttribute("aria-label", "相棒を" + BUDDY[k] + "にする");
      const mini = mascot("look", 34, k); mini.classList.add("no-pet");
      bt.append(mini, el("span", "", BUDDY[k]));
      bt.addEventListener("click", () => { store.set("buddy", k); srvSync(); renderBuddy(); });
      pick.append(bt);
    });
    // 名前：はじめは「相棒」。自分で付けられる（このスマホの中だけ）
    const nr = el("div", "buddy-name-row"), ni2 = el("input"); ni2.type = "text"; ni2.maxLength = 10;
    ni2.value = store.get("buddyName", ""); ni2.placeholder = "相棒"; ni2.setAttribute("aria-label", "相棒の名前");
    const ns = el("button", "ghost", "名前を付ける"); ns.type = "button";
    const upd = () => { const v = ni2.value.trim(); ns.textContent = v ? "名前を付ける" : "名前を付けない"; };
    ni2.addEventListener("input", upd); upd();
    ns.addEventListener("click", () => { store.set("buddyName", ni2.value.trim().slice(0, 10)); drawTopBuddy(); renderBuddy(); srvSync(); cheer(`「${buddyName()}」だね。よろしく`, "happy"); });
    nr.append(ni2, ns);
    buddy.append(nr, pick);
    // 性格：押すとその性格でひとこと
    const pr = el("div", "persona-pick");
    pr.append(el("span", "persona-lab", "性格"));
    Object.keys(PERSONA).forEach((k) => {
      const on = k === store.get("persona", "tomo");
      const b2 = el("button", "chip" + (on ? " on" : ""), PERSONA[k].name); b2.type = "button"; b2.setAttribute("aria-pressed", on);
      b2.addEventListener("click", () => { store.set("persona", k); renderBuddy(); srvSync(); cheer(pickLine(PERSONA[k].done), "happy"); });
      pr.append(b2);
    });
    buddy.append(pr);
    const hl = el("label", "buddy-home"), hc = el("input"); hc.type = "checkbox"; hc.checked = store.get("buddyHome", true);
    hc.addEventListener("change", () => { store.set("buddyHome", hc.checked); drawTopBuddy(); });
    hl.append(hc, el("span", "", "上のバーに相棒を出す"));
    buddy.append(hl);
    box.append(buddy);
  }
  function renderProfile() {
    const box = $("tabProf");
    box.textContent = "";
    const head = el("div", "set-head");
    const bk = el("button", "plain", "‹ もどる"); bk.type = "button";
    bk.addEventListener("click", () => setTab(lastTab));
    head.append(bk, el("h2", "", "プロフィール"));
    box.append(head);
    const save = () => { store.set("prof", prof); };

    // 名前
    const nc = el("div", "card");
    // アイコン（v0.9.131）：押すと選ぶ画面
    const ic = el("button", "icon-edit"); ic.type = "button"; ic.setAttribute("aria-label", "アイコンを変える");
    const icName = () => (srv && srv.fr && srv.name) || prof.name || "？";
    const drawIc = () => ic.replaceChildren(avatar(icName(), false, myIcon(), myPic()), el("span", "", "変える"));
    ic.addEventListener("click", () => openIcon(icName(), drawIc));
    drawIc();
    const nh = el("div", "icon-head"), nt = el("div");
    nt.append(el("h2", "", "名前とアイコン"), el("p", "muted", "友だちと、同じグループの人に見えます。"));
    nh.append(ic, nt); nc.append(nh);
    const nf = el("form", "fr-add");
    const ni = el("input"); ni.maxLength = 20; ni.value = (srv && srv.fr && srv.name) || prof.name || ""; ni.placeholder = "例：たろう";
    ni.autocomplete = "nickname"; ni.setAttribute("aria-label", "名前");
    const nb = el("button", "", "保存"); nb.type = "submit";
    const nmsg = el("p", "msg");
    nf.append(ni, nb);
    nf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = ni.value.trim();
      if (!v) { nmsg.textContent = "名前を入れてください"; nmsg.className = "msg ng"; return; }
      nb.disabled = true;
      try {
        if (srv && srv.fr) { await call("PUT", "/me", { name: v }); srv.name = v; saveSrv(); }
        prof.name = v; save(); drawIc();
        nmsg.textContent = "保存しました"; nmsg.className = "msg ok";
      } catch (err) { nmsg.textContent = err.message; nmsg.className = "msg ng"; }
      nb.disabled = false;
    });
    nc.append(nf, nmsg);

    // 入学と卒業見込み
    const yc = el("div", "card");
    yc.append(el("h2", "", "入学と卒業見込み"));
    const nowY = new Date().getFullYear();
    const sel = (label, opts, val, on) => {
      const l = el("label", "", label), s = el("select");
      opts.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; if (String(v) === String(val)) o.selected = true; s.append(o); });
      s.addEventListener("change", () => on(s.value));
      l.append(s); return l;
    };
    const years = [["", "選んでください"]];
    for (let y = nowY; y >= nowY - 8; y--) years.push([y, y + "年度"]);
    const info = el("p", "prof-info");
    const drawInfo = () => {
      info.textContent = "";
      if (!prof.enroll) return;
      const [cy, ch] = curTerm().split("-").map(Number);
      const grade = cy - prof.enroll + 1;
      let t = grade >= 1 ? `いま ${grade}年生の${ch === 1 ? "前期" : "後期"}` : "";
      if (prof.grad) {
        const [gy, gm] = prof.grad.split("-").map(Number);
        const gk = gm === 3 ? (gy - 1) * 2 + 2 : gy * 2 + 1;   // 卒業する学期（3月卒業＝前の年度の後期）
        const left = gk - (cy * 2 + ch);
        if (left >= 0) t += `・卒業まであと${left}学期`;
      }
      info.textContent = t;
    };
    const grads = [["", "選んでください"]];
    for (let y = nowY + 6; y >= nowY - 1; y--) { grads.push([y + "-3", `${y}年3月`]); grads.push([y + "-9", `${y}年9月`]); }
    const g2 = el("div", "prof-grid");
    g2.append(sel("入学した年度", years, prof.enroll || "", (v) => { prof.enroll = v ? +v : undefined; save(); drawInfo(); viewTerm = null; renderTT(); }),
      sel("卒業見込み", grads, prof.grad || "", (v) => { prof.grad = v || undefined; save(); drawInfo(); }));
    yc.append(g2, info);
    drawInfo();
    const toB = el("button", "plain buddy-link", "相棒の設定（名前・性格・種類） ›"); toB.type = "button";
    toB.addEventListener("click", () => setTab("tabBuddy"));
    if (!buddyOff()) box.firstChild.after(toB);   // 見出しのすぐ下に（v0.9.52）
    box.append(nc, yc, el("p", "muted small", "入学と卒業見込みは、このスマホの中だけに保存します。"));
  }

  /* ---------- ホーム：今の授業・今日明日の締切・今日の時間割 ---------- */
  // その曜日（月=0 … 土=5）の授業を時限の順に
  function dayClasses(wd) {
    const rows = [];
    ttCourses().forEach((c) => { const p = place(c); if (p && p.d === wd && p.p >= 1 && p.p <= MAXP) rows.push([p.p, c]); });
    return rows.sort((a, b) => a[0] - b[0]);
  }
  // 休み中（v0.9.141）：「次に授業が始まる日」を決めた人。その前の日まで、今日の授業は無いものとして扱う
  const backDay = () => { const b = (srv && srv.prefs && srv.prefs.back) || store.get("back", ""); return b > todayKey() ? b : ""; };
  // 決めた日はこのスマホに残す。出席の通知を使う人だけ、止めるためにサーバーにも送る（v0.9.134 からと同じ）
  async function setBack(v) {
    const was = (srv && srv.prefs) || {};
    if (srv && srv.nt && (was.att || was.back)) {
      srv.prefs = Object.assign({}, was, { back: v }); saveSrv();
      try { await call("PUT", "/me", { prefs: srv.prefs }); } catch (e) { srv.prefs = was; saveSrv(); throw e; }
    }
    store.set("back", v);
  }
  const noClass = (d) => K.newYear(d) || dayKey(d) < backDay();   // 授業のない日（年末年始と、自分で決めた休み）
  const breakName = (now) => { const m = now.getMonth() + 1; return m === 12 || (m === 1 && now.getDate() <= 15) ? "冬休み" : m <= 4 ? "春休み" : m >= 7 && m <= 10 ? "夏休み" : "休み"; };
  // 次の授業の日を決める画面：ホームの札・休み中の1行・設定から開く
  function openBreak() {
    const on = backDay(), at = notifyOn() && (srv.prefs || {}).att, day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }, ttl = "次の授業はいつから？";
    const back = el("div", "sheet-back"), sh = el("div", "sheet"), close = () => back.remove(), i = el("input"), msg = el("p", "msg"), ok = el("button", "", on ? "変える" : "決める"), cl = el("button", "ghost sheet-close", "閉じる");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", ttl);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    i.type = "date"; i.min = day(1); i.max = day(120); i.value = on; i.setAttribute("aria-label", "次に授業が始まる日"); ok.type = cl.type = "button";
    const save = async (v) => {
      ok.disabled = true;
      try { await setBack(v); } catch (e) { msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng"; ok.disabled = false; return; }
      close(); renderHome(); if (!$("tabNt").hidden) renderNotify(); if (!$("tabSet").hidden) renderSettings();
      cheer(v ? (buddyOff() ? "休みにしました" : "ゆっくり休んでね") : buddyOff() ? "休みを終わりにしました" : "おかえり！", "happy");
    };
    ok.addEventListener("click", () => {
      if (!i.value || i.value < i.min || i.value > i.max) { msg.textContent = "明日から120日以内の日を選んでください"; msg.className = "msg ng"; return i.focus(); }
      save(i.value);
    });
    cl.addEventListener("click", close);
    const row = el("div", "brk-row"); row.append(i, ok);
    sh.append(el("h2", "sheet-title", ttl), row, el("p", "muted small brk-note", "今日からその前の日まで、ホームに授業を出しません。" + (at ? "出席の通知も止めます。課題の通知はそのままです。" : "")), msg);
    if (on) { const e = el("button", "plain danger rm", "休みを終わりにする"); e.type = "button"; e.addEventListener("click", () => save("")); sh.append(e); }
    sh.append(cl); back.append(sh); document.body.append(back); cl.focus({ preventScroll: true });
  }
  function todayClasses() {
    const wd = new Date().getDay() - 1;                       // 日曜は -1
    return { wd, rows: noClass(new Date()) ? [] : dayClasses(wd) };
  }
  const toMin = (hm) => { const [h, m] = String(hm || "").split(":").map(Number); return h * 60 + (m || 0); };
  // 上のバーの相棒。表情で今の状況を伝える（v0.9.51。前はホームのカードの角）
  const buddyName = () => store.get("buddyName", "") || "相棒";
  function drawTopBuddy() {
    const tb = $("topBuddy");
    tb.hidden = !(curView === "app" && store.get("buddyHome", true) && !buddyOff());
    $("btnReload").hidden = !(curView === "app" && (tb.hidden || !matchMedia("(pointer: coarse)").matches));
    if (tb.hidden || tb.classList.contains("pulling")) return;
    const now = new Date(), ev = data ? live() : [], first = ev.length ? Math.min(...ev.map((e) => e.due)) : 0;
    const h = now.getHours(), { rows } = data ? todayClasses() : { rows: [] };
    const mood = first && first - now / 1000 < 24 * 3600 ? "worry"
      : h < 6 ? "sleep"
      : !ev.length ? "happy"
      : !rows.length ? "sleep" : "look";
    const face = tb.querySelector(".tb-face"), old = face.querySelector("svg");
    if (!old || old.dataset.b !== myBuddy() || !old.classList.contains("m-" + mood) || old.classList.contains("petted")) {
      if (!(old && old.classList.contains("petted"))) {
        const mc = mascot(mood, 40); mc.classList.add("tb-mascot");
        face.replaceChildren(mc);
      }
    }
    tb.querySelector(".tb-name").textContent = buddyName();
    tb.setAttribute("aria-label", `${buddyName()}をなでる（長押しで相棒の画面）`);
  }
  function renderHome() {
    const box = $("tabHome");
    if (!box || !data) return;
    box.textContent = "";
    const now = new Date(), mins = now.getHours() * 60 + now.getMinutes(), pNow = K.periodNow(periods, now);
    const { wd, rows } = todayClasses();

    // 今の授業（なければ今日の次の授業）
    const cur = rows.find(([p]) => p === pNow);
    const nxt = cur ? null : rows.find(([p]) => toMin((periods[p - 1] || [])[0]) > mins);
    const pick = cur || nxt;
    const top = el("div", "card home-now");
    drawTopBuddy();
    // v0.9.74 あいさつと今日のまとめ（よその学生向けアプリのホームの定番）
    {
      const h = now.getHours(), e0 = new Date(now); e0.setHours(23, 59, 59, 999);
      const endT = e0.getTime() / 1000, nowT = now.getTime() / 1000;
      // v0.9.125 締切を過ぎた未提出は下の赤い「期限切れ」で出すので、ここでは数えない
      const isToday = (e) => e.due > nowT - 86400 && e.due <= endT + 1 && K.dueAt(e.due).day.toDateString() === now.toDateString();
      const todayAll = data.events.filter((e) => isToday(e) && (e.due > nowT || done[e.id])), late = overdue().some(isToday);
      const tDone = todayAll.filter((e) => done[e.id]).length, leftC = rows.filter(([p]) => { const pt = periods[p - 1] || []; return !(pt[1] && toMin(pt[1]) <= mins); }).length;
      const hi = h < 5 ? "夜ふかしだね" : h < 11 ? "おはよう" : h < 18 ? "こんにちは" : "こんばんは";
      const g = el("div", "home-greet");
      const parts = [], allDone = todayAll.length && tDone === todayAll.length && !late;
      if (!backDay() && (rows.length || ttCourses().some((c) => place(c)))) parts.push(rows.length ? (leftC ? `授業あと${leftC}コマ` : "今日の授業はおしまい") : "今日は授業なし");   // まだ1つも置いていない人には言わない
      // v0.9.141 進み具合の棒と「0/2 済」をやめて、この1行にまとめた
      parts.push(allDone ? "今日の締切はぜんぶ終わった！" : todayAll.length > tDone ? `今日の締切 ${tDone ? "あと" : ""}${todayAll.length - tDone}件` : late ? "今日の残りの締切なし" : "今日の締切なし");
      g.append(el("b", "", hi), el("span", "", parts.join("・")));
      box.append(g);
    }
    const ask = askOff ? null : pushAsk() || breakAsk(now); if (ask) box.append(ask);
    const back = backDay(), t1 = new Date(now); t1.setDate(t1.getDate() + 1);
    const rest = back > dayKey(t1) && ttCourses().some((c) => place(c));   // 始まる日の前の日からは、いつもの「次は明日」。4月に時間割が空なら、入れる案内のほうを出す
    if (rest) {
      const d = new Date(back + "T00:00:00"), r = el("button", "card home-rest"); r.type = "button";
      r.append(el("b", "", breakName(now) + "中"), el("span", "", `授業は ${d.getMonth() + 1}/${d.getDate()}（${DOW[d.getDay()]}）から`), el("span", "chev", "›"));
      r.addEventListener("click", openBreak);
      box.append(r);
    } else if (pick) {
      const [p, c] = pick, pt = periods[p - 1] || [];
      // v0.9.89 「今日の時間割」に統合：次（いま）の授業だけ大きく、ほかは下に小さく
      top.append(el("div", "lab", "今日の時間割"),
        el("div", "home-when", `${cur ? "いま" : "次"}・${p}限${pt[0] ? "・" + pt[0] + "〜" + (pt[1] || "") : ""}`));
      const name = el("button", "home-cls", nick[c.id] || K.shortName(c.name)); name.type = "button";
      name.addEventListener("click", () => openSheet(c, wd, p));
      top.append(name);
      // 出席ボタン：カード右上の丸。出席の画面が見つかった授業だけ、時間に関係なく出す（v0.9.94・97）
      const soonStart = !!(att[c.id] && att[c.id].url);   // v0.9.97 出席の画面がある授業だけ出席ボタンを出す
      const x = cnt[c.id] || { dates: [], adj: 0 }, done = x.dates.includes(todayKey());
      if (soonStart) {
        const url = att[c.id] && att[c.id].url;
        // v0.9.94 出席ボタンはカードの右上に（利用者がスクショで指定）。出席の画面がなければ授業のページ
        const a = el("a", "home-attbtn" + (url ? "" : " sub"), "出席");
        a.href = url || c.url; a.target = "_blank"; a.rel = "noopener";
        if (url) a.addEventListener("click", () => goAtt(c));
        top.append(a);
      }

    } else if (!ttCourses().some((c) => place(c))) {
      top.append(emptyBuddy("時間割がまだ空っぽです", "授業を入れると、ここに「いまの授業」と出席ボタンが出ます。", "look", 64));
      const go = el("button", "ghost home-go", "時間割に授業を入れる"); go.type = "button";
      go.addEventListener("click", () => setTab("tabTT"));
      top.append(go);
    } else {
      // 今日はもう授業がない：次に授業がある日の時間割を見せる
      let k = 1, nd = null, nrows = [];
      for (; k <= 14; k++) {
        const d = new Date(now); d.setDate(d.getDate() + k);
        const r = noClass(d) ? [] : dayClasses(d.getDay() - 1);
        if (r.length) { nd = d; nrows = r; break; }
      }
            if (nd) {
        const when = (k === 1 ? "明日" : k === 2 ? "あさって" : "") + `${k <= 2 ? "・" : ""}${nd.getMonth() + 1}/${nd.getDate()}（${DOW[nd.getDay()]}）`;
        top.append(el("div", "home-cls static", "次は" + when));
        const ul = el("div", "home-day");
        nrows.forEach(([p, c]) => {
          const pt = periods[p - 1] || [];
          const wrap = el("div", "home-day-line");
          const b = el("button", "home-day-row"); b.type = "button";
          b.append(el("span", "hd-t", pt[0] || p + "限"), el("span", "hd-p", p + "限"), el("span", "hd-n", nick[c.id] || K.shortName(c.name)));
          b.addEventListener("click", () => openSheet(c, nd.getDay() - 1, p));
          wrap.append(b);
          ul.append(wrap);
        });
        top.append(ul);
      }
    }
    if (!rest) box.append(top);

    // 今日・明日の締切
    const ev = live(), nowS = Date.now() / 1000;
    const end = new Date(); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + 2);
    const nSoon = ev.filter((e) => e.due <= end.getTime() / 1000).length;
    const soon = ev.slice(0, Math.min(Math.max(nSoon, 3), 5));
    const od = overdue();
    if (od.length) {
      const w = el("button", "od-bar"); w.type = "button";
      w.append(el("b", "", `期限切れ ${od.length}件`), el("span", "", "未提出のまま締切を過ぎています ›"));
      w.addEventListener("click", () => setTab("tabTasks"));
      box.append(w);
    }
    const sec = el("div", "sec home-dl-sec");
    // 今日・明日が0件なら「次の締切」（数字の0とリストが食いちがわないように。v0.9.61）
    sec.append(el("h2", "", nSoon ? "近い締切" : "次の締切"));
    if (nSoon) sec.append(el("span", "count keep", `今日・明日 ${nSoon}件`));
    box.append(sec);
    if (!soon.length) { const n = el("p", "note home-empty"); const m = mascot(od.length ? "look" : "happy", 36); m.classList.add("no-pet"); n.append(m, el("span", "", od.length ? "今日・明日の締切はありません" : "今出せる課題はありません")); box.append(n); }
    else {
      const ul = el("div", "list");
      const dayLabel = (d) => {
        const t = new Date(now); t.setHours(0, 0, 0, 0);
        const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - t) / 86400000);
        return diff === 0 ? "今日" : diff === 1 ? "明日" : `${d.getMonth() + 1}/${d.getDate()}（${DOW[d.getDay()]}）`;
      };
      soon.forEach((e) => {
        const left = e.due - nowS, at = K.dueAt(e.due);
        const row = el("div", "item u-" + K.urgency(left));
        const a = el("a"); a.href = e.url; a.target = "_blank"; a.rel = "noopener";
        a.append(el("span", "t", e.title), courseLine(e, "c"));
        const when = el("span", "when");
        when.append(el("b", "", `${dayLabel(at.day)} ${at.hm}`), el("small", "", K.leftText(left).replace("あと", "")));
        row.append(a, when, checkBtn(e));
        ul.append(row);
      });
      box.append(ul);
    }
    if (ev.length > soon.length) {
      const all = el("button", "plain home-more", `課題をすべて見る（${ev.length}件）›`); all.type = "button";
      all.addEventListener("click", () => setTab("tabTasks"));
      box.append(all);
    }

    // 今日の時間割：縦のタイムライン。終わった授業は薄く、いまの授業・次の授業に「あと○分」、その授業の課題の数（v0.9.74）
    if (rows.length) {
      const s2 = el("div", "sec");
      s2.append(el("h2", "", "今日の時間割"), el("span", "count", rows.length + "コマ"));
      const tasksBy = {};
      live().forEach((e) => { if (e.course) tasksBy[e.course.id] = (tasksBy[e.course.id] || 0) + 1; });
      const list = el("div", "td-list");
      let marked = !!pick;
      rows.forEach(([p, c]) => {
        if (pick && p === pick[0]) return;   // 大きく出している授業は除く
        const pt = periods[p - 1] || [], st = toMin(pt[0]), en = toMin(pt[1]);
        const past = pt[1] && en <= mins, isNow = p === pNow;
        const isNext = !isNow && !past && !marked && !rows.some(([q]) => q === pNow);
        if (isNow || isNext) marked = true;
        // v0.9.87 1行ずつの静かな一覧（色・強弱なし、スクロールせず全部見える）
        const row = el("button", "td-row" + (past ? " past" : "") + (isNow ? " now" : "")); row.type = "button";
        row.addEventListener("click", () => openSheet(c, wd, p));
        row.append(el("span", "p", p + "限"), el("span", "tm", pt[0] || ""), el("span", "t", nick[c.id] || K.shortName(c.name)));
        let note = "";
        if (isNow) note = pt[1] ? `いま・あと${Math.max(1, en - mins)}分` : "いま";
        else if (isNext && pt[0] && st - mins <= 180) note = st - mins <= 0 ? "まもなく" : `あと${st - mins}分`;
        else if (past) note = "終わり";
        if (tasksBy[c.id]) note = (note ? note + "・" : "") + `課題${tasksBy[c.id]}`;
        row.append(el("span", "n", note));
        list.append(row);
      });
      if (pick) { if (list.children.length) { list.classList.add("in-top"); top.append(list); } }
      else box.append(s2, list);
    }
  }
  // 開いたままでも「いまの授業」が進むよう、1分ごとに描き直す。アプリに戻ってきたときも、すぐ今の時刻に合わせる（v0.9.138）
  const tick = () => { if (!data || document.hidden || curView !== "app") return; drawDate(); if (!DEMO && !$("btnReload").disabled && !$("status").classList.contains("ng")) setStatus(fetchedText()); if (!$("tabHome").hidden) renderHome(); };
  setInterval(tick, 60 * 1000);

  // 表に無いマス（前の版の6限など）に入っている授業は、置いていない扱いにする（表からも一覧からも見えなくなるので。v0.9.138）
  function place(c) { const s = tt[c.id]; return s && s.d >= 0 && s.d <= 5 && s.p >= 1 && s.p <= MAXP ? s : null; }
  // v0.9.137 授業名から曜日・時限を読んで自動で置くのをやめた（代表）。前の版で自動で入っていた授業は、消えないように1回だけ「置いた」ことにする
  function keepAuto() {
    if (store.get("ttFix")) return;
    if (data) {
      data.courses.concat((data.others || []).filter((c) => termKeys(c)[0] < curTerm())).forEach((c) => {
        if (!tt[c.id]) { const q = K.detectSlot(c); if (q) tt[c.id] = q; }
      });
      store.set("tt", tt);
    }
    store.set("ttFix", 1); store.del("seen");
  }
  // 学期：「2026-1（前期）」「2026-2（後期）」。年度は4月はじまり。
  // Moodle の「始まる日」は学期とずれていることがあるので、授業が「終わる日」で決める。
  // 4〜9月に終わる授業は前期、10〜3月に終わる授業は後期（1〜3月ならその前の年度の後期）
  const termOfDate = (d) => {
    const m = d.getMonth();
    if (m >= 3 && m <= 8) return d.getFullYear() + "-1";
    return (m >= 9 ? d.getFullYear() : d.getFullYear() - 1) + "-2";
  };
  function termKeys(c) {
    const t = c.end || c.start;
    return t ? [termOfDate(new Date(t * 1000))] : [];
  }
  const termName = (k) => { const [y, h] = k.split("-"); return `${y}年度 ${h === "1" ? "前期" : "後期"}`; };
  // 今の学期は今日の日付で決める（3月は後期、9月は前期のうち）
  function curTerm() { return termOfDate(new Date()); }
  // 時間割に出す授業。学期を言わなければ今の学期（フレンドや出席にも使う）
  function ttCourses(term) {
    if (!data) return [];
    // v0.9.101 前の学期に置いた授業（もう終わった授業）は今の学期に出さない
    if (!term || term === curTerm()) return data.courses.concat((data.others || []).filter((c) => tt[c.id] && tt[c.id] !== "none" && !(c.end && termKeys(c)[0] < curTerm())));
    // 前の学期：その学期に開かれていた授業（通年の授業は前期・後期の両方に出る）
    return data.courses.concat(data.others || []).filter((c) => termKeys(c).includes(term));
  }
  // 選べる学期：いちばん古い授業の学期から今の学期まで、前期・後期を全部（新しい順）
  function termList() {
    const cur = curTerm();
    let first = cur;
    if (prof.enroll) first = prof.enroll + "-1";             // 入学した年度の前期から
    else data.courses.concat(data.others || []).forEach((c) => termKeys(c).forEach((k) => { if (k < first) first = k; }));
    const out = [];
    let [y, h] = first.split("-").map(Number);
    while (y + "-" + h <= cur && out.length < 20) { out.push(y + "-" + h); if (h === 1) h = 2; else { h = 1; y++; } }
    return out.reverse();
  }
  function saveTT() { store.set("tt", tt); srvSync(); renderHome(); }


  // 時間割のマスに出す名前。末尾の「B」「Ⅱ」などは小さく分けて、本体を読みやすくする
  function cellLabel(c) { return nameLines(nick[c.id] || K.shortName(c.name)); }
  function nameLines(name) {
    // v0.9.68 言葉のかたまりで行を分け、いちばん長い行がマスの幅にちょうど入る大きさにする
    const L = K.cellLines(name);
    const box = el("span", "cname");
    box.style.setProperty("--n", L.n);
    box.setAttribute("aria-label", name);
    L.lines.forEach((t, i) => box.append(el("span", "ln", t + (L.cut && i === L.lines.length - 1 ? "…" : ""))));
    return box;
  }



  // 空いたマスを押したとき：検索窓と、自分の授業の一覧（打つほど近い順に絞る）
  const norm = (x) => (x || "").normalize("NFKC").toLowerCase().replace(/[ぁ-ゖ]/g, (h) => String.fromCharCode(h.charCodeAt(0) + 0x60)).replace(/[\s　・()（）【】\[\]]/g, "");
  function score(c, q) {
    const name = norm(c.name), all = name + norm(c.cat) + norm(c.hint);
    if (name.startsWith(q)) return 100;
    if (name.includes(q)) return 80;
    if (all.includes(q)) return 60;
    let i = 0, hit = 0; // 1文字ずつ順に含むか（飛ばし打ち）
    for (const ch of q) { const j = name.indexOf(ch, i); if (j >= 0) { hit++; i = j + 1; } }
    const r = hit / q.length;
    return r >= 0.6 ? Math.round(r * 50) : 0;
  }
  // 時限が分からない授業を、曜日と時限を選んで置く
  // v0.9.81 時間割のカスタマイズ：表ぜんたいの色と、授業ごとの色
  function openCustom() {
    const back = el("div", "sheet-back"), sh = el("div", "sheet cust");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "時間割の色");
    const close = () => back.remove();
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const draw = () => {
      sh.textContent = "";
      sh.append(el("div", "grip"), el("h2", "", "時間割の色"));
      const skin = el("div", "tt-skin"), curC = store.get("ttColor", "none");
      skin.setAttribute("role", "group"); skin.setAttribute("aria-label", "表ぜんたい");
      [["none", "なし"], ["pastel", "淡い色"], ["rainbow", "虹色"]].forEach(([v, lab]) => {
        const b = el("button", "skin"); b.type = "button"; b.dataset.v = v; b.setAttribute("aria-pressed", String(curC === v));
        b.append(el("i", "skin-i " + v), el("span", "", lab));
        b.addEventListener("click", () => {
          store.set("ttColor", v); renderTT(); draw(); if (v === "rainbow") cheer("フィーバー！", "happy");
          const n = sh.querySelector(`.skin[data-v="${v}"]`); if (n) n.focus({ preventScroll: true });
        });
        skin.append(b);
      });
      sh.append(skin, el("p", "muted", "授業ごとの色"));
      const list = el("div", "cust-list");
      ttCourses(viewTerm).filter((c) => place(c) || (tt[c.id] === "shu" && viewTerm === curTerm())).forEach((c) => {   // 画面に見えている授業だけ
        const row = el("div", "cust-row");
        row.append(el("span", "t", nick[c.id] || K.shortName(c.name)));
        const sw = el("div", "sw");
        const mk = (v, cls, label) => {
          const b = el("button", "swatch " + cls); b.type = "button"; b.setAttribute("aria-label", label);
          if (v && v !== "rainbow") b.style.background = v;
          b.setAttribute("aria-pressed", String((ccol[c.id] || "") === (v || "")));
          b.addEventListener("click", () => { if (v) ccol[c.id] = v; else delete ccol[c.id]; store.set("ccol", ccol); renderTT(); sw.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); });   // 描き直すと一覧が上に戻るので、印だけ替える
          sw.append(b);
        };
        mk("", "auto", "おまかせ");
        CC_SWATCH.forEach((v, i) => mk(v, "", "色" + (i + 1)));
        mk("rainbow", "rbw", "虹色");
        row.append(sw); list.append(row);
      });
      const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
      sh.append(list, cl);
    };
    draw(); back.append(sh); document.body.append(back);
  }
  function openPlace(c, init) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", c.name + "を置く");
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = () => {};   // Esc は全体の処理（closeSheet）にまかせる
    document.addEventListener("keydown", onKey);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    let d = init ? init.d : 0, p = init ? init.p - 1 : 1;
    const seg = (labels, get, set) => {
      const g = el("div", "seg");
      labels.forEach((lab, i) => {
        const b = el("button", "", lab); b.type = "button";
        const sync = () => g.querySelectorAll("button").forEach((x, j) => x.setAttribute("aria-pressed", String(j === get())));
        b.addEventListener("click", () => { set(i); sync(); });
        g.append(b);
      });
      setTimeout(() => g.querySelectorAll("button").forEach((x, j) => x.setAttribute("aria-pressed", String(j === get()))));
      return g;
    };
    const ok = el("button", "", "ここに置く"); ok.type = "button";
    ok.addEventListener("click", () => {
      const taken = ttCourses(viewTerm).find((x) => x.id !== c.id && (() => { const q = place(x); return q && q.d === d && q.p === p + 1; })());
      // 置いたら吹き出しで知らせて「もどす」。入っていた授業は消さずに「入っていない授業」へ（v0.9.61）
      const before = JSON.stringify(tt);
      const undo = () => { tt = JSON.parse(before); saveTT(); renderTT(); };
      if (taken) delete tt[taken.id];
      tt[c.id] = { d, p: p + 1 }; saveTT(); close(); renderTT();
      cheer(`${K.DAYS[d]}曜${p + 1}限に置いたよ` + (taken ? `。「${taken.name}」は外したよ` : ""), "happy", undo);
    });
    const hide = el("button", "plain", "この授業は時間割に出さない"); hide.type = "button";
    hide.addEventListener("click", () => {
      const before = JSON.stringify(tt);
      tt[c.id] = "none"; saveTT(); close(); renderTT();
      cheer("時間割から外したよ。空いているマスを押せば、いつでも戻せるよ", "happy", () => { tt = JSON.parse(before); saveTT(); renderTT(); });
    });
    const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    const shuB = el("button", "plain", "集中講義（曜日・時限が決まっていない）にする"); shuB.type = "button";
    shuB.addEventListener("click", () => {
      const before = JSON.stringify(tt);
      tt[c.id] = "shu"; saveTT(); close(); renderTT();
      cheer("集中講義の欄に入れたよ。時間割の下にあるよ", "happy", () => { tt = JSON.parse(before); saveTT(); renderTT(); });
    });
    sh.append(el("h2", "", c.name), el("p", "muted", "曜日"), seg(K.DAYS.slice(0, 6), () => d, (i) => { d = i; }),
      el("p", "muted", "時限"), seg(["1限", "2限", "3限", "4限", "5限"], () => p, (i) => { p = i; }), ok, cl, shuB, hide);
    back.append(sh); document.body.append(back); ok.focus({ preventScroll: true });
  }
  function openPicker(d, p, term) {
    const past = term && term !== curTerm();
    const back = el("div", "sheet-back");
    const sh = el("div", "sheet picker");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true");
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = () => {};   // Esc は全体の処理（closeSheet）にまかせる
    document.addEventListener("keydown", onKey);
    const top = el("div", "picker-top");
    const cl = el("button", "plain", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    const pt = periods[p - 1] || [];
    const slotName = `${K.DAYS[d]}曜 ${p}限` + (pt[0] ? `（${pt[0]}〜）` : "");
    top.append(el("h2", "", slotName), cl);
    const inp = el("input");
    inp.type = "search"; inp.placeholder = "授業名で探す（ひらがなでもOK）";
    const list = el("div", "pick-rows");
    let shu = false;   // v0.9.136 曜日のない授業（集中講義）として入れる
    const placed = new Set(ttCourses(term).filter((c) => place(c)).map((c) => c.id));
    const nowS = Date.now() / 1000;
    const pool = data.courses.concat(data.others || []).filter((c) => !placed.has(c.id) && tt[c.id] !== "shu" && (past || !(c.end && c.end < nowS && termKeys(c)[0] < curTerm())));   // 終わった前の学期の授業は、入れても今の表に出ない
    const draw = () => {
      list.textContent = "";
      const q = norm(inp.value);
      const hits = !q ? pool.filter((c) => past ? termKeys(c).includes(term) : (!c.end || c.end > nowS))
        : pool.map((c) => [c, score(c, q) + (!c.end || c.end > nowS ? 5 : 0)])
          .filter((x) => x[1] > 5).sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 40);
      if (!hits.length) list.append(el("p", "note", q ? "見つかりませんでした。" : placed.size ? "今学期の授業はぜんぶ置いてあります。" : "今学期の授業が、まだMoodleにありません。"));
      hits.forEach((c) => {
        const b = el("button", "pick-row"); b.type = "button";
        b.append(el("span", "t", c.name), el("span", "c", DEMO ? "" : c.cat || ""));
        b.addEventListener("click", () => {
          if (shu) { const before = JSON.stringify(tt); tt[c.id] = "shu"; saveTT(); close(); renderTT(); checkAttendance(); cheer("集中講義の欄に入れたよ。時間割の下にあるよ", "happy", () => { tt = JSON.parse(before); saveTT(); renderTT(); }); return; }
          ttCourses(term).forEach((x) => { const v = tt[x.id]; if (v && v.d === d && v.p === p) tt[x.id] = "none"; });   // 同じ学期のマスだけ空ける
          tt[c.id] = { d, p }; saveTT(); close(); renderTT(); checkAttendance();
        });
        list.append(b);
      });
    };
    inp.addEventListener("input", draw);
    draw();
    sh.append(top, inp, list);
    if (!past) {
      const sb = el("button", "plain", "集中講義（曜日なし）として入れる"); sb.type = "button";
      sb.addEventListener("click", () => { shu = !shu; top.firstChild.textContent = shu ? "集中講義に入れる授業" : slotName; sb.textContent = shu ? "曜日と時限に入れる" : "集中講義（曜日なし）として入れる"; });
      sh.append(sb);
    }
    back.append(sh);
    document.body.append(back);
  }

  // 授業を押したときの詳しい表示（下から出る）
  function openSheet(c, d, p) {
    const back = el("div", "sheet-back");
    const sh = el("div", "sheet");
    sh.setAttribute("role", "dialog");
    sh.setAttribute("aria-modal", "true");
    sh.setAttribute("aria-label", c.name);
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = () => {};   // Esc は全体の処理（closeSheet）にまかせる
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    document.addEventListener("keydown", onKey);

    sh.append(el("div", "grip"));
    const pt = periods[p - 1] || [];
    sh.append(el("div", "sheet-when", d < 0 ? "集中講義・曜日なし" : `${K.DAYS[d] || ""}曜 ${p}限` + (pt[0] ? `・${pt[0]}〜${pt[1] || ""}` : "")));
    sh.append(el("h2", "sheet-title", c.name));
    if (c.cat && !DEMO) sh.append(el("p", "muted", c.cat));
    // v0.9.103 この授業を取っている・昔とっていた友だち
    {
      const fl = DEMO ? (typeof demoFriends === "function" ? (demoFriends(), friends) : []) : friends;
      const now = fl.filter((f) => (f.tt || []).some((x) => x.cid === c.id)).map((f) => f.name || "（名前なし）");
      const old = fl.filter((f) => !(f.tt || []).some((x) => x.cid === c.id) && (f.past || []).some((x) => x.cid === c.id || x.name === c.name)).map((f) => f.name || "（名前なし）");
      if (now.length || old.length) {
        const fb = el("div", "sheet-fr");
        if (now.length) fb.append(el("p", "", "いっしょに取っている友だち：" + now.join("、")));
        if (old.length) fb.append(el("p", "", "昔とっていた友だち：" + old.join("、")));
        sh.append(fb);
      }
    }

    if (chatInfo && chatInfo.show && ttCourses(curTerm()).some((x) => x.id === c.id)) { const cb = el("button", "ghost sheet-chat", "授業チャット"); cb.type = "button"; cb.addEventListener("click", () => openChat(c, renderTT)); sh.append(cb); }

    // 時間割に出す名前（略称）
    const nk = el("label", "nick");
    nk.append("時間割に出す名前");
    const ni = el("input");
    ni.type = "text"; ni.maxLength = 12; ni.value = nick[c.id] || ""; ni.placeholder = K.shortName(c.name);
    ni.addEventListener("change", () => {
      const v = ni.value.trim();
      if (v) nick[c.id] = v; else delete nick[c.id];
      store.set("nick", nick);
      renderTT();
    });
    nk.append(ni);

    // 出席（いちばん押しやすく）
    const attBox = el("div");
    const drawAtt = () => {
      attBox.textContent = "";
      const a = att[c.id];
      if (a && a.url) {
        const b = el("a", "big-btn", "出席する");
        b.href = a.url; b.target = "_blank"; b.rel = "noopener";
        b.addEventListener("click", () => goAtt(c));
        attBox.append(b);
      } else if (a || !attFail.has(c.id)) {
        // v0.9.104 出席の画面がない授業・探している途中は何も出さない
      } else {
        const n = el("div", "note note-ng");
        n.append(el("span", "", "出席用の活動を探せませんでした。通信を確かめてください。"));
        const r = el("button", "ghost", "もう一度探す"); r.type = "button";
        r.addEventListener("click", async () => {
          const p = findAtt(c); drawAtt();
          if (await p) renderTT();
          drawAtt();
        });
        n.append(r);
        attBox.append(n);
      }
    };
    drawAtt();
    sh.append(attBox);

    // 自分で数える出席（紙の出席など）
    const ac = el("div", "att-count");
    const drawAc = () => {
      ac.textContent = "";
      const x = cnt[c.id] || { dates: [], adj: 0 };
      const done = x.dates.includes(todayKey());
      const n = el("div", "ac-n");
      n.append(el("small", "", "出席した回数"), el("b", "", String(attN(c.id))), el("small", "", "回"));
      const save = () => { cnt[c.id] = x; store.set("cnt", cnt); drawAc(); renderTT(); renderHome(); };
      const mk = (label, cls, fn) => { const b = el("button", cls, label); b.type = "button"; b.addEventListener("click", fn); return b; };
      const row = el("div", "ac-row");
      row.append(
        mk("−", "ac-step", () => { if (attN(c.id) > 0) { x.adj = (x.adj || 0) - 1; save(); } }),
        mk(done ? "今日は記録ずみ ✓" : "今日 出席した", "ac-today" + (done ? " on" : ""), () => {
          x.dates = done ? x.dates.filter((d) => d !== todayKey()) : x.dates.concat(todayKey()); if (!done) attBond(c.id); save(); }),
        mk("＋", "ac-step", () => { x.adj = (x.adj || 0) + 1; save(); }));
      ac.append(n, row);
      const last = x.dates.slice(-3).reverse().map((d) => d.slice(5).replace("-", "/"));
      if (last.length) ac.append(el("p", "muted", "最近：" + last.join("、") + (done ? "（今日をもう一度押すと取り消し）" : "")));
    };
    drawAc();
    sh.append(ac);

    // この授業の課題
    const now = Date.now() / 1000;
    const list = live().filter((e) => e.course && e.course.id === c.id);
    const sec = el("div", "sec");
    sec.append(el("h2", "", "この授業の課題"), el("span", "count", list.length + "件"));
    sh.append(sec);
    if (list.length) {
      const ul = el("div", "list");
      list.forEach((e) => {
        const left = e.due - now;
        const row = el("div", "item u-" + K.urgency(left));
        const x = el("a");
        x.href = e.url; x.target = "_blank"; x.rel = "noopener";
        x.append(el("span", "t", e.title), el("span", "c", K.fmtDue(e.due) + " まで"));
        const w = el("span", "when");
        w.append(el("small", "", K.leftText(left).replace("あと", "")));
        row.append(x, w);
        ul.append(row);
      });
      sh.append(ul);
    } else sh.append(el("p", "note", "今出せる課題はありません。"));

    const open = el("a", "sub-btn", "Moodleで授業ページを開く");
    open.href = c.url; open.target = "_blank"; open.rel = "noopener";
    const cl = el("button", "ghost sheet-close", "閉じる");
    cl.type = "button";
    cl.addEventListener("click", close);
    const rm = el("button", "plain danger rm", "この授業を時間割から外す");
    rm.type = "button";
    rm.addEventListener("click", () => {
      if (!confirm(`「${c.name}」を時間割から外しますか？\n（あとで空いたマスの＋から置き直せます）`)) return;
      tt[c.id] = "none"; saveTT(); close(); renderTT();
    });
    if (d < 0) {   // 集中講義：曜日と時限が決まったら表に置ける
      const mv = el("button", "plain", "曜日と時限を決めて表に置く"); mv.type = "button";
      mv.addEventListener("click", () => { close(); openPlace(c); });
      sh.append(nk, open, cl, mv, rm);
    } else sh.append(nk, open, cl, rm);
    back.append(sh);
    document.body.append(back);
    cl.focus({ preventScroll: true });   // 押したら上（授業名）から見えるように。下の「閉じる」まで動かさない（v0.9.139）
  }

  let unMore = false;
  function renderTT() {
    let box = $("tabTT");
    if (!data) return;
    box.textContent = "";
    const now = new Date(), today = now.getDay(), pNow = K.periodNow(periods, now);
    const tasks = {};
    live().forEach((e) => { if (e.course) tasks[e.course.id] = (tasks[e.course.id] || 0) + 1; });
    const terms = termList(), cur = curTerm();
    if (!viewTerm || !terms.includes(viewTerm)) viewTerm = cur;
    const past = viewTerm !== cur;
    if (terms.length > 1) {
      const bar = el("div", "term-bar");
      const sel = el("select", "term-sel");
      sel.setAttribute("aria-label", "学期を選ぶ");
      terms.forEach((k) => { const o = el("option", "", termName(k) + (k === cur ? "（いま）" : "")); o.value = k; if (k === viewTerm) o.selected = true; sel.append(o); });
      sel.addEventListener("change", () => { viewTerm = sel.value; renderTT(); });
      bar.append(sel);
      box.append(bar);
      if (past) box.append(el("p", "help", "前の学期の時間割です。"));
    }
    const cell = {}, used = new Set();
    ttCourses(viewTerm).forEach((c) => { const p = place(c); if (p && p.d >= 0 && p.p >= 1) { cell[p.d + "-" + p.p] = c; used.add(c.id); } });
    const unplaced = past ? [] : data.courses.filter((c) => !used.has(c.id) && tt[c.id] !== "none" && tt[c.id] !== "shu");   // 「出さない」「集中講義」は除く
    const hasSat = Object.keys(cell).some((k) => k.startsWith("5-"));
    const days = hasSat || (!past && store.get("sat", false)) ? 6 : 5;   // v0.9.79 土曜の列は、土曜に授業があるか「土曜を出す」のとき
    const maxP = MAXP;

    // 曜日ごとの切り替えはやめ、表（週）だけにした（v0.9.51）

    if (!used.size && !past) box.append(el("p", "help", "空いているマスを押すと、そこに入れる授業を選べます。"));

    const wrap = el("div", "grid-card"), t = el("table", "grid " + store.get("ttColor", "none"));
    const hr = el("tr");
    // v0.9.136 色の入口は、表の左上の空いた角に
    const corner = el("th", "per tt-corner"), cb = el("button", "tt-color"); cb.type = "button";
    cb.setAttribute("aria-label", "時間割の色を変える"); cb.setAttribute("aria-haspopup", "dialog");
    cb.append(el("i")); cb.addEventListener("click", openCustom);
    corner.append(cb); hr.append(corner);
    for (let d = 0; d < days; d++) {
      const th = el("th", d + 1 === today ? "today" : "");
      th.append(el("span", "", K.DAYS[d]));
      hr.append(th);
    }
    t.append(hr);
    for (let p = 1; p <= maxP; p++) {
      const tr = el("tr"), ph = el("th", "per", p + "限");
      if (periods[p - 1]) ph.append(el("small", "", periods[p - 1][0]));
      tr.append(ph);
      for (let d = 0; d < days; d++) {
        const td = el("td", d + 1 === today && p === pNow ? "now" : "");
        const c = cell[d + "-" + p];
        if (c) {
          const inner = el("button", "cls");
          inner.type = "button";
          inner.addEventListener("click", () => openSheet(c, d, p));
          inner.style.setProperty("--cc", ccol[c.id] && ccol[c.id] !== "rainbow" ? ccol[c.id] : K.courseColor(c.id));
          if (ccol[c.id] === "rainbow") inner.classList.add("rb"); else if (ccol[c.id]) inner.classList.add("own");   // v0.9.81 自分で選んだ色
          inner.append(cellLabel(c));
          const foot = el("span", "foot");
          if (attN(c.id)) foot.append(el("span", "cnt-badge" + (((cnt[c.id] || {}).dates || []).includes(todayKey()) ? " on" : ""), "✓" + attN(c.id)));
          if (tasks[c.id]) {
            // マスが狭い（文字が大きい）ときは「課題」を隠して数字だけにする
            const bd = el("span", "badge"); bd.setAttribute("aria-label", `課題${tasks[c.id]}件`);
            bd.append(el("span", "bw", "課題"), String(tasks[c.id])); foot.append(bd);
          }
          if (att[c.id] && att[c.id].url) foot.append(el("span", "att", "出席"));
          inner.append(foot);
          td.append(inner);
        } else {
          const s2 = el("button", "slot", "＋");
          s2.type = "button";
          s2.setAttribute("aria-label", `${K.DAYS[d]}曜${p}限に授業を入れる`);
          s2.addEventListener("click", () => openPicker(d, p, viewTerm));
          td.append(s2);
        }
        tr.append(td);
      }
      t.append(tr);
    }
    wrap.append(t);
    box.append(wrap);
    // v0.9.79 集中講義（曜日・時限の決まっていない授業）
    const shu = past ? [] : ttCourses().filter((c) => tt[c.id] === "shu");
    if (shu.length) {
      const sec = el("div", "sec tt-shu-sec");
      sec.append(el("h2", "", "集中講義・曜日なし"), el("span", "count", shu.length + "つ"));
      const wrap2 = el("div", "shu-list");
      shu.forEach((c) => {
        const b = el("button", "shu-item"); b.type = "button";
        b.style.setProperty("--cc", ccol[c.id] && ccol[c.id] !== "rainbow" ? ccol[c.id] : K.courseColor(c.id));
        b.append(el("span", "t", nick[c.id] || K.shortName(c.name)));
        if (tasks[c.id]) b.append(el("span", "c", `課題 ${tasks[c.id]}件`));
        b.addEventListener("click", () => openSheet(c, -1, 0));
        wrap2.append(b);
      });
      box.append(sec, wrap2);
    }
    if (past && !ttCourses(viewTerm).length) box.append(el("p", "note", "この学期の授業は見つかりませんでした。"));
    if (!past && !$("tabTT").hidden) chatSection(box);   // v0.9.136 授業チャットはここに（フレンドから移した）
    // v0.9.136 並べるのは、置いた授業より置いていない授業のほうが多いときだけ（始めたばかりの人）。ふだんは空いたマスの「＋」から入れる
    if (!past) unMore = unplaced.length > 0 && (unMore || unplaced.length > used.size);   // 一度出たら、置き終わるまで消さない
    if (!past && unMore) {
      const sec = el("div", "sec tt-unplaced-sec"), total = ttCourses().filter((c) => tt[c.id] !== "none").length;
      sec.append(el("h2", "", "時間割に入っていない授業"), el("span", "count", `${total - unplaced.length}/${total}つ置いた`));
      const list = el("div", "list");
      unplaced.forEach((c) => {
        const row = el("div", "item unplaced-row"), b = el("button", "row-btn unplaced"); b.type = "button";
        b.append(el("span", "t", c.name), el("span", "c", "押して曜日と時限を選ぶ"));
        b.addEventListener("click", () => openPlace(c));
        row.append(b); list.append(row);
      });
      box.append(sec);
      box.append(list);
    }
    if (past) {
      const rest = ttCourses(viewTerm).filter((c) => !used.has(c.id));
      if (rest.length) {
        const sec = el("div", "sec");
        sec.append(el("h2", "", "時限が分からない授業"), el("span", "count", rest.length + "つ"));
        const list = el("div", "list");
        rest.forEach((c) => {
          const a = el("button", "item row-btn unplaced"); a.type = "button";   // v0.9.101 前の学期の授業も置ける
          a.append(el("span", "t", c.name), el("span", "c", "押して曜日と時限を選ぶ"));
          a.addEventListener("click", () => openPlace(c));
          list.append(a);
        });
        box.append(sec, list);
      }
    }
  }

  /* ---------- サーバー機能：通知とフレンドは別々に、使う人だけ ---------- */
  // 通知だけ使う人：締切だけを送る（名前・時間割は送らない）
  // フレンドだけ使う人：名前と時間割だけを送る（締切は送らない）
  // 大学のID・パスワード・Moodleの合鍵は、どちらでも送らない
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API_PROD = "https://moolet-api.moolet.workers.dev/api"; // 空にするとサーバー機能を出さない
  const API = DEMO ? "" : LOCAL ? "http://127.0.0.1:8787/api" : API_PROD;
  let srv = store.get("srv", null);           // { id, secret, code, name, prefs, push, fr: フレンド中, nt: 通知中 }
  if (srv && srv.fr === undefined) { srv.fr = !!srv.name; srv.nt = !!srv.push; store.set("srv", srv); }
  let friends = store.get("friends", []);
  let reqs = store.get("reqs", { in: [], out: [], blocked: [] });   // 友だち申請（名前だけ）     // [{ id, name, tt, updated }]

  async function call(method, path, body) {
    if (DEMO) return demoCall(method, path, body);   // v0.9.71 デモはサーバーに送らない（見本の友だちで動く）
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
    const r = await fetch(API + path, {
      signal: ac.signal, method, headers: Object.assign({ "Content-Type": "application/json" }, srv ? { Authorization: `Bearer ${srv.id}.${srv.secret}` } : {}),
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => { throw netErr("通信できませんでした。電波を確かめて、もう一度押してください。"); }).finally(() => clearTimeout(tm));
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && srv) { srv = null; store.del("srv"); }   // サーバー側で消えている
    if (!r.ok) throw new Error(j.error || "サーバーにつながりませんでした");
    return j;
  }
  const saveSrv = () => store.set("srv", srv);
  // 引き継ぎで運ぶもの（このスマホの中だけにあるもの）。課題の一覧などはMoodleから読み直すので入れない
  const XFER_KEYS = ["tt", "nick", "cnt", "done", "buddy", "buddyName", "buddyHome", "persona", "pets", "petm", "prof", "periods", "ttFix", "badge", "sat", "ttColor", "ccol", "theme", "bond", "buddyOff", "rankOff", "icon", "myPic", "back", "breakAsk"];
  function exportData(withSrv) {
    const out = { app: "moolet", v: 1, at: Date.now(), site: auth && auth.site, data: {} };
    XFER_KEYS.forEach((k) => { const v = localStorage.getItem(PFX + k); if (v != null) out.data[k] = JSON.parse(v); });
    if (withSrv && srv && srv.id) out.srv = srv;
    return out;
  }
  async function importData(j) {
    if (!j || j.app !== "moolet" || typeof j.data !== "object") throw new Error("not moolet");
    const when = new Date(j.at || 0);
    const other = j.site && auth && j.site !== auth.site;
    const msg = `${when.getMonth() + 1}/${when.getDate()} ${pad(when.getHours())}:${pad(when.getMinutes())} に書き出したデータを読み込みます。\n今のスマホの時間割・出席の回数・相棒などは、このデータで置き換わります。`
      + (other ? "\n\n※ 別の大学のMoodleで書き出したデータです。授業が合わないかもしれません。" : "")
      + (j.srv && !(srv && srv.id === j.srv.id) ? "\n\nフレンド・通知のつながりも、このデータのものに切り替わります。" : "");
    if (!confirm(msg)) return;
    // このスマホで先に通知を始めていた人：その枠からの通知を止める（止めないと、同じ締切が2通届く。v0.9.140）
    if (j.srv && j.srv.id && srv && srv.nt && srv.id !== j.srv.id) await Promise.race([call("PUT", "/me", { push: null, dl: [], ntt: [] }).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    store.del("ttFix");   // 前の版で書き出したものなら、読み込んだあとに keepAuto が動く
    Object.entries(j.data).forEach(([k, v]) => { if (XFER_KEYS.includes(k)) localStorage.setItem(PFX + k, JSON.stringify(v)); });
    if (j.srv && j.srv.id && j.srv.secret) { localStorage.setItem(PFX + "srv", JSON.stringify(j.srv)); store.del("pushEp"); }   // 届け先は、次に開いたときにこのスマホのものを送る（keepPush）
    shut = true;
    sessionStorage.setItem("moolet-imported", "1");
    location.reload();
  }
  // v0.9.71 デモ用の見本の友だち・グループ。自分のデモの時間割から「同じ授業」「空きコマ」が出るように作る
  function demoFriends() {
    if (srv && srv.fr) return;
    const mine = Object.entries(myCells()).map(([k, v]) => { const [d, p] = k.split("-").map(Number); return { d, p, cid: v.cid, name: v.name }; });
    const mon = weekKey();
    const mk = (id, name, pick, extra, pet) => ({ id, name, updated: Date.now(), pet: { b: pet[0], m: mon, n: pet[1], l: pet[2] || 1, i: pet[3] },
      tt: mine.filter((_, i) => pick.includes(i)).concat(extra) });
    friends = [
      Object.assign(mk("d1", "さくら", [0, 1, 2], [{ d: 3, p: 3, cid: 901, name: "社会心理学" }], ["neko", 18, 6, "neko-3"]),
        { past: [{ tm: "2026-1", name: "経営学入門A", cid: 991 }, { tm: "2026-1", name: "プログラミング基礎", cid: 992 }, { tm: "2025-2", name: "心理学概論", cid: 993 }] }),
      mk("d2", "けんた", [1], [{ d: 0, p: 1, cid: 902, name: "フランス語Ⅰ" }, { d: 2, p: 4, cid: 903, name: "体育実技" }], ["tuno", 9, 4, "-1"]),
      Object.assign(mk("d3", "ゆい", [], [{ d: 1, p: 2, cid: 904, name: "日本文学史" }, { d: 4, p: 3, cid: 905, name: "美術論" }], ["me", 3, 2]), { past: [{ tm: "2025-2", name: "統計学Ⅱ", cid: 0 }] }),
    ];
    srv = Object.assign({}, srv || {}, { id: "demo", secret: "x", fr: true, code: "DEMO1234", name: "あなた" });
    reqs = { in: [{ id: "d4", name: "はると" }], out: [], blocked: [] };
    groups = [{ id: "g1", name: "ゼミの3人", state: "in", byName: "さくら",
      members: [{ id: "demo", name: "あなた", state: "in", lead: true }].concat(friends.slice(0, 2).map((f) => Object.assign({ state: "in", icon: f.pet.i }, f)), [{ id: "d5", name: "りく", state: "in", tt: [], updated: Date.now() }]) }];
  }
  let demoMsgs = null;
  async function demoCall(method, path, body) {
    if (path.startsWith("/chat")) {
      const c0 = ttCourses(curTerm())[0], now = Date.now();
      if (!demoMsgs) demoMsgs = [{ id: 1, who: "a", nick: "レモン", body: "テスト範囲って第7回からで合ってる？", at: now - 42 * 6e4 }, { id: 2, who: "b", nick: "たろう", body: "合ってる。先週そう言ってた", at: now - 40 * 6e4 }, { id: 3, who: "a", nick: "レモン", body: "ありがとう！", at: now - 39 * 6e4 }].map((m) => Object.assign(m, { cid: c0 && c0.id }));
      if (path === "/chat/rooms") return [...new Set(demoMsgs.map((m) => m.cid))].map((c) => demoMsgs.filter((m) => m.cid === c).pop());
      if (method === "GET") { const c = +new URLSearchParams(path.split("?")[1]).get("cid"); return { open: true, show: true, msgs: demoMsgs.filter((m) => m.cid === c) }; }
      if (path === "/chat") { demoMsgs.push({ id: now, cid: body.cid, who: "me", me: true, nick: body.nick, body: body.body, at: now }); return { id: now }; }
      const dm = /msg\/(\d+)$/.exec(path); if (method === "PUT" && dm) { const m = demoMsgs.find((x) => x.id === +dm[1]); if (m) { m.body = body.body; m.ed = true; } return { ok: true }; }
      if (method === "DELETE" && dm) { demoMsgs = demoMsgs.filter((m) => m.id !== +dm[1]); return { ok: true }; }
    }
    if (path === "/me/pic") return { ok: true };
    if (method === "GET" && path === "/friends") return friends;
    if (method === "GET" && path === "/friends/requests") return reqs;
    if (method === "GET" && path === "/groups") return groups;
    throw new Error("デモでは使えません。ログインすると使えます");
  }
  // 「自分で決めた時刻」だけの人も通知を使っている人（v0.9.140。前は締切をサーバーに送らず、1通も届かなかった）
  const notifyOn = () => { const p = (srv && srv.prefs) || {}; return !!(srv && srv.nt && srv.push && (p.day1 || p.h3 || p.h1 || p.morning || p.att || (p.my || []).length)); };

  // 時間割（フレンド中だけ）と締切（通知中だけ）をサーバーへ。変わったときだけ、まとめて
  let syncTimer = null, lastSync = "";
  function srvSync() {
    if (termsOld()) return;
    if (!srv || !API || !data) return;
    picSync();
    clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      if (!srv) return;   // 待っている間に、やめた・消えた
      const ttOut = !srv.fr ? [] : ttCourses().map((c) => [c, place(c)]).filter(([, p]) => p && p.d >= 0 && p.p >= 1)
        .map(([c, p]) => ({ d: p.d, p: p.p, cid: c.id, name: c.name }));
      const dl = notifyOn() ? live().map((e) => ({ id: e.id, title: e.title, due: e.due, course: e.course ? e.course.name : "" })) : [];
      const body = { tt: ttOut, dl };
      // v0.9.103 昔とった授業：フレンドを使う人はいつも送る（同意画面・使い方に明記）
      if (srv.fr) body.past = pastCourses().map((c) => ({ tm: termKeys(c)[0], name: c.name, cid: c.id }));   // v0.9.103 いつも見せる（利用者の判断）
      if (srv.fr) { const bb = bond(); body.pet = rankOff() ? { b: myBuddy(), m: "", n: 0, l: 1, h: 1 } : { b: myBuddy(), m: weekKey(), n: bb.wn, l: bondLv(bb.t) }; if (myIcon()) body.pet.i = myIcon(); }   // h＝ランキングに出ない、i＝アイコン
      // 通知を使う人：相棒の名前と性格（通知の口調用）。出席の通知を選んだ人だけ、出席の画面がある授業の曜日・時刻（v0.9.51）
      if (srv.nt) {
        body.bud = { bn: store.get("buddyName", ""), ps: store.get("persona", "tomo") };
        const pa = (srv.prefs || {}).att;
        body.ntt = !pa ? [] : ttCourses().map((c) => [c, place(c)]).filter(([c, q]) => q && q.d >= 0 && q.p >= 1 && att[c.id] && att[c.id].url)
          .map(([c, q]) => { const t = (periods[q.p - 1] || [])[0] || ""; return { w: (q.d + 1) % 7, s: toMin(t), cid: c.id, name: nick[c.id] || K.shortName(c.name), url: att[c.id].url }; })
          .filter((x) => x.s > 0);
      }
      const key = todayKey() + JSON.stringify(body);   // 裏で開いたままでも、使った日には1回送る（サーバーが、最後に開いた時刻で前の学期の出席を止めるため）
      if (key === lastSync) return;
      try { const r = await call("PUT", "/me", body); lastSync = key; if (srv && r.code && r.code !== srv.code) { srv.code = r.code; saveSrv(); } if (!pushTried) { pushTried = true; keepPush(r.push === false); } } catch (e) { /* 次の機会に */ }
    }, 800);
  }

  // 相棒を隠したら、通知も相棒の口調をやめる。戻したときは、隠したせいで切った人だけ元に戻す
  async function buddyVoice(on) {
    if (!srv || !srv.nt) return;
    const was = srv.prefs || {};
    if (on ? !store.get("voiceCut", false) : was.voice === false) return;
    srv.prefs = Object.assign({}, was, { voice: on }); saveSrv();
    try { await call("PUT", "/me", { prefs: srv.prefs }); if (on) store.del("voiceCut"); else store.set("voiceCut", true); }
    catch (e) { srv.prefs = was; saveSrv(); cheer("通知の口調を変えられませんでした。電波のよい所で、もう一度切り替えてください", "worry"); }
  }

  // サーバーに自分の枠を作る（まだなければ）。名前は空のまま
  async function ensureSrv() {
    if (srv) return;
    const r = await call("POST", "/register", {});
    srv = { id: r.id, secret: r.secret, code: r.code, name: "", prefs: {}, push: false, fr: false, nt: false };
    saveSrv();
  }
  // 通知もフレンドも使わなくなったら、サーバーの枠ごと消す
  async function dropSrvIfUnused() {
    if (!srv || srv.fr || srv.nt || srv.ch) return;
    try { await call("DELETE", "/me"); } catch (e) { if (srv) return; /* 消せなかったら、次に開いたときにもう一度（もう消えていれば 401 で、srv は空になっている） */ }
    srv = null; store.del("srv");
  }

  // 通知を始める。送るものは最初の確認（index.html の #viewTerms）とプライバシーポリシーに書いてある（v0.9.123）
  async function startNotify() { await ensureSrv(); srv.nt = true; saveSrv(); lastSync = ""; srvSync(); }
  // フレンドを始める：名前だけ聞く
  function joinFriends(after) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet"), close = () => back.remove();
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "フレンドを始める");
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const nl = el("label", "nick"), ni = el("input"); nl.append("友だちに見せる名前"); ni.maxLength = 20; ni.placeholder = "例：たろう"; ni.autocomplete = "nickname"; ni.value = prof.name || ""; nl.append(ni);
    const go = el("button", "", "はじめる"), msg = el("p", "msg"), cl = el("button", "ghost sheet-close", "やめておく"); go.type = cl.type = "button"; go.style.width = "100%"; go.disabled = !ni.value.trim();
    ni.addEventListener("input", () => { go.disabled = !ni.value.trim(); }); cl.addEventListener("click", close);
    go.addEventListener("click", async () => {
      go.disabled = true; msg.textContent = ""; msg.className = "msg";
      try { await ensureSrv(); const r = await call("PUT", "/me", { name: ni.value.trim() }); if (r.code) srv.code = r.code; srv.name = ni.value.trim(); srv.fr = true; saveSrv(); lastSync = ""; srvSync(); close(); after && after(); }
      catch (e) { msg.textContent = e.message; msg.className = "msg ng"; go.disabled = false; }
    });
    sh.append(el("h2", "sheet-title", "フレンドを始める"), el("p", "muted", "承認した友だちに、時間割・昔とった授業・仲良し度が見えます。グループの人には時間割が見えます。"), nl, go, msg, cl);
    back.append(sh); document.body.append(back); ni.focus();
  }

  // v0.9.112 QRコードで友だち追加。中身は /add/#コード（# の後ろはサーバーに送られない）
  const ADD_URL = "https://moolet.pages.dev/add/#";
  const pickCode = (t) => { const m = /^(?:https:\/\/moolet\.pages\.dev\/(?:add\/)?(?:\?[^#]*)?#(?:add=)?)?([A-Z0-9]{4})-?([A-Z0-9]{4})$/i.exec(String(t || "").trim()); return m ? (m[1] + m[2]).toUpperCase() : ""; };
  let addGo = false, addCode = "";   // QR から開いたときのコード。フレンドの画面を出したときに申請するか聞く
  function qrImg(text) {
    const m = K.qr(text), n = m.length + 8, sv = document.createElementNS(SVGNS, "svg"), p = document.createElementNS(SVGNS, "path");
    sv.setAttribute("viewBox", `0 0 ${n} ${n}`); sv.setAttribute("class", "fr-qr"); sv.setAttribute("role", "img"); sv.setAttribute("aria-label", "自分のフレンドコードのQRコード"); sv.setAttribute("shape-rendering", "crispEdges");
    p.setAttribute("d", m.map((r, y) => r.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("")); p.setAttribute("fill", "#000");
    sv.append(p); return sv;
  }
  // カメラで読み取る。映像は保存も送信もしない。読む機能がない端末（iPhone など）でだけ jsQR を読み込む（v0.9.113）
  async function qrReader() {
    try {
      if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
        const det = new BarcodeDetector({ formats: ["qr_code"] });
        return async (v) => (await det.detect(v)).map((r) => r.rawValue);
      }
    } catch (e) { /* 下の方法で */ }
    if (!window.jsQR) await new Promise((ok, bad) => {
      const sc = el("script"); sc.src = "vendor/jsQR-1.4.0.js"; sc.onload = ok; sc.onerror = () => { sc.remove(); bad(new Error("jsQR")); }; document.head.append(sc);
    });
    const cv = el("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
    return async (v, max = 640) => {
      const vw = v.videoWidth || v.naturalWidth || 0, vh = v.videoHeight || v.naturalHeight || 0;
      const k = Math.min(1, max / Math.max(vw, vh, 1)), w = cv.width = Math.round(vw * k), h = cv.height = Math.round(vh * k);
      if (!w || !h) return [];
      cx.drawImage(v, 0, 0, w, h);
      const r = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
      return r && r.data ? [r.data] : [];
    };
  }
  // 撮った写真から読み取る（v0.9.116）。大きさを変えて何度か試す。写真は保存も送信もしない
  async function readPhoto(file) {
    const read = await qrReader(), url = URL.createObjectURL(file), im = new Image();
    try {
      await new Promise((ok, bad) => { im.onload = ok; im.onerror = () => bad(new Error("photo")); im.src = url; });
      let any = false;
      for (const max of [1000, 640, 1600, 400, 2400]) {
        const rs = await read(im, max), code = rs.map(pickCode).find(Boolean);
        if (code) return { code };
        any = any || rs.length > 0;
      }
      return { any };
    } finally { URL.revokeObjectURL(url); }
  }
  // v0.9.114 画面を先に出し、カメラが使えないときの理由と直し方もその中に出す（吹き出しはすぐ消えるため）
  async function openScan(found) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet"), v = el("video", "fr-cam"), msg = el("p", "muted", "カメラを準備しています…");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "QRコードを読み取る");
    v.muted = true; v.playsInline = true; v.autoplay = true; ["muted", "playsinline", "autoplay"].forEach((k) => v.setAttribute(k, "")); msg.setAttribute("role", "status");
    let on = true, st = null;
    const stop = () => { if (st) st.getTracks().forEach((t) => t.stop()); };
    const close = () => { on = false; stop(); back.remove(); document.removeEventListener("visibilitychange", hide); };
    const hide = () => { if (document.hidden && st && !shot) close(); };   // 裏に回ったらカメラを切る（許可を聞いている間は閉じない）
    document.addEventListener("visibilitychange", hide);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const again = el("button", "sheet-close", "もう一度試す"); again.type = "button"; again.hidden = true;
    again.addEventListener("click", () => { close(); openScan(found); });
    const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    // iPhone などで映像が出ないとき用：スマホの標準のカメラで撮る（ウェブのカメラの許可が要らない）
    const ph = el("button", "ghost sheet-close", "映らないときは、写真を撮って読み取る"), fi = el("input"); ph.type = "button";
    fi.type = "file"; fi.accept = "image/*"; fi.setAttribute("capture", "environment"); fi.hidden = true;
    let shot = false;   // 写真を撮っている間は裏に回っても閉じない
    ph.addEventListener("click", () => { shot = true; fi.click(); });
    fi.addEventListener("change", async () => {
      const file = fi.files && fi.files[0]; fi.value = ""; if (!file) return;
      ph.disabled = true; msg.className = "muted"; msg.textContent = "写真を調べています…";
      try {
        const r = await readPhoto(file);
        if (!on) return;
        if (r.code) { close(); found(r.code); return; }
        msg.className = "msg ng"; msg.textContent = r.any ? "Mooletの友だち追加のQRコードではないみたいです。" : "QRコードを見つけられませんでした。QRコードが大きく、まっすぐ写るように撮り直してください。";
      } catch (e) { msg.className = "msg ng"; msg.textContent = "写真を読めませんでした。もう一度撮ってください。"; }
      ph.disabled = false;
    });
    sh.append(el("h2", "sheet-title", "QRコードを読み取る"), v, msg, again, ph, fi, cl); back.append(sh); document.body.append(back); cl.focus({ preventScroll: true });
    const fail = (t) => { if (!on) return; stop(); v.hidden = true; again.hidden = false; ph.textContent = "写真を撮って読み取る"; msg.className = "msg ng"; msg.textContent = t; };
    const other = "下の「写真を撮って読み取る」なら、許可がなくても使えます。";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail("この開き方ではカメラを使えません。" + other);
    try {
      const s2 = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!on) { s2.getTracks().forEach((t) => t.stop()); return; }   // 待っている間に閉じた
      st = s2;
    } catch (e) {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      return fail(e.name === "NotAllowedError"
        ? (ios ? "カメラが許可されていません。Mooletを一度閉じて開き直し、「もう一度試す」で「許可」を選んでください。聞かれないときは、iPhoneの「設定」でカメラを許可してください。"
          : "カメラが許可されていません。Chromeで moolet.pages.dev を開き、アドレスの左のアイコン →「権限」で、カメラを許可してください。") + other
        : e.name === "NotFoundError" ? "カメラが見つかりませんでした。" + other
        : "カメラを使えませんでした。ほかのアプリがカメラを使っていたら、閉じてからもう一度試してください。" + other);
    }
    v.srcObject = st; v.play().catch(() => {});
    msg.textContent = "相手のQRコードを写してください。";
    let read;
    try { read = await qrReader(); }
    catch (e) { return fail("読み取りの準備ができませんでした。電波を確かめて、もう一度試してください。"); }
    setTimeout(() => { if (on && !v.videoWidth) fail("カメラの映像が出ませんでした。下の「写真を撮って読み取る」を試してください。"); }, 5000);
    while (on) {
      try {
        const rs = v.readyState >= 2 ? await read(v) : [], code = rs.map(pickCode).find(Boolean);
        if (!on) return;
        if (code) { close(); found(code); return; }
        if (rs.length) msg.textContent = "Mooletの友だち追加のQRコードではないみたいです。";
      } catch (e) { /* 次の1枚で */ }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const fmtCode = (c) => (c || "").slice(0, 4) + "-" + (c || "").slice(4);

  // フレンドのタブ
  // v0.9.136 コードの作り直し・ブロック・やめる は、フレンドの画面から設定へ。フレンドを使っている人にだけ出す
  function friendSettings() {
    if (DEMO) demoFriends();
    if (!srv || !srv.fr) return null;
    const c = el("div", "card fr-set"); c.append(el("h2", "", "フレンド"));
    const rn = el("button", "plain", "コードを作り直す"); rn.type = "button";
    rn.addEventListener("click", async () => {
      if (!confirm("新しいコードにしますか？前のコードでは友だちになれなくなります（今の友だちはそのままです）。")) return;
      try { const r = await call("POST", "/me/code"); srv.code = r.code; store.set("srv", srv); cheer("新しいコードにしたよ", "happy"); } catch (e) { oops(e); }
    });
    const blBox = el("div");
    const drawBlocked = () => {
      blBox.textContent = "";
      if (!reqs.blocked.length) return;
      const d = el("details", "fr-blocked"), sm = el("summary", "", `ブロックした人（${reqs.blocked.length}人）`);
      d.append(sm);
      reqs.blocked.forEach((q) => {
        const row = el("div", "item");
        row.append(el("span", "t req-name", (q.name || "（名前なし）") + "さん"));
        const un = el("button", "plain", "解除"); un.type = "button";
        un.addEventListener("click", async () => {
          un.disabled = true;
          try { await call("DELETE", `/blocks/${q.id}`); reqs.blocked = reqs.blocked.filter((x) => x.id !== q.id); store.set("reqs", reqs); drawBlocked(); }
          catch (e) { oops(e); un.disabled = false; }
        });
        row.append(un); d.append(row);
      });
      blBox.append(d);
    };
    const stop = el("button", "plain danger rm", "フレンドをやめる"); stop.type = "button";
    stop.addEventListener("click", async () => {
      if (!confirm("フレンドをやめますか？\n名前と時間割がサーバーから消え、友だち全員・参加中のグループとのつながりが切れます。元に戻せません。")) return;
      try {
        const r = await call("DELETE", "/friends"); if (r.code) srv.code = r.code;   // コードは作り直される
        srv.fr = false; srv.name = ""; friends = []; saveSrv(); store.del("friends"); store.del("picSent"); pics = {}; store.del("pics"); setGroups([]); reqs = { in: [], out: [], blocked: [] }; store.del("reqs");
        await dropSrvIfUnused(); lastSync = ""; renderSettings(); drawBell(); cheer("フレンドをやめました");
      } catch (e) { oops(e); }
    });
    drawBlocked();
    c.append(rn, blBox, stop);
    return c;
  }

  async function renderFriends(fetchNow) {
    const box = $("tabFr");
    box.textContent = "";
    if (DEMO) demoFriends();
    else if (!API) { box.append(el("p", "note", "フレンド機能は準備中です。")); return; }
    if (!srv || !srv.fr) {
      const c = el("div", "card");
      c.append(el("h2", "", "友だちと時間割を見せ合う"),
        el("p", "muted", "同じ授業や、重なる空きコマが分かります。"));
      const b = el("button", "", "はじめる"); b.type = "button";
      b.addEventListener("click", () => joinFriends(() => renderFriends(true)));
      if (addCode) c.append(el("p", "note", `はじめると、${fmtCode(addCode)} の人に申請できます。`));
      c.append(b);
      box.append(c);
      return;
    }
    // 自分のコード
    const me = el("div", "card");
    const code = el("div", "fr-code", fmtCode(srv.code));
    const row = el("div", "fr-row");
    const cp = el("button", "ghost", "コピー"); cp.type = "button";
    cp.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(fmtCode(srv.code)); cp.textContent = "コピーしました"; }
      catch (e) { cp.textContent = "長押しでコピーしてください"; }
      setTimeout(() => { cp.textContent = "コピー"; }, 2000);
    });
    const parts = [cp];
    if (navigator.share) {
      const sh = el("button", "", "LINEなどで送る"); sh.type = "button";
      sh.addEventListener("click", () => {
        navigator.share({ text: `Mooletで友だちになろう。フレンドコード：${fmtCode(srv.code)}\nここを押すと申請できます：https://moolet.pages.dev/add/?openExternalBrowser=1#${srv.code}` }).catch(() => {});
      });
      parts.unshift(sh);
    }
    row.append(...parts);
    me.append(qrImg(ADD_URL + srv.code), code, row);

    // 友だちを足す
    const add = el("div");
    const f = el("form", "fr-add");
    const inp = el("input"); inp.placeholder = "コードを入れる"; inp.autocapitalize = "characters"; inp.autocomplete = "off";
    inp.setAttribute("aria-label", "友だちのフレンドコード"); inp.maxLength = 100;
    const go = el("button", "", "申請"); go.type = "submit";
    const msg = el("p", "msg"); msg.setAttribute("role", "status");
    f.append(inp, go);
    let addBack = null;   // 開いている「友だちを追加」の画面
    const closeAdd = () => { if (addBack) { addBack.remove(); addBack = null; } };
    const sendCode = async (c) => {
      go.disabled = true; go.textContent = "送信中…"; msg.textContent = ""; msg.className = "msg";
      try {
        const r = await call("POST", "/friends", { code: c });
        if (r.pending) { if (!reqs.out.some((x) => x.id === r.id)) reqs.out.unshift({ id: r.id, name: r.name }); }
        else {
          if (!friends.some((x) => x.id === r.id)) friends.push({ id: r.id, name: r.name, tt: r.tt || [], updated: r.updated });
          reqs.in = reqs.in.filter((x) => x.id !== r.id);
        }
        store.set("friends", friends); store.set("reqs", reqs);
        inp.value = ""; closeAdd(); drawReqs(); drawList(); drawBell(); window.scrollTo(0, 0);
        cheer(r.pending ? `${r.name || "相手"}さんに申請したよ。承認を待ってね` : `${r.name || "相手"}さんと友だちになったよ！`, "happy");
      } catch (err) {
        const t = /fetch|network|load failed/i.test(err.message) ? "通信できませんでした。電波を確かめて、もう一度押してください。" : err.message;
        if (addBack) { msg.textContent = t; msg.className = "msg ng"; } else cheer(t, "worry");
      }
      go.disabled = false; go.textContent = "申請";
    };
    f.addEventListener("submit", (e) => { e.preventDefault(); sendCode(pickCode(inp.value) || inp.value); });
    const askAdd = (c) => {
      if (c === srv.code) { cheer("これは自分のコードだよ", "look"); return; }
      if (!confirm(`フレンドコード ${fmtCode(c)} の人に、友だち申請を送りますか？\n承認されると、お互いの時間割や昔とった授業が見えます。`)) return;
      sendCode(c);
    };
    const sc = el("button", "fr-scan", "相手のQRを読み取る"); sc.type = "button";
    sc.addEventListener("click", () => openScan(askAdd));
    add.append(sc, f, msg, el("p", "muted small", "承認されると、お互いの時間割・昔とった授業・仲良し度が見えます。"));
    // v0.9.117 追加は1つの画面に：自分のQRを見せる・相手のを読む・コードを入れる
    const openAdd = () => {
      closeAdd(); msg.textContent = "";
      const back = addBack = el("div", "sheet-back"), sh = el("div", "sheet");
      sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "友だちを追加");
      back.addEventListener("click", (e) => { if (e.target === back) closeAdd(); });
      const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", closeAdd);
      sh.append(el("h2", "sheet-title", "友だちを追加"), me, add, cl); back.append(sh); document.body.append(back); cl.focus({ preventScroll: true });
    };

    // 申請（届いた・出した）とブロック
    const rbox = el("div");
    const reqDo = async (btn, method, path, after) => {
      btn.disabled = true;
      try { const r = await call(method, path); after(r); store.set("reqs", reqs); store.set("friends", friends); drawReqs(); drawList(); drawBell(); }
      catch (e) { oops(e); btn.disabled = false; }
    };
    const drawReqs = () => {
      rbox.textContent = "";
      reqs.in.forEach((q) => {
        const c = el("div", "card grp-inv");
        c.append(el("p", "", `${q.name || "（名前なし）"}さんから友だち申請が届いています。`),
          el("p", "muted small", "承認すると、お互いの時間割・昔とった授業・仲良し度が見えます。"));
        const row = el("div", "fr-row");
        const yes = el("button", "", "承認する"); yes.type = "button";
        const no = el("button", "ghost", "断る"); no.type = "button";
        const bl = el("button", "plain danger", "ブロック"); bl.type = "button";
        const drop = () => { reqs.in = reqs.in.filter((x) => x.id !== q.id); };
        yes.addEventListener("click", () => reqDo(yes, "POST", `/friends/requests/${q.id}/accept`, (r) => { drop(); if (!friends.some((x) => x.id === r.id)) friends.push(r); }));
        no.addEventListener("click", () => reqDo(no, "DELETE", `/friends/requests/${q.id}`, drop));
        bl.addEventListener("click", () => {
          if (!confirm(`${q.name || "この人"}さんをブロックしますか？この人からの申請は届かなくなり、同じグループでも自分の時間割は見えなくなります（相手には知らせません）。`)) return;
          reqDo(bl, "POST", `/friends/requests/${q.id}/block`, () => { drop(); reqs.blocked.unshift({ id: q.id, name: q.name }); });
        });
        row.append(yes, no, bl); c.append(row); rbox.append(c);
      });
      if (reqs.out.length) {
        const s3 = el("div", "sec"); s3.append(el("h2", "", "申請中"), el("span", "count", reqs.out.length + "人"));
        const ul = el("div", "list");
        reqs.out.forEach((q) => {
          const row = el("div", "item");
          row.append(el("span", "t req-name", (q.name || "（名前なし）") + "さん"), el("span", "c req-wait", "承認待ち"));
          const cx = el("button", "plain", "取り消す"); cx.type = "button";
          cx.addEventListener("click", () => reqDo(cx, "DELETE", `/friends/requests/${q.id}`, () => { reqs.out = reqs.out.filter((x) => x.id !== q.id); }));
          row.append(cx); ul.append(row);
        });
        rbox.append(s3, ul);
      }
    };
    drawReqs();

    // 一覧
    const sec = el("div", "sec"), list = el("div");
    const drawList = () => {
      sec.textContent = "";
      const ad = el("button", "plain", "＋ 追加"); ad.type = "button";
      ad.addEventListener("click", openAdd);
      sec.append(el("h2", "", "友だち"), el("span", "count", friends.length + "人"), ad);
      list.textContent = "";
      if (!friends.length) {
        const b = el("button", "fr-first", "友だちを追加"); b.type = "button"; b.addEventListener("click", openAdd);
        list.append(emptyBuddy("友だちはまだいません", "QRコードを見せ合うと、すぐ追加できます。", "wink", 72), b); return;
      }
      // v0.9.135 横に並べる：人数が増えても縦に伸びない
      const ul = el("div", "fr-strip"), mine = myCells();
      friends.forEach((fr) => {
        const b = el("button", "fr-face"); b.type = "button";
        b.addEventListener("click", () => openFriend(fr));
        const same = new Set(fr.tt.map((x) => x.cid)), both = [...new Set(Object.values(mine).map((x) => x.cid))].filter((c) => same.has(c)).length;
        const st = nowOf(fr), nm = fr.name || "（名前なし）";
        b.setAttribute("aria-label", [nm, st.free ? "いま空き" : "", st.t, both ? `同じ授業 ${both}つ` : ""].filter(Boolean).join("・"));
        b.append(avatar(fr.name, false, fr.pet && fr.pet.i, picOf(fr.id)), el("span", "fr-nm", nm), el("span", "fr-st" + (st.free ? " free" : ""), st.free ? "いま空き" : st.s));
        ul.append(b);
      });
      list.append(ul);
    };
    drawList();
    // 今週の仲良しランキング：自分とフレンドの相棒、今週ふえた仲良し度の多い順（v0.9.95）
    const rank = el("div");
    let rankAll = false;   // ふだんは自分の順位の1行だけ。押すと全員（v0.9.135）
    const drawRank = () => {
      rank.textContent = "";
      if (rankOff()) return;
      const wk = weekKey(), me = bond();
      const rows = [{ name: (srv.name || "自分"), b: myBuddy(), n: me.wn, l: bondLv(me.t), me: true }]
        .concat(friends.filter((f) => !(f.pet && f.pet.h)).map((f) => ({ name: f.name || "（名前なし）", b: f.pet && BUDDY[f.pet.b] ? f.pet.b : "m", n: f.pet && f.pet.m === wk ? f.pet.n : 0, l: (f.pet && f.pet.l) || 1 })))
        .sort((a, b) => b.n - a.n || b.l - a.l);
      const mi = rows.findIndex((x) => x.me), ul = el("div", "card list rank"), hd = el("button", "row-btn rank-head"); hd.type = "button";
      hd.setAttribute("aria-expanded", String(rankAll));
      hd.append(el("b", "", "今週の仲良しランキング"), el("span", "side", me.wn ? `${mi + 1}位` : "+0"), el("span", "chev" + (rankAll ? " open" : ""), "›"));
      hd.addEventListener("click", () => { rankAll = !rankAll; drawRank(); const h = rank.querySelector(".rank-head"); if (h) h.focus({ preventScroll: true }); });
      const h0 = el("div", "item"); h0.append(hd); ul.append(h0);
      if (rankAll) rows.forEach((x, i) => {
        const row = el("div", "item rank-row" + (x.me ? " me" : ""));
        const no = el("span", "rank-no" + (i === 0 && x.n ? " no1" : ""), x.n ? String(i + 1) : "–");
        const mc = mascot(i === 0 && x.n ? "happy" : "look", 26, x.b); mc.classList.add("no-pet");
        const nm = el("span", "t", x.name + (x.me ? "（自分）" : "")); nm.append(el("small", "rank-lv", ` Lv.${x.l}`));
        row.append(no, mc, nm, el("span", "rank-n", "+" + x.n));
        ul.append(row);
      });
      rank.append(ul);
    };
    drawRank();
    // グループ（このスマホの中だけ。友だちの時間割を重ねて、みんなの空きコマを出す）
    const gsec = el("div", "sec"), glist = el("div");
    const drawGroups = () => {
      gsec.textContent = ""; glist.textContent = "";
      const mk = el("button", "plain", "作る"); mk.type = "button";
      mk.addEventListener("click", () => {
        if (!friends.length) { openAdd(); cheer("グループは友だちを追加してから作れるよ"); return; }
        editGroup(null, drawGroups);
      });
      gsec.append(el("h2", "", "グループ"), mk);
      // 招待されているグループ
      groups.filter((g) => g.state === "inv").forEach((g) => {
        const c = el("div", "card grp-inv");
        c.append(el("p", "", `${g.byName || "友だち"}さんから、グループ「${g.name}」に招待されています。`),
          el("p", "muted small", "参加すると、グループのみんなに名前と時間割が見えます。"));
        const row = el("div", "fr-row");
        const yes = el("button", "", "参加する"); yes.type = "button";
        const no = el("button", "ghost", "断る"); no.type = "button";
        yes.addEventListener("click", async () => {
          yes.disabled = true;
          try { setGroups(await call("POST", `/groups/${g.id}/join`)); drawGroups(); } catch (e) { oops(e); yes.disabled = false; }
        });
        no.addEventListener("click", async () => {
          if (!confirm(`「${g.name}」への招待を断りますか？`)) return;
          try { await call("DELETE", `/groups/${g.id}/me`); setGroups(groups.filter((x) => x.id !== g.id)); drawGroups(); } catch (e) { oops(e); }
        });
        row.append(yes, no); c.append(row); glist.append(c);
      });
      const joined = groups.filter((g) => g.state === "in");
      if (!joined.length) {
        glist.append(el("p", "note", friends.length ? "友だちをまとめると、みんなの空きコマが分かります。" : "友だちを追加すると、グループを作れます。"));
        return;
      }
      const ul = el("div", "list");
      joined.forEach((g) => {
        const inN = g.members.filter((m) => m.state === "in").length, invN = g.members.length - inN;
        const row = el("div", "item");
        const b = el("button", "row-btn"); b.type = "button";
        b.addEventListener("click", () => openGroup(g, drawGroups));
        b.classList.add("has-av");
        b.append(avatar(g.name, true), el("span", "one", `${g.name}（${inN}）`), el("span", "side fix", invN ? `招待中 ${invN}人` : `みんな空き ${groupFree(g).length}コマ`));
        row.append(b, el("span", "chev", "›"));
        ul.append(row);
      });
      glist.append(ul);
    };
    drawGroups();
    box.append(rbox, sec, list, gsec, glist);
    box.append(rank);
    if (addCode) { const c = addCode; addCode = ""; setTimeout(() => askAdd(c), 400); }
    if (fetchNow) {
      try { friends = await call("GET", "/friends"); store.set("friends", friends); drawList(); drawRank(); loadPics(drawList); } catch (e) { /* 前回の一覧のまま */ }
      try { reqs = await call("GET", "/friends/requests"); store.set("reqs", reqs); drawReqs(); drawBell(); } catch (e) { /* 前回のまま */ }
      try { setGroups(await call("GET", "/groups")); drawGroups(); }
      catch (e) { /* 前回の一覧のまま */ }
    }
  }

  // v0.9.117 友だちの「いま」。時間割から（休講や休みの期間は分からない）
  function nowOf(fr) {
    const now = new Date(), wd = (now.getDay() + 6) % 7, mins = now.getHours() * 60 + now.getMinutes();
    if (!(fr.tt || []).length) return { t: "時間割なし", s: "–" };
    const ps = K.newYear(now) ? [] : [...new Set(fr.tt.filter((x) => x.d === wd).map((x) => x.p))].sort((a, b) => a - b);
    if (!ps.length) return { t: "今日は授業なし", s: "授業なし" };
    const p = K.periodNow(periods, now);
    if (ps.includes(p)) return { t: `授業中（${p}限）`, s: "授業中" };
    const nx = ps.find((q) => toMin((periods[q - 1] || [])[0]) > mins);
    if (!nx) return { t: "今日の授業は終わり", s: "終わり" };
    return { t: `次は${nx}限`, s: `${nx}限から`, free: ps[0] < nx };   // 「いま空き」は授業と授業の間だけ（朝はまだ来ていないかもしれない）
  }

  // 自分の時間割（"曜-限" → 授業）
  function myCells() {
    const m = {};
    ttCourses().forEach((c) => { const p = place(c); if (p && p.d >= 0 && p.p >= 1) m[p.d + "-" + p.p] = { cid: c.id, name: nick[c.id] || K.shortName(c.name) }; });
    return m;
  }

  /* ---------- 授業チャット（v0.9.122） ----------
     同じ授業の人なら、友だちでなくても話せる。開いている期間はサーバーが決める */
  let chatInfo = DEMO ? { open: true, show: true } : store.get("chatInfo", null);
  const chatSite = () => { try { return new URL(auth.site).hostname; } catch (e) { return "demo"; } };
  const chatIn = () => DEMO || !!(srv && srv.ch);
  async function loadChatInfo() {
    if (DEMO || !API) return;
    try { chatInfo = await call("GET", "/chat/info"); store.set("chatInfo", chatInfo); } catch (e) { /* 前回のまま */ }
  }
  let chatLast = [], chatAt = 0, chatDraw = null;   // 時間割は何度も描き直すので、一覧は30秒覚えておく
  function chatSection(box) {
    const wrap = el("div", "chat-sec"); box.append(wrap);
    let all = false;
    const draw = () => {
      wrap.textContent = "";
      const cs = data ? ttCourses(curTerm()) : [];
      if (!chatInfo || !chatInfo.show || !cs.length) return;
      const by = new Map(chatLast.map((x) => [x.cid, x])), seen = store.get("chatSeen", {});
      const rows = [...cs].sort((a, b) => ((by.get(b.id) || {}).at || 0) - ((by.get(a.id) || {}).at || 0));
      const s = el("div", "sec"); s.append(el("h2", "", "授業チャット")); wrap.append(s);
      const ul = el("div", "list");
      const talk = rows.filter((c) => by.has(c.id)).slice(0, 3), rest = rows.length - talk.length;   // v0.9.135 発言のある授業だけ並べる。ほかは押すと出る
      (all ? rows : talk).forEach((c) => {
        const l0 = by.get(c.id), l = l0 && !store.get("chatMute", []).includes(l0.who) ? l0 : null, nm = nick[c.id] || K.shortName(c.name), row = el("div", "item"), b = el("button", "row-btn has-av"); b.type = "button";
        b.append(avatar(nm, true), el("span", "one", nm), el("span", "side chat-last", l ? `${l.me ? "自分" : l.nick}：${l.body}` : ""));
        if (l && !l.me && l.id > (seen[c.id] || 0)) { const d = el("span", "chat-dot"); d.setAttribute("role", "img"); d.setAttribute("aria-label", "新しい発言"); b.append(d); }
        b.addEventListener("click", () => openChat(c, load)); row.append(b, el("span", "chev", "›")); ul.append(row);
      });
      if (!all && rest) { const m = el("button", "plain rank-all", talk.length ? `ほかの授業（${rest}）` : `授業を選んで話す（${rest}）`); m.type = "button"; m.addEventListener("click", () => { all = true; draw(); }); ul.append(m); }
      wrap.append(ul);
    };
    const load = async () => {
      if (chatInfo && chatInfo.show && chatIn() && data) try { chatLast = await call("POST", "/chat/rooms", { site: chatSite(), cids: ttCourses(curTerm()).map((c) => c.id).slice(0, 40) }); } catch (e) { /* 一覧だけ出す */ }
      if (chatDraw) chatDraw();   // 待っている間に時間割が描き直されていたら、新しいほうへ
    };
    chatDraw = () => { if (wrap.isConnected) draw(); };
    draw(); if (Date.now() - chatAt > 30000) { chatAt = Date.now(); loadChatInfo().then(load); }
  }
  // 参加する前の確認。サーバーに自分の枠がなければ作る
  function joinChat(after) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet"); sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "授業チャットに参加");
    const close = () => back.remove(); back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const ol = el("p", "", "だれでも見られるので、本名や連絡先は書かないでください。悪口と、テスト中の答えのやりとりは禁止です。");
    const nl = el("label", "nick"), ni = el("input"); nl.append("チャットで使う名前"); ni.maxLength = 20; ni.placeholder = "例：レモン"; ni.autocomplete = "off"; ni.value = store.get("chatNick", ""); nl.append(ni);
    const go = el("button", "", "参加する"), msg = el("p", "msg"), cl = el("button", "ghost sheet-close", "やめておく"); go.type = cl.type = "button"; go.style.width = "100%"; go.disabled = !ni.value.trim();
    ni.addEventListener("input", () => { go.disabled = !ni.value.trim(); }); cl.addEventListener("click", close);
    go.addEventListener("click", async () => {
      go.disabled = true;
      try { if (!DEMO) { await ensureSrv(); srv.ch = true; saveSrv(); } store.set("chatNick", ni.value.trim()); close(); after(); }
      catch (e) { msg.textContent = e.message; msg.className = "msg ng"; go.disabled = false; }
    });
    sh.append(el("h2", "sheet-title", "授業チャットに参加"), ol, nl, go, msg, cl); back.append(sh); document.body.append(back);
  }
  function openChat(c, after) {
    if (!chatIn() || !store.get("chatNick", "")) return joinChat(() => openChat(c, after));
    const back = el("div", "sheet-back"), sh = el("div", "sheet grp-sheet chat-sheet"), nm = nick[c.id] || K.shortName(c.name);
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", nm + "のチャット");
    const vv = window.visualViewport;
    // キーボードが出たら、見えている所に収める
    const fit = () => { if (!vv) return; back.style.top = vv.offsetTop + "px"; back.style.bottom = "auto"; back.style.height = vv.height + "px"; const k = window.innerHeight - vv.height > 120; sh.style.height = k ? vv.height - 8 + "px" : ""; sh.style.maxHeight = k ? "none" : ""; };
    let timer = 0, msgs = [], sig = "", st = chatInfo || {};
    const box = el("div", "sheet-scroll chat-box"); box.setAttribute("role", "log"); box.setAttribute("aria-live", "polite");
    const f = el("form", "chat-form"), ta = el("textarea"), go = el("button", "", "送信"), note = el("p", "msg ng"); ta.rows = 1; ta.maxLength = 300; ta.placeholder = "メッセージ"; ta.setAttribute("aria-label", "メッセージ"); go.type = "submit"; go.disabled = true;
    const muted = () => store.get("chatMute", []);
    const pt = (t) => { const d = new Date(t), h = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return d.toDateString() === new Date().toDateString() ? h : `${d.getMonth() + 1}/${d.getDate()} ${h}`; };
    const draw = (stick) => {
      box.textContent = "";
      const ms = msgs.filter((m) => !muted().includes(m.who)); let prev = null;
      if (!ms.length) box.append(emptyBuddy(st.open ? "最初のひとことをどうぞ" : "発言はありません", "", "look", 64));
      ms.forEach((m) => {
        const cont = prev && prev.who === m.who && prev.nick === m.nick && m.at - prev.at < 3e5, row = el("div", "chat-row" + (m.me ? " me" : "") + (cont ? " cont" : ""));
        if (!m.me) row.append(cont ? el("span", "av-gap") : avatar(m.nick));
        const col = el("div", "chat-col"); if (!m.me && !cont) col.append(el("span", "chat-nick", m.nick));
        const line = el("div", "chat-line"), b = el("button", "chat-b", m.body); b.type = "button"; b.setAttribute("aria-label", `${m.me ? "自分" : m.nick}：${m.body}（押すと操作）`);
        const copy = ["コピー", async () => { try { await navigator.clipboard.writeText(m.body); cheer("コピーしたよ"); } catch (e) { cheer("コピーできませんでした", "worry"); } }];
        holdOrTap(b, () => openMenu(m.me ? "自分の発言" : m.nick, m.body.slice(0, 60), m.me
          ? [st.open ? ["編集する", () => editMsg(m)] : null, copy,
            ["削除する", () => { if (confirm("この発言を削除しますか？みんなの画面から消えて、元に戻せません。")) { if (editing && editing.id === m.id) endEdit(); act("DELETE", `/chat/msg/${m.id}`); } }, true]]
          : [copy, ["この人の発言を隠す", () => { store.set("chatMute", muted().concat(m.who).slice(-200)); draw(); cheer("自分の画面だけで隠したよ", "happy", () => { store.set("chatMute", muted().filter((x) => x !== m.who)); draw(); }); }],
            ["通報する", () => { if (confirm("この発言を通報しますか？\n3人に通報されると、みんなの画面から消えます。相手には知らせません。")) act("POST", `/chat/msg/${m.id}/report`, "通報したよ"); }, true]]));
        line.append(b, el("time", "", (m.ed ? "編集済み " : "") + pt(m.at))); col.append(line); row.append(col); box.append(row); prev = m;
      });
      if (stick) box.scrollTop = box.scrollHeight;
    };
    const load = async (first) => {
      try {
        const r = await call("GET", `/chat?site=${encodeURIComponent(chatSite())}&cid=${c.id}`); if (!back.isConnected) return;
        st = r; const k = r.msgs.map((m) => m.id + m.body).join(), low = box.scrollHeight - box.scrollTop - box.clientHeight < 80; f.hidden = !r.open; end.hidden = r.open; if (!r.open && editing) endEdit();
        if (k !== sig || first) { sig = k; msgs = r.msgs; draw(first || low); }
        if (msgs.length) { const s = store.get("chatSeen", {}); s[c.id] = msgs[msgs.length - 1].id; store.set("chatSeen", s); }
        if (note.dataset.net) { note.textContent = ""; delete note.dataset.net; }
      } catch (e) { if (back.isConnected) { note.textContent = e.net ? "読み込めませんでした。電波を確かめてください" : e.message; note.dataset.net = "1"; } }
    };
    const act = async (m, p, done) => { try { await call(m, p); await load(); if (done) cheer(done); } catch (e) { oops(e); } };
    const tick = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!back.isConnected) return stop(); if (!document.hidden) await load(); tick(); }, 6000); };
    const stop = () => { clearTimeout(timer); if (vv) { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); } };
    const close = () => { stop(); back.remove(); after && after(); };
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight + 2, 120) + "px"; go.disabled = !ta.value.trim(); };
    ta.addEventListener("input", grow);
    // 編集：下の入力欄に元の文を入れて直す。書きかけの文は、終わったら戻す（v0.9.129）
    let editing = null, draft = "";
    const eb = el("div", "chat-edit"), ex = el("button", "plain", "やめる"); ex.type = "button"; eb.hidden = true; eb.append(el("span", "", "発言を編集中"), ex);
    const endEdit = () => { editing = null; eb.hidden = true; go.textContent = "送信"; ta.value = draft; draft = ""; grow(); };
    const editMsg = (m) => { if (!editing) draft = ta.value; editing = m; eb.hidden = false; go.textContent = "保存"; ta.value = m.body; grow(); ta.focus(); ta.setSelectionRange(m.body.length, m.body.length); };
    ex.addEventListener("click", endEdit);
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); const t = ta.value.trim(); if (!t || go.disabled) return;
      go.disabled = true; note.textContent = ""; delete note.dataset.net;
      if (editing) {
        try { if (t !== editing.body) await call("PUT", `/chat/msg/${editing.id}`, { body: t }); endEdit(); await load(); }
        catch (x) { note.textContent = x.net ? "保存できませんでした。電波を確かめて、もう一度押してください" : x.message; }
        return grow();
      }
      try { await call("POST", "/chat", { site: chatSite(), cid: c.id, nick: store.get("chatNick", ""), body: t }); ta.value = ""; grow(); await load(); box.scrollTop = box.scrollHeight; }
      catch (x) { note.textContent = x.net ? "送れませんでした。電波を確かめて、もう一度押してください" : x.message; }
      grow();
    });
    const hd = el("div", "grp-head"), mo = el("button", "plain grp-x", "⋯"), x = el("button", "plain grp-x", "×"), end = el("p", "note chat-end", "期間が終わりました。発言はまもなく消えます。"); mo.type = x.type = "button"; end.hidden = true;
    mo.setAttribute("aria-label", "チャットの設定"); x.setAttribute("aria-label", "閉じる"); x.addEventListener("click", close);
    mo.addEventListener("click", () => openMenu("授業チャット", `名前：${store.get("chatNick", "")}`, [
      ["名前を変える", () => { const n = (prompt("チャットで使う名前（20文字まで）", store.get("chatNick", "")) || "").trim().slice(0, 20); if (n) { store.set("chatNick", n); cheer(`次の発言から「${n}」になるよ`); } }],
      muted().length ? ["隠した人を戻す", () => { store.del("chatMute"); draw(); }] : null,
      DEMO ? null : ["自分の発言を全部消してやめる", async () => {
        if (!confirm("すべての授業チャットから、自分の発言を消してやめますか？元に戻せません。")) return;
        try { await call("DELETE", "/chat/me"); srv.ch = false; saveSrv(); store.del("chatNick"); await dropSrvIfUnused(); close(); } catch (e) { oops(e); }
      }, true]]));
    hd.append(avatar(nm, true), el("h2", "", nm), mo, x); f.append(ta, go);
    sh.append(el("div", "grip"), hd, box, note, end, eb, f); back.append(sh); document.body.append(back);
    if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
    load(true); tick();
  }

  /* ---------- グループ ---------- */
  // サーバーのグループ（招待した友だちにも同じものが見える）。ここにあるのは前回もらった写し
  let groups = store.get("sgroups", []);       // [{ id, name, state:'in'|'inv', byName, members:[{id,name,state,tt,updated}] }]
  store.del("groups");                         // v0.9.51 のスマホだけのグループは使わない
  const setGroups = (g) => { groups = g; store.set("sgroups", g); };
  const cellsOf = (fr) => { const m = {}; (fr.tt || []).forEach((x) => { if (x.p <= MAXP) m[x.d + "-" + x.p] = x; }); return m; };
  // 参加中の人（自分は今の時間割を使う）
  const groupPeople = (g) => [{ id: srv.id, name: "自分", cells: myCells() }]
    .concat(g.members.filter((m) => m.state === "in" && m.id !== srv.id).map((m) => ({ id: m.id, name: m.name || "（名前なし）", cells: cellsOf(m) })).filter((x) => Object.keys(x.cells).length));   // 時間割が空の人は「いつも空き」にしない（v0.9.127）
  const noTT = (g) => g.members.filter((m) => m.state === "in" && m.id !== srv.id && !Object.keys(cellsOf(m)).length).map((m) => m.name || "（名前なし）");
  // みんなが空いているコマ（"曜-限"）
  function groupFree(g) {
    const all = groupPeople(g), out = [];
    for (let d = 0; d < 5; d++) for (let p = 1; p <= MAXP; p++) { const k = d + "-" + p; if (all.every((x) => !x.cells[k])) out.push(k); }
    return out;
  }
  // 作る・名前を変える・友だちを招待する
  function editGroup(g, after, mode) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet"), ttl = !g ? "グループを作る" : mode === "name" ? "名前を変える" : "友だちを招待";
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", ttl);
    const close = () => back.remove();
    const ni = el("input"); ni.maxLength = 20; ni.placeholder = "例：ゼミのみんな"; ni.value = g ? g.name : ""; ni.setAttribute("aria-label", "グループの名前");
    const picks = el("div", "grp-picks");
    const inG = new Set(g ? g.members.map((m) => m.id) : []), chosen = new Set();
    const cand = friends.filter((f) => !inG.has(f.id));
    cand.forEach((f) => {
      const l = el("label", "grp-pick"), c = el("input"); c.type = "checkbox";
      c.addEventListener("change", () => { if (c.checked) chosen.add(f.id); else chosen.delete(f.id); upd(); });
      l.append(c, el("span", "", f.name || "（名前なし）")); picks.append(l);
    });
    if (!cand.length) picks.append(el("p", "muted small", g ? "招待できる友だちは、みんなもう入っています。" : "友だちがいません。"));
    const msg = el("p", "msg");
    const ok = el("button", "", !g ? "作って招待する" : mode === "name" ? "保存" : "招待する"); ok.type = "button";
    const upd = () => { ok.disabled = !ni.value.trim() || (mode !== "name" && !chosen.size); };
    ni.addEventListener("input", upd); upd();
    ok.addEventListener("click", async () => {
      ok.disabled = true; msg.textContent = "";
      try {
        const body = !g ? { name: ni.value.trim(), invite: [...chosen] } : mode === "name" ? { name: ni.value.trim() } : { invite: [...chosen] };
        setGroups(await call(g ? "PUT" : "POST", g ? `/groups/${g.id}` : "/groups", body));
        close(); after && after();
      } catch (e) { msg.textContent = e.message; msg.className = "msg ng"; upd(); }
    });
    const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    sh.append(el("h2", "sheet-title", ttl));
    if (!g || mode === "name") sh.append(el("label", "", "グループの名前"), ni);
    if (mode !== "name") sh.append(el("p", "muted grp-lab", "招待する友だち"), picks);
    sh.append(msg, ok, cl);
    back.append(sh); document.body.append(back); if (!g || mode === "name") ni.focus();
  }
  // v0.9.119 名前の頭文字の丸（グループと友だちの一覧）
  // アイコン（v0.9.131）："neko-2" のように「相棒の種類-地の色」。種類が空なら頭文字。相棒を隠している人には、だれのアイコンも頭文字で出す
  const ICON_COLS = ["みどり", "オレンジ", "きいろ", "ピンク", "むらさき", "グレー"];
  const iconParts = (v) => { const m = /^([a-z]*)-([0-5])$/.exec(v || ""); return m && (!m[1] || BUDDY[m[1]]) ? { k: m[1], c: +m[2] } : { k: "", c: 0 }; };
  function myIcon() { return store.get("icon", ""); }
  function avatar(name, group, icon, src) {
    if (src) { const a = el("span", "av av-pic"), im = el("img"); im.src = PIC_HEAD + src; im.alt = ""; a.append(im); a.setAttribute("aria-hidden", "true"); return a; }
    const { k, c } = iconParts(icon), pic = k && !buddyOff();
    const a = el("span", "av" + (group ? " av-g" : "") + (c ? " av-c" + c : ""), pic ? "" : [...String(name || "？").trim()][0] || "？");
    if (pic) { const m = mascot("look", 28, k); m.classList.add("no-pet"); a.append(m); }
    a.setAttribute("aria-hidden", "true"); return a;
  }
  /* 写真のアイコン（v0.9.133）：スマホの中で160×160に縮めてから送る。見えるのは承認した友だちだけ。
     友だちの分は pics（id → { v, d }）に覚えておき、変わったときだけ読み直す。グループでも友だちの分だけ出す。授業チャットには出さない */
  const PIC_HEAD = "data:image/jpeg;base64,", isPic = (d) => typeof d === "string" && d.length <= 40000 && /^[A-Za-z0-9+/]+={0,2}$/.test(d);
  let pics = store.get("pics", {});
  function myPic() { const d = store.get("myPic", ""); return isPic(d) ? d : ""; }
  function picOf(id) { return srv && id === srv.id ? myPic() : friends.some((f) => f.id === id) && pics[id] ? pics[id].d : ""; }
  const savePics = () => { try { store.set("pics", pics); } catch (e) { /* 入りきらないときは、次も読み直す */ } };
  let picBusy = false;
  async function loadPics(after) {
    if (DEMO || picBusy) return;
    picBusy = true;
    let ch = false;
    Object.keys(pics).forEach((id) => { const f = friends.find((x) => x.id === id); if (!f || !f.pv) { delete pics[id]; ch = true; } });
    for (const f of friends.filter((x) => x.pv && !(pics[x.id] && pics[x.id].v === x.pv))) {
      try { const r = await call("GET", `/friends/${f.id}/pic`); if (isPic(r.d)) { pics[f.id] = { v: r.pv, d: r.d }; ch = true; } } catch (e) { /* 次の機会に */ }
    }
    picBusy = false;
    if (ch) { savePics(); after(); }
  }
  // あとからフレンドを始めた人の写真を送る
  let picTried = "";   // 断られた写真を、画面を描くたびに送り直さない（v0.9.138）
  async function picSync() {
    if (DEMO || !srv || !srv.fr || !myPic() || store.get("picSent", "") === srv.id || picTried === srv.id) return;
    picTried = srv.id;
    try { await call("PUT", "/me/pic", { d: myPic() }); store.set("picSent", srv.id); } catch (e) { if (e.net) picTried = ""; /* 次の機会に */ }
  }
  // 写真を動かして丸に合わせる。決めたら縮めた JPEG（base64）を渡す
  function openCrop(file, use) {
    const url = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(url); cheer("この写真は開けませんでした。別の写真か、スクリーンショットで試してください", "worry"); };
    im.onload = () => {
      const S = 280, W = im.naturalWidth, H = im.naturalHeight, base = S / Math.min(W, H);
      let z = 1, x = W / 2, y = H / 2;                 // 真ん中に来る写真の点
      const back = el("div", "sheet-back"), sh = el("div", "sheet icon-sheet");
      sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "写真を合わせる");
      const cv = el("canvas", "crop"), dpr = Math.min(3, window.devicePixelRatio || 1); cv.width = cv.height = S * dpr;
      const paint = (c, size) => {
        const k = base * z, half = S / 2 / k;
        x = Math.max(half, Math.min(W - half, x)); y = Math.max(half, Math.min(H - half, y));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, size, size); g.imageSmoothingQuality = "high";
        g.drawImage(im, x - half, y - half, half * 2, half * 2, 0, 0, size, size);
      };
      const zoom = el("input"); zoom.type = "range"; zoom.min = 1; zoom.max = 4; zoom.step = 0.01; zoom.value = 1; zoom.setAttribute("aria-label", "大きさ");
      const draw = () => paint(cv, S * dpr);
      zoom.addEventListener("input", () => { z = +zoom.value; draw(); });
      const pt = new Map();
      const gap = () => { const [a, b] = [...pt.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      cv.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });   // 下に引いて閉じる動きと混ざらないように
      cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); });
      cv.addEventListener("pointermove", (e) => {
        const p = pt.get(e.pointerId); if (!p) return;
        const g0 = pt.size === 2 ? gap() : 0, k = base * z * cv.getBoundingClientRect().width / S * pt.size;
        x -= (e.clientX - p[0]) / k; y -= (e.clientY - p[1]) / k; pt.set(e.pointerId, [e.clientX, e.clientY]);
        if (g0) { z = Math.max(1, Math.min(4, z * gap() / g0)); zoom.value = z; }
        draw();
      });
      ["pointerup", "pointercancel"].forEach((n) => cv.addEventListener(n, (e) => pt.delete(e.pointerId)));
      const ok = el("button", "", "この写真にする"), cl = el("button", "ghost sheet-close", "やめる"), msg = el("p", "msg"); ok.type = cl.type = "button";
      cl.addEventListener("click", () => back.remove());
      ok.addEventListener("click", async () => {
        const o = el("canvas"); o.width = o.height = 160; paint(o, 160);
        let d = "";
        for (const q of [0.85, 0.7, 0.5, 0.3]) { d = K.bareJpeg(o.toDataURL("image/jpeg", q).slice(PIC_HEAD.length)); if (d.length <= 30000) break; }
        ok.disabled = true; msg.textContent = "";
        try { await use(d); back.remove(); URL.revokeObjectURL(url); } catch (e) { msg.textContent = e.message; msg.className = "msg ng"; ok.disabled = false; }
      });
      sh.append(el("h2", "sheet-title", "写真を合わせる"), cv, zoom, msg, ok, cl);
      back.append(sh); document.body.append(back); draw(); ok.focus({ preventScroll: true });
    };
    im.src = url;
  }
  // アイコンを選ぶ。押したらすぐ決まる
  function openIcon(name, after) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet icon-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", "アイコン");
    const close = () => back.remove();
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const big = el("div", "icon-big"), pics = el("div", "icon-row"), cols = el("div", "icon-row"), pb = el("div", "pic-btns"), pn = el("p", "muted small pic-note"), pmsg = el("p", "msg");
    const file = el("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    file.addEventListener("change", () => {
      const f = file.files[0]; file.value = "";
      if (f) openCrop(f, async (d) => {
        if (srv && srv.fr) { await call("PUT", "/me/pic", { d }); store.set("picSent", srv.id); }
        store.set("myPic", d); pmsg.textContent = ""; draw(); after();
      });
    });
    const dropPic = async (b) => {
      b.disabled = true;
      try { if (srv && srv.fr) await call("DELETE", "/me/pic"); store.del("myPic"); store.del("picSent"); pmsg.textContent = ""; draw(); after(); }
      catch (e) { b.disabled = false; pmsg.textContent = e.message; pmsg.className = "msg ng"; }
    };
    const pick = (box, cls, label, on, v, inner) => {
      const b = el("button", cls); b.type = "button"; b.setAttribute("aria-label", label); b.setAttribute("aria-pressed", String(on)); b.append(inner);
      b.addEventListener("click", () => { const i = [...box.children].indexOf(b); store.set("icon", v); srvSync(); draw(); after(); box.children[i].focus({ preventScroll: true }); });
      box.append(b);
    };
    const draw = () => {
      const { k, c } = iconParts(myIcon());
      const on = !!myPic(), pk = el("button", "ghost", on ? "写真を選び直す" : "写真を使う"); pk.type = "button"; pk.addEventListener("click", () => file.click());
      pb.replaceChildren(pk);
      if (on) { const rm = el("button", "ghost", "写真をやめる"); rm.type = "button"; rm.addEventListener("click", () => dropPic(rm)); pb.append(rm); }
      pn.textContent = on ? "写真は承認した友だちにだけ見えます。ほかの人には、頭文字か相棒が見えます。" : "写真は、承認した友だちにだけ見えます。自分が写っていない写真は、相手に聞いてから使ってください。";
      pics.hidden = cols.hidden = on;
      big.replaceChildren(avatar(name, false, myIcon(), myPic())); pics.textContent = ""; cols.textContent = "";
      if (!buddyOff()) ["", ...Object.keys(BUDDY)].forEach((x) => pick(pics, "icon-op", x ? BUDDY[x] : "名前の頭文字", x === k, `${x}-${c}`, avatar(name, false, `${x}-${c}`)));
      ICON_COLS.forEach((t, i) => pick(cols, "icon-op", "色：" + t, i === c, `${k}-${i}`, el("span", "icon-dot" + (i ? " av-c" + i : ""))));
    };
    draw();
    const ok = el("button", "sheet-close", "できた"); ok.type = "button"; ok.addEventListener("click", close);
    sh.append(el("h2", "sheet-title", "アイコン"), big, pics, cols, pb, pn, pmsg, file, ok);
    back.append(sh); document.body.append(back); ok.focus({ preventScroll: true });
  }
  // 下から出る操作の一覧。items＝[文字, 押したとき, 赤くするか]
  // 長押し（0.45秒）でも、ふつうに押しても開く。指をずらしたら（スクロール）開かない
  function holdOrTap(b, open) {
    let t = 0, x = 0, y = 0, held = false;
    const off = () => clearTimeout(t);
    b.addEventListener("pointerdown", (e) => { if (e.button) return; held = false; x = e.clientX; y = e.clientY; off(); t = setTimeout(() => { held = true; if (b.isConnected) open(); }, 450); });
    b.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) off(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((n) => b.addEventListener(n, off));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    b.addEventListener("click", () => { off(); if (held) { held = false; return; } open(); });
  }
  function openMenu(name, sub, items, icon, src) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet act-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", name);
    const close = () => back.remove();
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const hd = el("div", "act-head"), tx = el("div"); tx.append(el("b", "", name), el("span", "muted small", sub)); hd.append(...(icon === null ? [] : [avatar(name, false, icon, src)]), tx); sh.append(hd);
    items.filter(Boolean).forEach(([t, fn, red]) => { const b = el("button", "act-btn" + (red ? " red" : ""), t); b.type = "button"; b.addEventListener("click", () => { close(); fn(); }); sh.append(b); });
    const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    sh.append(cl); back.append(sh); document.body.append(back); cl.focus({ preventScroll: true });
  }
  // グループの画面：メンバーの一覧と、みんなの空きコマ
  let grpTab = "mem";
  function openGroup(g, after) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet grp-sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", g.name);
    const close = () => back.remove();
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const again = () => { after && after(); const ng = groups.find((x) => x.id === g.id && x.state === "in"); if (!ng) return close(); g = ng; draw(); };
    const act = async (method, path, body, done) => {
      try { const r = await call(method, path, body); if (Array.isArray(r)) setGroups(r); again(); if (done) cheer(done); }
      catch (e) { oops(e); try { setGroups(await call("GET", "/groups")); again(); } catch (x) { /* 前のまま */ } }
    };
    const nmOf = (m) => m.name || "（名前なし）", icOf = (m) => m.id === srv.id ? myIcon() : m.icon;
    const dayOf = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
    const askFriend = async (m, got) => {
      try {
        const r = await call("POST", `/friends/requests/${m.id}` + (got ? "/accept" : ""));
        if (r.pending) { if (!reqs.out.some((x) => x.id === r.id)) reqs.out.unshift({ id: r.id, name: r.name }); }
        else {
          reqs.in = reqs.in.filter((x) => x.id !== r.id); reqs.out = reqs.out.filter((x) => x.id !== r.id);
          if (!friends.some((x) => x.id === r.id)) friends.push({ id: r.id, name: r.name, tt: r.tt, updated: r.updated });
        }
        store.set("reqs", reqs); store.set("friends", friends); drawBell(); draw(); renderFriends();
        cheer(r.pending ? `${nmOf(m)}さんに申請したよ` : `${nmOf(m)}さんと友だちになったよ`);
      } catch (e) { oops(e); }
    };
    function draw() {
      sh.replaceChildren(el("div", "grip"));   // 取っ手も毎回入れる（消えると、その分だけ中身がずれる）
      const inM = g.members.filter((m) => m.state === "in"), invM = g.members.filter((m) => m.state === "inv");
      const hd = el("div", "grp-head"), x = el("button", "plain grp-x", "×"); x.type = "button"; x.setAttribute("aria-label", "閉じる"); x.addEventListener("click", close);
      hd.append(avatar(g.name, true), el("h2", "", `${g.name}（${inM.length}）`), x);
      const acts = el("div", "grp-acts");
      [["招待", () => editGroup(g, again, "inv")], ["名前を変える", () => editGroup(g, again, "name")], ["抜ける", async () => {
        if (!confirm(`「${g.name}」から抜けますか？あなたの時間割は、このグループのみんなに見えなくなります。`)) return;
        try { await call("DELETE", `/groups/${g.id}/me`); setGroups(groups.filter((y) => y.id !== g.id)); close(); after && after(); } catch (e) { oops(e); }
      }]].forEach(([t, fn]) => { const b = el("button", "ghost", t); b.type = "button"; b.addEventListener("click", fn); acts.append(b); });
      const seg = el("div", "seg"), body = el("div", "sheet-scroll");
      [["mem", `メンバー ${g.members.length}`], ["free", "みんなの空きコマ"]].forEach(([k, t]) => {
        const b = el("button", "", t); b.type = "button"; b.setAttribute("aria-pressed", String(grpTab === k)); b.addEventListener("click", () => { grpTab = k; draw(); }); seg.append(b);
      });
      sh.append(hd, acts, seg, body);
      if (grpTab === "free") drawFree(body, inM, invM); else drawMem(body, inM, invM);
    }
    function drawMem(body, inM, invM) {
      const lead = inM.some((m) => m.id === srv.id && m.lead);
      const isF = (m) => friends.some((f) => f.id === m.id), same = (m) => g.members.filter((x) => nmOf(x) === nmOf(m)).length > 1;
      const ul = el("div", "list grp-mem");
      const order = [...inM].sort((a, b) => (b.id === srv.id) - (a.id === srv.id) || !!b.lead - !!a.lead);   // 自分→リーダー→ほか
      order.concat(invM).forEach((m) => {
        const me = m.id === srv.id, inv = m.state === "inv", row = el("div", "item"), b = el("button", "row-btn"); b.type = "button";
        const st = inv ? { t: "招待中" } : nowOf(me ? { tt: Object.keys(myCells()).map((k) => ({ d: +k.split("-")[0], p: +k.split("-")[1] })) } : m);
        const upd = !inv && !me && m.updated ? `時間割の更新 ${dayOf(m.updated)}` : "";
        const t = el("span", "t", nmOf(m) + (me ? "（自分）" : "")); if (m.lead) t.append(el("span", "lead-tag", "リーダー"));
        const tx = el("span", "grp-tx"); tx.append(t, el("span", "c", [st.t, same(m) ? upd : ""].filter(Boolean).join("・")));   // 同じ名前の人がいるときは、見分けられるよう更新日も出す
        b.append(avatar(nmOf(m), false, icOf(m), picOf(m.id)), tx); if (st.free) b.append(el("span", "fr-free-now", "いま空き"));
        const got = reqs.in.some((x) => x.id === m.id), sent = reqs.out.some((x) => x.id === m.id), blk = reqs.blocked.some((x) => x.id === m.id);
        const ask = !me && !inv && !isF(m) && !blk && !sent ? [got ? "友だち申請を承認する" : "友だち申請を送る", () => askFriend(m, got)] : null;
        const fr = friends.find((f) => f.id === m.id);
        const leads = inM.filter((x) => x.lead).length;
        const items = [
          fr && !inv ? ["時間割を見る", () => openFriend(fr)] : null, ask,
          lead && !inv && !m.lead ? ["リーダーにする", () => { if (confirm(`${nmOf(m)}さんをリーダーにしますか？\nリーダーは、メンバーを外したり、ほかの人をリーダーにしたりできます。`)) act("PUT", `/groups/${g.id}/members/${m.id}`, { lead: true }, `${nmOf(m)}さんをリーダーにしたよ`); }] : null,
          lead && m.lead && leads > 1 ? [me ? "リーダーをやめる" : "リーダーから外す", () => { if (confirm(me ? "リーダーをやめますか？" : `${nmOf(m)}さんをリーダーから外しますか？グループには残ります。`)) act("PUT", `/groups/${g.id}/members/${m.id}`, { lead: false }); }] : null,
          lead && !me && !m.lead ? [inv ? "招待を取り消す" : "グループから外す", () => {
            if (!confirm(inv ? `${nmOf(m)}さんへの招待を取り消しますか？` : `${nmOf(m)}さんをグループから外しますか？\n相手には知らせません。友だちのつながりは残ります。もう一度招待すれば戻れます。`)) return;
            act("DELETE", `/groups/${g.id}/members/${m.id}`, null, inv ? "招待を取り消したよ" : `${nmOf(m)}さんを外したよ`); }, true] : null,
        ].filter(Boolean);
        b.addEventListener("click", () => openMenu(nmOf(m) + (me ? "（自分）" : ""), [m.lead ? "リーダー" : "", st.t, upd, sent ? "友だち申請中" : ""].filter(Boolean).join("・"), items, icOf(m), picOf(m.id)));
        row.append(b);
        if (ask) { const q = el("button", "ghost grp-ask", got ? "承認" : "友だち申請"); q.type = "button"; q.setAttribute("aria-label", `${nmOf(m)}さん：${ask[0]}`); q.addEventListener("click", () => { q.disabled = true; ask[1](); }); row.append(q); b.querySelectorAll(".fr-free-now").forEach((z) => z.remove()); }
        else row.append(el("span", "chev", "›"));
        ul.append(row);
      });
      body.append(ul);
      if (inM.length === 1) body.append(el("p", "note", invM.length ? "招待した人が「参加する」を押すと、時間割が入ります。" : "「招待」から友だちを呼べます。"));
    }
    function drawFree(body, inM, invM) {
    const sh = body, people = groupPeople(g), n = people.length, none = noTT(g);
    if (none.length) sh.append(el("p", "grp-wait", `${none.join("・")}さんは時間割がないので、数えていません。`));
    if (n === 1 && !none.length) sh.append(el("p", "grp-wait", invM.length ? "招待した人が「参加する」を押すまで、相手の時間割は入りません。いまは自分の時間割だけです。" : "参加している友だちがいません。「招待」から呼んでください。"));
    // 見るのは「何人空いているか」だけ。色の濃さと点で表し、授業名は出さない（押すと誰が空きか分かる）
    const leg = el("div", "gq-leg");
    leg.append(el("span", "gq gq-all", "全員空き"), el("span", "gq gq-some", "一部空き"), el("span", "gq gq-none", "空きなし"));
    sh.append(leg);
    const t = el("table", "grid gq-grid"), hr = el("tr");
    hr.append(el("th", "per", ""));
    for (let d = 0; d < 5; d++) hr.append(el("th", "", K.DAYS[d]));
    t.append(hr);
    const detail = el("p", "grp-detail muted");
    for (let p = 1; p <= MAXP; p++) {
      const tr = el("tr"); tr.append(el("th", "per", p + "限"));
      for (let d = 0; d < 5; d++) {
        const k = d + "-" + p, free = people.filter((x) => !x.cells[k]), busy = people.filter((x) => x.cells[k]);
        const fn = free.length;
        const td = el("td", "gq " + (fn === n ? "gq-all" : fn ? "gq-some" : "gq-none"));
        if (fn && fn < n) td.style.setProperty("--r", (fn / n).toFixed(2));
        td.append(el("span", "gq-n", fn === n ? (n === 1 ? "空き" : "全員") : fn ? `${fn}人` : "－"));
        if (n > 1 && n <= 8) {
          const dots = el("span", "gq-dots");
          people.forEach((x) => dots.append(el("i", x.cells[k] ? "" : "f")));
          td.append(dots);
        }
        td.tabIndex = 0;
        td.setAttribute("aria-label", `${K.DAYS[d]}曜${p}限 空き${fn}人／${n}人`);
        td.addEventListener("click", () => {
          t.querySelectorAll("td.sel").forEach((x) => x.classList.remove("sel")); td.classList.add("sel");
          detail.textContent = "";
          detail.append(el("b", "", `${K.DAYS[d]}曜${p}限　`),
            el("span", "gq-free-t", fn ? `空き：${free.map((x) => x.name).join("・")}` : "空いている人はいません"));
          if (busy.length) detail.append(el("br"), el("span", "", "授業：" + busy.map((x) => `${x.name}（${K.shortName(x.cells[k].name)}）`).join("・")));
        });
        tr.append(td);
      }
      t.append(tr);
    }
    const wrap = el("div", "grid-card"); wrap.append(t);
    sh.append(wrap, detail);
    detail.textContent = "マスを押すと、空いている人が分かります。";
    }
    draw();
    back.append(sh); document.body.append(back);
    // 開いている間に変わっていたら入れ替える
    if (!DEMO) call("GET", "/groups").then((r) => { if (!back.isConnected || JSON.stringify(r) === JSON.stringify(groups)) return; setGroups(r); again(); }).catch(() => {});
  }

  // 友だちと自分の時間割を重ねて見る
  function pastCourses() {
    if (!data) return [];
    const cur = curTerm();
    return data.courses.concat(data.others || []).filter((c) => { const k = termKeys(c)[0]; return k && k < cur; });
  }
  function openFriend(fr) {
    const back = el("div", "sheet-back"), sh = el("div", "sheet");
    sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", fr.name);
    const close = () => back.remove();
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const src = picOf(fr.id);
    if (src) { const h = el("div", "icon-big"); h.append(avatar(fr.name, false, "", src)); sh.append(h); }
    sh.append(el("h2", "sheet-title", fr.name || "（名前なし）"));
    const mine = myCells(), theirs = {};
    fr.tt.forEach((x) => { theirs[x.d + "-" + x.p] = x; });
    const keys = Object.keys(mine).concat(Object.keys(theirs));
    const days = keys.some((k) => k.startsWith("5-")) ? 6 : 5;
    const maxP = MAXP;
    const leg = el("div", "fr-leg");
    leg.append(el("span", "fr-same", "同じ授業"), el("span", "fr-free", "2人とも空き"), el("span", "fr-them", "友だちだけ授業"));
    sh.append(leg);
    const t = el("table", "grid fr-grid"), hr = el("tr");
    hr.append(el("th", "per", ""));
    for (let d = 0; d < days; d++) hr.append(el("th", "", K.DAYS[d]));
    t.append(hr);
    for (let p = 1; p <= maxP; p++) {
      const tr = el("tr");
      tr.append(el("th", "per", p + "限"));
      for (let d = 0; d < days; d++) {
        const a = mine[d + "-" + p], b = theirs[d + "-" + p];
        let td;
        if (a && b && a.cid === b.cid) { td = el("td", "fr-same"); td.append(nameLines(a.name)); }
        else if (b) { td = el("td", "fr-them"); td.append(nameLines(K.shortName(b.name))); }
        else if (!a) { td = el("td", "fr-free"); td.append(el("span", "cname", "空き")); }
        else td = el("td", "fr-me");
        tr.append(td);
      }
      t.append(tr);
    }
    const wrap = el("div", "grid-card"); wrap.append(t);
    sh.append(wrap);
    // v0.9.102 昔とった授業（相手が見せているときだけ）。自分も取っていた授業に印
    if ((fr.past || []).length) {
      const mineIds = new Set(data.courses.concat(data.others || []).map((c) => c.id));
      const det = el("details", "fr-past");
      const same = fr.past.filter((x) => mineIds.has(x.cid)).length;
      det.append(el("summary", "", `昔とった授業（${fr.past.length}）` + (same ? `・いっしょだった ${same}` : "")));
      const byT = {};
      fr.past.forEach((x) => { (byT[x.tm] = byT[x.tm] || []).push(x); });
      Object.keys(byT).sort().reverse().forEach((k) => {
        det.append(el("p", "fr-past-t", termName(k)));
        const ul = el("div", "fr-past-l");
        byT[k].forEach((x) => { const r = el("span", "fr-past-i" + (mineIds.has(x.cid) ? " same" : ""), x.name); if (mineIds.has(x.cid)) r.title = "自分も取っていた"; ul.append(r); });
        det.append(ul);
      });
      sh.append(det);
    }
    if (fr.updated) sh.append(el("p", "muted small", "友だちの時間割：" + new Date(fr.updated).toLocaleDateString("ja-JP") + " 時点"));
    const rm = el("button", "plain danger rm", "友だちをやめる"); rm.type = "button";
    rm.addEventListener("click", async () => {
      if (!confirm(`${fr.name || "この人"}さんと友だちをやめますか？お互いの時間割が見えなくなります。${groups.some((g) => g.state === "in" && g.members.some((m) => m.id === fr.id && m.state === "in")) ? "\n同じグループにいる間は、グループの中で見えます。" : ""}`)) return;
      try { await call("DELETE", "/friends/" + fr.id); friends = friends.filter((x) => x.id !== fr.id); store.set("friends", friends); close(); renderFriends(); }
      catch (e) { oops(e); }
    });
    const cl = el("button", "ghost sheet-close", "閉じる"); cl.type = "button"; cl.addEventListener("click", close);
    sh.append(cl);
    if (src) {
      const rp = el("button", "plain danger rm", "写真を通報する"); rp.type = "button";
      rp.addEventListener("click", async () => {
        if (!confirm("この人の写真を通報しますか？\nあなたの画面には、この人の写真が出なくなります。3人に通報されると、写真は消えます。相手には知らせません。")) return;
        try { await call("POST", `/friends/${fr.id}/pic/report`); delete pics[fr.id]; delete fr.pv; savePics(); store.set("friends", friends); close(); renderFriends(); cheer("通報しました"); } catch (e) { oops(e); }
      });
      sh.append(rp);
    }
    sh.append(rm);
    back.append(sh); document.body.append(back);
  }

  let askOff = false;   // 札を1つ閉じたら、次に開くまでほかの札も出さない
  // 通知を使っているのに、このスマホには届かないとき（許可が切れた・データを引き継いだ直後など）：ホームで相棒が知らせる（v0.9.141）
  // 「このままでいい」を押したら、もう一度届くようになるまで出さない
  function pushAsk() {
    if (EMBED || !API || !notifyOn() || store.get("pushAsk", 0) || !("Notification" in window && "PushManager" in window) || (Notification.permission === "granted" && pushHere !== false)) return null;
    const c = el("div", "card break-ask push-ask"), tx = el("div"), row = el("div", "break-btns"), y = el("button", "", "通知をオンにする"), n = el("button", "ghost", "このままでいい"); y.type = n.type = "button";
    y.addEventListener("click", () => { setTab("tabNt"); const b = [...$("tabNt").querySelectorAll("button")].find((x) => x.textContent === "通知を許可する"); if (b) b.click(); });
    n.addEventListener("click", () => { store.set("pushAsk", 1); askOff = true; renderHome(); });
    row.append(y, n); tx.append(el("p", "", buddyOff() ? "このスマホには、いま通知が届きません。" : "このスマホには、いま通知が届かないよ"), row); c.append(mascot("worry", 48), tx);
    return c;
  }
  // 休みに入るころ、ホームで相棒が一度だけ聞く。時間割に授業を入れている人みんなに（v0.9.141。前は出席の通知を使う人だけ）
  function breakAsk(now) {
    const k = K.breakOf(now), at = notifyOn() && (srv.prefs || {}).att;
    const demo = DEMO && !/[?&]yasumi/.test(location.search);   // yasumi はお試し用だけ（本番に出す前に、この行を消して下を DEMO に戻す）
    if (demo || EMBED || !k || backDay() || store.get("breakAsk", "") === k.key || !ttCourses().some((c) => { const q = place(c); return q && q.d >= 0 && q.p >= 1; })) return null;
    const c = el("div", "card break-ask"), tx = el("div"), m = mascot("look", 48);
    tx.append(el("p", "brk-q", buddyOff() ? `そろそろ${k.name}です。\n次の授業はいつからですか？${at ? "\nそれまで、出席の通知を止めます。" : ""}` : `そろそろ${k.name}だね。\n次の授業はいつから？${at ? "\nそれまで、出席の通知は止めておくよ" : ""}`));
    const row = el("div", "break-btns"), y = el("button", "", "日を選ぶ"), n = el("button", "ghost", "このままでいい"); y.type = n.type = "button";
    y.addEventListener("click", openBreak);
    n.addEventListener("click", () => { store.set("breakAsk", k.key); askOff = true; renderHome(); });
    row.append(y, n); tx.append(row); c.append(m, tx);
    return c;
  }
  // 長い休み（v0.9.134）：次に授業が始まる日まで、出席の通知だけ止める。締切の通知はそのまま。その日になったら自動で戻る
  function attBreak(msg) {
    const box = el("div", "nt-break"), p = srv.prefs || {}, on = p.back && p.back > todayKey();
    const save = async (v) => {
      try { await setBack(v); renderNotify(); }
      catch (e) { msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng"; }
    };
    if (on) {
      const d = new Date(p.back + "T00:00:00"), b = el("button", "ghost", "今すぐ戻す"); b.type = "button";
      b.addEventListener("click", () => save(""));
      box.append(el("p", "", `休み中です。${d.getMonth() + 1}/${d.getDate()}（${DOW[d.getDay()]}）の授業から、また知らせます。`), b);
      return box;
    }
    const key = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const i = el("input"), b = el("button", "ghost", "止める"), l = el("label", "", "長い休みの間は止める（次に授業が始まる日）");
    i.type = "date"; i.min = key(1); i.max = key(120); b.type = "button";
    b.addEventListener("click", () => {
      if (!i.value || i.value < i.min || i.value > i.max) { msg.textContent = "明日から120日以内で、次に授業が始まる日を選んでください"; msg.className = "msg ng"; return i.focus(); }
      save(i.value);
    });
    const row = el("div", "nt-break-row"); row.append(i, b); l.append(row); box.append(l);
    return box;
  }

  // ベルのボタンから開く「締切の通知」のページ
  function renderNotify() {
    const box = $("tabNt");
    box.textContent = ""; ntSeen = ntState();
    const head = el("div", "set-head");
    const bk = el("button", "plain", "‹ もどる"); bk.type = "button";
    bk.addEventListener("click", () => setTab(lastTab));
    head.append(bk, el("h2", "", "通知"));
    box.append(head);
    if (srv && srv.fr && reqs.in.length) {
      const rc = el("div", "card grp-inv");
      rc.append(el("p", "", `友だち申請が ${reqs.in.length}件 届いています（${reqs.in.map((q) => (q.name || "名前なし") + "さん").join("・")}）。`));
      const go = el("button", "", "フレンドで確かめる"); go.type = "button";
      go.addEventListener("click", () => setTab("tabFr"));
      rc.append(go); box.append(rc);
    }
    const c = el("div", "card");
    box.append(c);
    if (!API) { c.append(el("p", "muted", "通知は準備中です。")); return; }
    if (!srv || !srv.nt) {
      c.append(el("h2", "", "締切が近づいたら知らせる"),
        el("p", "muted", "「明日締切」「あと3時間」などを知らせます。"));
      const b = el("button", "", "通知を始める"); b.type = "button";
      b.addEventListener("click", async () => { b.disabled = true; try { await startNotify(); renderNotify(); } catch (e) { b.disabled = false; oops(e); } });
      c.append(b);
      return;
    }
    const ios = /iPhone|iPad/.test(navigator.userAgent), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const p = srv.prefs || {};
    const opts = [["day1", "前日の21時"], ["h3", "3時間前"], ["h1", "1時間前"], ["morning", "毎朝8時にまとめて"],
      ["att", "授業が始まるころに出席"]];
    const msg = el("p", "msg");
    if (!can && ios && !standalone) {
      c.append(el("h2", "", "あと1歩"),
        el("p", "note", "iPhoneでは、Safariの共有ボタン →「ホーム画面に追加」で入れたMooletからだけ通知を受け取れます。ホーム画面のMooletを開いて、もう一度ベルを押してください。"));
    } else if (!can) {
      c.append(el("p", "note", "このブラウザは通知に対応していません。"));
    } else if (!srv.push || Notification.permission !== "granted" || pushHere === false) {
      c.append(el("h2", "", "あと1歩"), el("p", "muted", "通知を受け取るには、このスマホで許可が必要です。"));
      const b = el("button", "", "通知を許可する"); b.type = "button";
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          if (await Notification.requestPermission() !== "granted") throw new Error("通知が許可されませんでした。スマホの設定から許可できます。");
          const sub = await newPush(await navigator.serviceWorker.ready);
          if (!opts.some(([k]) => p[k]) && !(p.my || []).length) srv.prefs = Object.assign({}, p, { day1: true, h3: true });
          await call("PUT", "/me", { push: sub.toJSON(), prefs: srv.prefs });
          srv.push = pushHere = true; saveSrv(); store.set("pushEp", sub.endpoint); store.del("pushAsk"); lastSync = ""; srvSync(); drawBell();
          renderNotify();
        } catch (e) { msg.textContent = e.message; msg.className = "msg ng"; b.disabled = false; }
      });
      c.append(b);
    } else {
      c.append(el("h2", "", "いつ知らせるか"));
      const list = el("div", "nt-opts");
      opts.forEach(([k, label]) => {
        const l = el("label", "agree"), i = el("input"); i.type = "checkbox"; i.checked = !!p[k];
        i.addEventListener("change", async () => {
          srv.prefs = Object.assign({}, srv.prefs, { [k]: i.checked }, k === "att" && i.checked && backDay() ? { back: backDay() } : {}); saveSrv(); drawBell();
          try { await call("PUT", "/me", { prefs: srv.prefs }); lastSync = ""; srvSync(); if (k === "att") renderNotify(); }
          catch (e) {   // 保存できなかったら元にもどす（v0.9.52）
            i.checked = !i.checked; srv.prefs = Object.assign({}, srv.prefs, { [k]: i.checked }); saveSrv(); drawBell();
            msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng";
          }
        });
        l.append(i, " " + label); list.append(l);
        if (k === "att") {   // 対象の授業が何件あるか
          const DN = "日月火水木金土", tg = ttCourses().map((c) => [c, place(c)]).filter(([c, q]) => q && q.d >= 0 && q.p >= 1 && att[c.id] && att[c.id].url);
          list.append(el("p", "muted small nt-sub", tg.length
            ? `対象：${tg.length}件（${tg.map(([, q]) => DN[(q.d + 1) % 7] + q.p).join("・")}）`
            : "対象の授業がまだありません"));
          if (p.att) list.append(attBreak(msg));
        }
      });
      const t = el("button", "ghost", "試しに1通送る"); t.type = "button";
      t.addEventListener("click", async () => {
        try { await call("POST", "/test-push"); msg.textContent = "送りました。数秒で届きます。"; msg.className = "msg ok"; }
        catch (e) { msg.textContent = e.message; msg.className = "msg ng"; }
      });
      // サーバーを通さず、このスマホだけで通知を出す（設定の問題か、アプリの問題かを分ける）
      const local = el("button", "ghost", "このスマホで表示を試す"); local.type = "button";
      local.addEventListener("click", async () => {
        try {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification("Moolet（表示テスト）", { body: "これが見えれば、このスマホは通知を表示できます。", icon: "icon-m-192.png", tag: "moolet-local" });
          msg.textContent = "出しました。見えなければ、スマホの通知の設定を確かめてください。"; msg.className = "msg ok";
        } catch (e) { msg.textContent = "出せませんでした：" + e.message; msg.className = "msg ng"; }
      });
      const btns = el("div", "nt-btns"); btns.append(t, local);
      const diag = el("p", "muted small nt-diag", "受け取りの準備を確かめています…");
      if (srv.fr) {
        const fl = el("label", "agree"), fi = el("input"); fi.type = "checkbox"; fi.checked = p.freq !== false;
        fi.addEventListener("change", async () => {
          const was = srv.prefs; srv.prefs = Object.assign({}, srv.prefs, { freq: fi.checked }); saveSrv();
          try { await call("PUT", "/me", { prefs: srv.prefs }); }
          catch (e) { srv.prefs = was; saveSrv(); fi.checked = !fi.checked; msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng"; }
        });
        fl.append(fi, " 友だち申請が届いたとき"); list.append(fl);
      }
      // 相棒から届く：題名が相棒の名前になり、性格の口調でひとこと添える
      const vl = el("label", "agree"), vi = el("input"); vi.type = "checkbox"; vi.checked = p.voice !== false;
      vi.addEventListener("change", async () => {
        srv.prefs = Object.assign({}, srv.prefs, { voice: vi.checked }); saveSrv();
        try { await call("PUT", "/me", { prefs: srv.prefs }); }
        catch (e) { vi.checked = !vi.checked; srv.prefs = Object.assign({}, srv.prefs, { voice: vi.checked }); saveSrv(); msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng"; }
      });
      vl.append(vi, ` 相棒（${buddyName()}・${persona().name}）から届く`);
      if (!buddyOff()) list.append(vl);
      // 自分で決めた時刻（v0.9.55）：決めた時刻に、7日以内の締切を1通。自分で決めて知っている通知なら頼りすぎになりにくい（Nobbe 2024）
      {
        const box2 = el("div", "my-times"), save = async (arr, undo) => {
          srv.prefs = Object.assign({}, srv.prefs, { my: arr }); saveSrv();
          try { await call("PUT", "/me", { prefs: srv.prefs }); renderNotify(); }
          catch (e) { srv.prefs = Object.assign({}, srv.prefs, { my: undo }); saveSrv(); msg.textContent = "保存できませんでした：" + e.message; msg.className = "msg ng"; }
        };
        const cur = (p.my || []).slice(), hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
        box2.append(el("b", "my-h", "自分で決めた時刻にも知らせる"),
          el("p", "muted small", "決めた時刻に、7日以内の締切を知らせます。3つまで。"));
        const row = el("div", "chips");
        cur.forEach((m) => {
          const c = el("button", "chip my-chip", hm(m) + " ×"); c.type = "button"; c.setAttribute("aria-label", hm(m) + "をやめる");
          c.addEventListener("click", () => save(cur.filter((x) => x !== m), cur));
          row.append(c);
        });
        if (cur.length < 3) {
          const ti = el("input"); ti.type = "time"; ti.step = 600; ti.value = "21:00"; ti.setAttribute("aria-label", "知らせる時刻");
          const ad = el("button", "ghost", "追加"); ad.type = "button";
          ad.addEventListener("click", () => { const m = toMin(ti.value); if (ti.value && !cur.includes(m)) save(cur.concat(m).sort((x, y) => x - y), cur); });
          const f = el("div", "my-add"); f.append(ti, ad); row.append(f);
        }
        box2.append(row); list.append(box2);
      }
      if ("setAppBadge" in navigator) {
        const bl = el("label", "agree"), bi = el("input"); bi.type = "checkbox"; bi.checked = store.get("badge", true);
        bi.addEventListener("change", () => { store.set("badge", bi.checked); drawBadge(); });
        bl.append(bi, " アプリのアイコンに締切の数を出す"); list.append(bl);
      }
      const chk = el("details", "nt-check"); chk.append(el("summary", "", "通知が届かないとき"), btns, diag);
      c.append(list, chk);
      checkPush(diag);
    }
    c.append(msg);
    const stop = el("button", "plain danger rm", "通知をやめる"); stop.type = "button";
    stop.addEventListener("click", async () => {
      if (!confirm("通知をやめますか？\nスマホに通知が届かなくなり、選んだタイミングや自分で決めた時刻もリセットされます。課題の一覧はそのまま残ります。")) return;
      try {
        await call("PUT", "/me", { push: null, prefs: {}, dl: [], ntt: [] });
        try { const reg = await navigator.serviceWorker.getRegistration(); const s = reg && await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (e) {}
        srv.nt = false; srv.push = false; srv.prefs = {}; saveSrv();
        await dropSrvIfUnused(); lastSync = ""; drawBell(); renderNotify();
      } catch (e) { msg.textContent = e.message; msg.className = "msg ng"; }
    });
    box.append(stop);
  }
  // 通知の届け先を作る（許可はもう出ているとき）
  async function newPush(reg) {
    const { key } = await call("GET", "/vapid"), pad = "=".repeat((4 - key.length % 4) % 4), raw = atob((key + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (ch) => ch.charCodeAt(0)) });
  }
  // このスマホに通知が届く形になっているかを、開いたとき・戻ってきたとき・通知の画面を開いたときに確かめる（v0.9.140）。
  // 届け先が変わった・消えた・サーバーで無効になった（lost）ときは、作り直して送る。前は、届かなくなってもベルは「通知中」のままだった
  // 許可がないスマホ（データを引き継いだ直後など）では何もせず、ベルを「通知中」にしない
  let pushHere = null, pushTried = false, ntSeen = "";   // pushHere＝このスマホに届くか（null はまだ分からない）
  const perm = () => "Notification" in window ? Notification.permission : "";
  const canPush = () => "PushManager" in window && "serviceWorker" in navigator && perm() === "granted";
  // 通知の画面を開いている間に、許可や届け先が変わったら書き直す（スマホの設定で許可して戻ってきたときなど）
  const ntState = () => perm() + (pushHere === false ? "/届かない" : "");
  const freshNt = () => { if (!$("tabNt").hidden && ntSeen !== ntState()) renderNotify(); };
  const freshAsk = () => { if (data && !!pushAsk() !== !!$("tabHome").querySelector(".push-ask")) renderHome(); };   // ホームの「通知が届かない」の札（v0.9.141）
  async function keepPush(lost) {
    if (DEMO || !srv || !srv.nt || !srv.push) return;
    try {
      if (!canPush()) { pushHere = null; store.del("pushEp"); return; }   // 許可し直したら、届け先を必ず送り直す
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const was = store.get("pushEp", "");
      if (sub && lost && (!was || sub.endpoint === was)) { await sub.unsubscribe(); sub = null; }   // 送れないと分かった届け先は使い回さない（前に送った届け先が分からないときも）
      if (!sub) { pushHere = false; sub = await newPush(reg); }
      if (lost || sub.endpoint !== store.get("pushEp", "")) { pushHere = false; await call("PUT", "/me", { push: sub.toJSON() }); store.set("pushEp", sub.endpoint); }
      pushHere = true; store.del("pushAsk");
    } catch (e) { /* 電波がないときなど。次に開いたときにもう一度 */ }
    finally { drawBell(); freshNt(); freshAsk(); }
  }
  // 受け取りの準備：Service Worker の版と、通知の宛先がサーバーと同じか。違えば登録し直す
  async function checkPush(out) {
    const say = (t) => { if (out) out.textContent = t; };
    try {
      let reg = await navigator.serviceWorker.ready;
      try { await reg.update(); reg = await navigator.serviceWorker.getRegistration() || reg; } catch (e) { /* 電波がなければそのまま */ }
      const ver = await new Promise((res) => {
        const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data);
        (reg.active || navigator.serviceWorker.controller).postMessage("ver", [ch.port2]);
        setTimeout(() => res("古い版（通知を表示できない可能性）"), 1500);
      });
      await keepPush();   // 宛先がない・変わったときは、ここで作り直す。だめなら「あと1歩」の画面になる
      if (pushHere) say(`受け取りの準備：OK（部品 ${String(ver).replace("kym-app-", "")}）`);
    } catch (e) { say("受け取りの準備を確かめられませんでした：" + e.message); }
  }
  // ベルの見た目：通知が動いているときは塗る
  function drawBell() {
    $("btnNt").classList.toggle("on", notifyOn() && canPush() && pushHere !== false);
    // 友だち申請が届いていたら、ベルとフレンドのタブに赤い点
    const n = (srv && srv.fr && reqs.in.length) || 0;
    $("btnNt").classList.toggle("dot", !!n);
    $("btnNt").setAttribute("aria-label", n ? `締切の通知（友だち申請 ${n}件）` : "締切の通知");
    const ft = document.querySelector('#tabs button[data-tab="tabFr"]');
    if (ft) ft.classList.toggle("dot", !!n);
  }
  // 届いた申請を確かめる（開いたとき・戻ってきたとき）
  async function pollReqs() {
    if (!API || !srv || !srv.fr) return;
    try { reqs = await call("GET", "/friends/requests"); store.set("reqs", reqs); drawBell(); } catch (e) { /* 次の機会に */ }
  }

  // 使い方講座：項目ごとに開いて読む
  // v0.9.121 見れば分かることは書かない。残すのは、気づきにくい操作と、困ったときのこと
  const HELP = [
    ["ホーム画面に入れる", [
      "iPhone：Safariの「共有」→「ホーム画面に追加」→「追加」。",
      "Android：Chromeの右上の︙ →「ホーム画面に追加」。",
      "iPhoneの通知は、ホーム画面のMooletにだけ届きます。"]],
    ["知っておくと便利", [
      "画面のいちばん上で下に引っぱると、Moodleから読み直します。",
      "相棒を長押しすると、名前や性格を変えられます。",
      "「済」をまちがえたら、課題の画面のいちばん下「済にした課題」から戻せます。",
      "出席の回数は、アプリで「できた」と答えた数です。大学の記録ではありません。授業の画面の −・＋ で直せます。",
      "曜日が決まっていない授業は、空いたマスの「＋」から「集中講義として入れる」、土曜の授業は、設定の「時間割」で土曜の列を出すと入れられます。"]],
    ["フレンドとグループ", [
      "課題・締切・出席は、友だちにもグループの人にも見えません。",
      "「いま空き」は時間割から出しています。休講や休みの期間は分かりません。",
      "グループを作った人がリーダーです。メンバーの名前を押すと、外したり、リーダーを増やしたりできます。"]],
    ["困ったとき", [
      "通知が来ない：アプリを閉じて開き直し、ベル →「通知が届かないとき」で試してください。",
      "「更新できず」と出る：少し待って、画面を下に引っぱってください。",
      "「ローカルネットワーク」の確認が出る：大学のWi-Fiでは大学のMoodleが学内の住所に見えるためです。行き先は大学のMoodleだけなので「許可する」で大丈夫です。ブロックしたら、アドレスの左のアイコン →「権限」で戻せます。",
      "機種変更：設定 →「データの引き継ぎ」。",
      "やめたい：設定 → アカウント →「ログアウトしてデータを消す」。サーバーのデータも消えます。"]],
  ];
  function renderHelp() {
    const box = $("tabHelp");
    box.textContent = "";
    const head = el("div", "set-head");
    const bk = el("button", "plain", "‹ もどる"); bk.type = "button";
    bk.addEventListener("click", () => setTab("tabSet"));
    head.append(bk, el("h2", "", "使い方"));
    box.append(head);
    const again = el("button", "ghost", "画面を使って、もう一度教えてもらう"); again.type = "button";
    again.style.cssText = "margin:0 0 12px";
    again.addEventListener("click", () => startTour());
    box.append(again);
    const c = el("div", "card help-list");
    HELP.forEach(([title, lines], i) => {
      const d = el("details", "help-item");
      if (i === 0) d.open = true;
      d.append(el("summary", "", title));
      lines.forEach((t) => d.append(el("p", "", t)));
      c.append(d);
    });
    box.append(c);
  }
  function renderSettings() {
    const box = $("tabSet");
    box.textContent = "";
    const head = el("div", "set-head");
    const bk = el("button", "plain", "‹ もどる"); bk.type = "button";
    bk.addEventListener("click", () => setTab(lastTab));
    head.append(bk, el("h2", "", "設定"));
    box.append(head);
    const hc = el("div", "card help-card");
    hc.classList.add("fold");
    const hb = el("button", "fold-head"); hb.type = "button";
    hb.append(el("span", "", "使い方"), el("span", "fold-mark", "›"));
    hb.addEventListener("click", () => setTab("tabHelp"));
    const hh = el("h2"); hh.append(hb); hc.append(hh);
    box.append(hc);
    // 時限
    const per = el("div", "card");
    per.append(el("h2", "", "時間割"));
    // v0.9.136 土曜の列は、時間割の下からここへ。土曜に授業を置いた人には自動で出る
    const satL = el("label", "agree"), satI = el("input"); satI.type = "checkbox"; satI.checked = !!store.get("sat", false);
    satI.addEventListener("change", () => { store.set("sat", satI.checked); renderTT(); });
    satL.append(satI, " 土曜の列をいつも出す");
    // 長い休み（v0.9.141）：休み中かどうかと、次の授業の日
    const rsL = el("label", "agree"), rsI = el("input"), bd = backDay().split("-"); rsI.type = "checkbox"; rsI.checked = bd.length > 1;
    rsI.addEventListener("change", () => { rsI.checked = !!backDay(); openBreak(); });
    rsL.append(rsI, bd.length > 1 ? ` 休み中（授業は ${+bd[1]}/${+bd[2]} から）` : " 長い休みの間は、今日の授業を出さない");
    per.append(satL, rsL, el("p", "per-lab", "時限の時刻"));
    const tbl = el("table", "per-tbl");
    periods.forEach((p, i) => {
      const tr = el("tr");
      const mk = (j) => {
        const inp = el("input"); inp.type = "time"; inp.value = p[j];
        inp.setAttribute("aria-label", `${i + 1}限の${j ? "終わり" : "始まり"}`);
        inp.addEventListener("change", () => {
          const o = periods[i][1 - j];
          if (!inp.value || (o && (j ? inp.value <= o : inp.value >= o))) { inp.value = p[j]; cheer(inp.value ? "始まりは、終わりより前の時刻にしてね" : "時刻を入れてね", "worry"); return; }   // 消した・逆の時刻は元に戻す
          periods[i][j] = inp.value; store.set("periods", periods); srvSync();
        });
        const td = el("td"); td.append(inp); return td;
      };
      tr.append(el("td", "", `${i + 1}限`), mk(0), el("td", "", "〜"), mk(1));
      tbl.append(tr);
    });
    per.append(tbl);

    // v0.9.78 データの引き継ぎ（機種変更・ブラウザを変えるとき）。Moodle の合鍵は入れない（新しいスマホでログインし直す）
    {
      const xc = el("div", "card xfer-card");
      xc.append(el("h2", "", "データの引き継ぎ"),
        el("p", "muted", "時間割や出席の回数、相棒などを、新しいスマホに移せます。"));
      const withFr = el("label", "chk-line");
      const cb = el("input"); cb.type = "checkbox"; cb.checked = !!(srv && srv.id);
      withFr.append(cb, el("span", "", "フレンド・通知のつながりも入れる（ファイルは人に渡さないでください）"));
      if (srv && srv.id) xc.append(withFr);
      const row = el("div", "fr-row");
      const save = el("button", "", "書き出す"); save.type = "button";
      save.addEventListener("click", () => {
        if (cb.checked && srv) store.set("moved", 1);   // ログアウトのときに、新しいスマホで続けるかを聞く
        const blob = new Blob([JSON.stringify(exportData(cb.checked))], { type: "application/json" });
        const d = new Date(), name = `moolet-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
        const a = el("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        cheer(`「${name}」をダウンロードに保存したよ。新しいスマホに送って「読み込む」で戻せるよ`, "happy");
      });
      const load = el("button", "ghost", "読み込む"); load.type = "button";
      const fi = el("input"); fi.type = "file"; fi.accept = ".json,application/json,text/plain"; fi.hidden = true;
      load.addEventListener("click", () => fi.click());
      fi.addEventListener("change", async () => {
        const f = fi.files && fi.files[0]; fi.value = "";
        if (!f) return;
        try { await importData(JSON.parse(await f.text())); } catch (e) { cheer("読み込めなかったよ。Mooletで書き出したファイルか確かめてね", "worry"); }
      });
      row.append(save, load, fi);
      xc.append(row, el("p", "muted small", "新しいスマホでは、ログインしてから「読み込む」を押します。パスワードは含みません。"));
      box.append(xc);
      // v0.9.86 外観（ライト・ダーク）
      const th = el("div", "card theme-card");
      th.append(el("h2", "", "画面の明るさ"));
      const seg = el("div", "seg"), cur = store.get("theme", "auto");
      [["auto", "スマホに合わせる"], ["light", "ライト"], ["dark", "ダーク"]].forEach(([v, lab]) => {
        const b = el("button", "", lab); b.type = "button"; b.setAttribute("aria-pressed", String(cur === v));
        b.addEventListener("click", () => { store.set("theme", v); applyTheme(v); seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); });
        seg.append(b);
      });
      th.append(seg);
      box.insertBefore(th, xc);
      // v0.9.105 相棒とランキングの表示
      const bc = el("div", "card buddy-card");
      bc.append(el("h2", "", "相棒とランキング"));
      const sw = (lab, on, fn) => { const l = el("label", "agree"), i = el("input"); i.type = "checkbox"; i.checked = on; i.addEventListener("change", () => fn(i.checked)); l.append(i, " " + lab); bc.append(l); return i; };
      sw("相棒を表示する", !buddyOff(), (on) => { store.set("buddyOff", !on); applyBuddy(); drawTopBuddy(); syncRank(); srvSync(); buddyVoice(on);
        cheer(on ? "ただいま！またよろしくね" : "相棒を隠しました"); });
      const ri = sw("仲良しランキングに参加する", !rankOff(), (on) => { store.set("rankOff", !on); srvSync(); });
      const syncRank = () => { ri.disabled = buddyOff(); ri.checked = !rankOff(); };
      syncRank();
      bc.append(el("p", "muted small", "ランキングに参加しないと、友だちの画面にも自分は出ません。"));
      box.insertBefore(bc, xc);
    }

    // アカウント
    const acc = el("div", "card");
    acc.append(el("h2", "", "アカウント"),
      el("p", "muted", `${K.plain(auth.sitename) || auth.site} にログイン中`));
    const out2 = el("button", "plain danger rm", "ログアウトしてデータを消す");
    out2.type = "button";
    // keep＝サーバーのデータは残す。つながりごと書き出した人が、前のスマホでログアウトすると、新しいスマホのフレンドまで消えていた（v0.9.141）
    const bye = async (keep) => {
      if (keep ? !confirm("このスマホのデータを消します。元に戻せません。\n新しいスマホで「読み込む」は終わっていますか？") : !confirm("ログアウトしますか？\nこのスマホの課題・時間割・出席の記録・相棒の設定がすべて消えます。元に戻せません。\n（残したいときは、先に上の「データの引き継ぎ」→「書き出す」）" + (srv ? "\n通知とフレンドのデータもサーバーから消え、友だち全員とのつながりが切れます。" : ""))) return;
      if (srv) {
        if (!keep) try { await call("DELETE", "/me"); } catch (e) { if (srv) { cheer("サーバーのデータを消せなかったので、ログアウトを止めたよ。電波を確かめて、もう一度押してね", "worry"); return; } }
        try { const reg = await navigator.serviceWorker.getRegistration(); const s = reg && await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (e) {}
      }
      shut = true;
      Object.keys(localStorage).filter((k) => k.startsWith(PFX)).forEach((k) => localStorage.removeItem(k));
      if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
      location.reload();
    };
    out2.addEventListener("click", () => {
      if (!srv || !store.get("moved", 0)) return bye();
      openMenu("新しいスマホで続けますか？", "このスマホのデータは、どちらでも消えます", [["続ける（フレンドと通知は残す）", () => bye(true)], ["続けない（フレンドと通知も消す）", () => bye(), true]], null);
    });
    const ab = el("p", "small");
    [["privacy/", "プライバシーポリシー"], ["contact/", "問い合わせ"], ["#about", "このアプリについて"]].forEach(([h, t], i) => { const a = el("a", "", t); a.href = h; ab.append(i ? "・" : "", a); });
    acc.append(out2, el("p", "muted small", "個人が作った非公式アプリです。大学・Moodle社とは関係ありません。"), ab);
    const ver = el("p", "small", "Moolet Ver. " + APP_VERSION);
    const fs = friendSettings();
    box.append(per, ...(fs ? [fs] : []), acc, ver);
    foldCards(box);
  }

  // 設定のカードを、見出しだけの1行に畳む（押すと開く）。画面を1枚に収めるため
  function foldCards(box) {
    box.querySelectorAll(":scope > .card").forEach((card) => {
      const h = card.querySelector(":scope > h2");
      if (!h || h.querySelector("button")) return;   // 押すとすぐ開く行（使い方）はそのまま
      const body = el("div", "fold-body");
      [...card.children].filter((c) => c !== h).forEach((c) => body.append(c));
      const bt = el("button", "fold-head"); bt.type = "button";
      bt.append(el("span", "", h.textContent), el("span", "fold-mark", "›"));
      bt.setAttribute("aria-expanded", "false");
      body.hidden = true;
      bt.addEventListener("click", () => { body.hidden = !body.hidden; bt.setAttribute("aria-expanded", String(!body.hidden)); });
      h.textContent = ""; h.append(bt);
      card.classList.add("fold"); card.append(body);
    });
  }

  // v0.9.58 学内Wi-Fiでは大学のMoodleが学内の住所に見え、Chromeが「ローカルネットワーク」の許可を聞く。
  // まだ答えていない人には先に一言、ブロックした人には戻し方を出す（Chromeだけ。ほかのブラウザは null）
  async function lnaState() {
    for (const name of ["local-network-access", "local-network"]) {
      try { return (await navigator.permissions.query({ name })).state; } catch (e) { /* 対応していない */ }
    }
    return null;
  }
  const LNA_DENIED = "Moodleにつながらなかった。大学のWi-Fiなら、Chromeの「ローカルネットワーク」がブロックになっているかも。アドレスバー左のアイコン →「権限」で許可に戻せるよ";   // 「ブロック」と返すだけのブラウザもあるので言い切らない
  async function refresh() {
    if (termsOld() || loading) return;
    if (DEMO) { if (data) render(); setStatus("デモ中"); return; }
    loading = true;
    if (!data) blank();
    $("btnReload").disabled = true;
    $("btnReload").classList.add("spin");
    setStatus("更新中…");
    $("topBuddy").classList.add("loading");
    const lna = await lnaState();
    if (lna === "prompt" && !store.get("lnaHint") && store.get("tour", 0)) {   // はじめの案内と重なると読めないので、案内を見終えた次のときに
      store.set("lnaHint", 1);
      cheer("大学のWi-Fiだと「ローカルネットワーク」の確認が出ることがあるよ。大学のMoodleにつなぐだけだから「許可する」で大丈夫", "wink");
    }
    try {
      await loadData();
      render();
      checkAttendance();
    } catch (e) {
      if (e.code === "invalidtoken" || e.code === "accessexception") {
        store.del("auth"); auth = null; show("login");
        $("loginMsg").textContent = "ログインの期限が切れました。もう一度ログインしてください。";
        $("loginMsg").className = "msg ng";
      } else {
        setStatus(data ? `更新できず・${fetchedText().replace("いま更新しました", "さっき").replace("に更新", "")}のまま` : "更新できませんでした", true);
        const denied = navigator.onLine !== false && (await lnaState()) === "denied";
        cheer(navigator.onLine === false ? "電波がないみたい。つながったらもう一度" : denied ? LNA_DENIED : "Moodleにつながらなかった。少ししてもう一度", "worry", () => refresh(), "もう一度");
        if (data) { renderTasks(live(), Date.now() / 1000); renderHome(); }
      }
    } finally {
      loading = false;
      $("btnReload").disabled = false;
      $("btnReload").classList.remove("spin");
      $("topBuddy").classList.remove("loading");
      if (auth && !data) blank();
    }
  }
  const blank = () => ["tabHome", "tabTasks", "tabTT"].forEach((id) => $(id).replaceChildren(notYet()));

  /* ---------- 起動 ---------- */
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("loginMsg"), bad = siteProblem($("site").value);
    if (bad) { msg.textContent = bad; msg.className = "msg ng"; $("site").closest("details").open = true; $("site").focus(); return; }
    if (!$("user").value.trim()) { msg.textContent = "Moodleのユーザー名を入れてください。"; msg.className = "msg ng"; $("user").focus(); return; }
    if (!$("pass").value) { msg.textContent = "Moodleのパスワードを入れてください。"; msg.className = "msg ng"; $("pass").focus(); return; }
    const site = K.originOf($("site").value.trim());
    if (!site) { msg.textContent = "https:// から始まるURLを入れてください。"; msg.className = "msg ng"; return; }
    $("btnLogin").disabled = true;
    msg.textContent = "ログイン中…"; msg.className = "msg";
    try {
      await login(site, $("user").value.trim(), $("pass").value);
      if (window.PasswordCredential) try { navigator.credentials.store(new PasswordCredential({ id: $("user").value.trim(), password: $("pass").value })).catch(() => {}); } catch (e) { /* 保存できなくても続ける */ }
      $("pass").value = "";
      msg.textContent = "";
      show("app"); setTab("tabHome");
      await refresh();
    } catch (err) {
      msg.textContent = err.message + (err.idpw ? "（入れるのは、ふだん大学のMoodleに入るときのユーザー名とパスワードです）" : "");
      msg.className = "msg ng";
    }
    $("btnLogin").disabled = false;
  });
  $("btnReload").addEventListener("click", refresh);
  // 下に引っぱって更新：いちばん上で下へ70px以上引いて離すと更新。引いている間は相棒の札が案内する
  {
    let y0 = null, pulled = 0, st0 = "";
    const tb = $("topBuddy"), nm = () => tb.querySelector(".tb-name");
    const busy = () => curView !== "app" || document.querySelector(".sheet-back:not([hidden])");
    document.addEventListener("touchstart", (e) => {
      y0 = window.scrollY <= 0 && !busy() && e.touches.length === 1 && !e.target.closest(".sheet, input, textarea, select, #topBuddy") ? e.touches[0].clientY : null;
      pulled = 0;
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      pulled = e.touches[0].clientY - y0;
      if (pulled <= 0 || window.scrollY > 0) { if (tb.classList.contains("pulling")) { tb.classList.remove("pulling"); drawTopBuddy(); } return; }
      const lab = pulled > 70 ? "はなすと更新" : "引っぱって更新";
      tb.classList.add("pulling");
      tb.style.setProperty("--pull", Math.min(pulled, 110) / 110);
      if (tb.hidden) { if (!st0) st0 = $("status").textContent; $("status").textContent = lab; }   // 相棒を消している人には上の文字で
      else nm().textContent = lab;
    }, { passive: true });
    document.addEventListener("touchend", () => {
      if (y0 == null) return;
      const go = pulled > 70 && tb.classList.contains("pulling");
      y0 = null; tb.classList.remove("pulling"); tb.style.removeProperty("--pull");
      if (st0) { $("status").textContent = st0; st0 = ""; }
      drawTopBuddy();
      if (go) refresh();
    });
  }
  $("btnSet").addEventListener("click", () => setTab($("tabSet").hidden ? "tabSet" : lastTab));
  $("btnNt").addEventListener("click", () => setTab($("tabNt").hidden ? "tabNt" : lastTab));
  $("btnProf").addEventListener("click", () => setTab($("tabProf").hidden ? "tabProf" : lastTab));
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    tick();
    if (auth && (!data || Date.now() - data.fetchedAt > 10 * 60 * 1000)) refresh();
    pollReqs();
    keepPush().then(freshNt);
  });
  // 通知を押して開いたとき：目当ての画面へ
  const openFromNotice = (h) => { if (h === "fr" && data) setTab("tabFr"); };
  if (EMBED) {
    const root = document.documentElement; root.classList.add("embed");
    if (EMBED !== "home") root.classList.add("embed-solo", "embed-" + EMBED);
    document.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); }, true);   // 見本の課題のリンクは開かない
    setTimeout(() => {
      setTab({ tasks: "tabTasks", tt: "tabTT", group: "tabFr" }[EMBED] || "tabHome");
      if (EMBED === "group" && groups[0]) { grpTab = "free"; openGroup(groups[0]); }
      document.activeElement && document.activeElement.blur();
      const part = EMBED === "group" ? document.querySelector(".grp-sheet") : $("viewApp");
      const tell = () => window.parent.postMessage({ moolet: EMBED, h: Math.ceil(part.getBoundingClientRect().height) }, location.origin);
      tell(); if (window.ResizeObserver) new ResizeObserver(tell).observe(part);
    }, 0);
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.open) openFromNotice(e.data.open); });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || LOCAL)) {
    // 新しい版の部品に入れ替わったら、画面も読み直して古い画面を残さない（はじめて入れたときは読み直さない）
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      reloaded = true; location.reload();
    });
    navigator.serviceWorker.register("sw.js").then((reg) => {
      // アプリに戻ってきたときにも新しい版を確かめる
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }

  /* ---------- デモ ---------- */
  function demoData() {
    const now = new Date(), t0 = Math.floor(now / 1000), H = 3600, D = 86400;
    const site = "https://demo.invalid";
    const list = [
      ["データサイエンス演習", "月1限"], ["統計学Ⅱ", "月3限"], ["経営戦略論", "火2限"], ["英語コミュニケーションB", "水1限"],
      ["マーケティング論", "水4限"], ["情報処理応用", "木2限"], ["会計学基礎", "金3限"], ["ゼミナールⅡ", "金5限"],
      ["キャリアデザイン", ""],   // まだ置いていない授業
    ];
    const courses = list.map(([n, h], i) => ({ id: 9001 + i, name: n, url: site + "/course/" + (i + 1), cat: "demo", start: 0, end: 0, hint: h }));
    const tasks = [
      ["第10回 課題レポート", 0, 5 * H], ["小テスト 第9回", 1, 20 * H], ["リアクションペーパー", 2, 1 * D + 6 * H],
      ["期末レポート 構想メモ", 3, 2 * D + 3 * H], ["演習問題 5", 5, 3 * D + 10 * H], ["グループ発表資料", 4, 5 * D], ["中間テスト", 6, 8 * D],
      ["第9回 振り返りシート", 2, -(1 * D + 4 * H)],   // 期限切れ
    ];
    const events = tasks.map(([title, ci, dt], i) => ({ id: 80001 + i, title, due: t0 + dt, mod: /テスト/.test(title) ? "quiz" : "assign", url: site + "/mod/" + (/テスト/.test(title) ? "quiz" : "assign") + "/" + (i + 1),
      course: { id: courses[ci].id, name: courses[ci].name } }));
    const att = {};
    [0, 1, 3, 5].forEach((i) => { att[courses[i].id] = { url: site + "/mod/attendance/" + (i + 1), at: Date.now() }; });
    att[courses[4].id] = { url: null, at: Date.now(), past: "水 14:50", open: [{ id: "m1", title: "第10回 事後学修課題", url: site + "/mod/feedback/1" }] };
    return { auth: { site, token: "demo", userid: 1, sitename: "デモ大学" }, data: { events, courses, others: [], fetchedAt: Date.now() }, att };
  }
  let enterDemo = () => {};
  function setupDemo() {
    // 上に「デモ中」の帯。最初からやり直せる
    const bar = el("div", "demo-bar");
    bar.append(el("span", "", "デモ中（自分のデータとは別です）"));
    const again = el("button", "", "最初から"); again.type = "button";
    again.addEventListener("click", () => { sessionStorage.removeItem("moolet-demo"); location.href = location.pathname + "?demo"; });
    bar.append(again);
    if (!EMBED) document.body.prepend(bar);
    // ログイン画面に「デモのデータで入る」
    const go = el("button", "ghost demo-go", "デモのデータで入る"); go.type = "button";
    go.addEventListener("click", () => enterDemo());
    $("loginForm").after(go);
    // 「ログインせずにデモ」なので、同意とログインの画面はとばして、すぐ入る（v0.9.61）
    enterDemo = () => {
      const d = demoData();
      auth = d.auth; data = d.data; att = d.att;
      store.set("auth", auth); store.set("data", data); store.set("att", att); store.del("ttFix"); keepAuto();
      show("app"); setTab("tabHome"); render(); setStatus("デモ中");
    };
    // デモの中の Moodle へのリンクは開かない
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest('a[href^="https://demo.invalid"]');
      if (a) { e.preventDefault(); cheer("デモなので、ここではMoodleは開かないよ。本物ではMoodleの画面が開くよ"); }
    }, true);
    const lf = $("loginForm");
    lf.addEventListener("submit", (e) => { e.preventDefault(); e.stopImmediatePropagation(); $("loginMsg").textContent = "デモでは本物のログインはしません。下の「デモのデータで入る」を押してください。"; $("loginMsg").className = "msg ng"; }, true);
  }

  // 保存の永続化を頼む（v0.9.54）。WebKit はホーム画面のアプリかどうかなどで許可する。許されると容量が足りないときも消されにくい
  if (!DEMO && navigator.storage && navigator.storage.persist) navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
  function openApp() { show("app"); if (termsOld()) return; setTab("tabHome"); if (data) render(); refresh(); window.scrollTo(0, 0); }
  // はじめの確認
  $("agreeChk").addEventListener("change", () => { $("btnAgree").disabled = !$("agreeChk").checked; });
  $("btnAgree").addEventListener("click", () => { store.set("terms", TERMS_VER);
    if (location.hash !== "#fr") history.replaceState(null, "", location.pathname + (DEMO ? "?demo" : ""));   // #fr＝申請の通知から開いた人は、そのままフレンドへ
    if (auth) openApp(); else show("login"); });
  // ログイン画面に送り先を出す
  // 既定の大学のURLなら「大学のMoodle」、変えたら「入力されたURL」。おかしなURLは理由を出す（v0.9.53）
  function siteProblem(v) {
    v = v.trim();
    if (!v) return "MoodleのURLを入れてください。";
    let u; try { u = new URL(v); } catch (e) { return "URLの形になっていません。https:// から始まるMoodleのアドレスを入れてください（例：https://moodle.example.ac.jp）。"; }
    if (u.protocol !== "https:") return "https:// から始まるURLだけ使えます（パスワードを暗号化せずに送らないため）。";
    if (!u.hostname.includes(".")) return "アドレスが短すぎます。大学のMoodleのアドレスを確かめてください。";
    return "";
  }
  function drawDest() {
    const v = $("site").value, bad = siteProblem(v), d = $("dest");
    d.classList.toggle("ng", !!bad);
    if (bad) { d.textContent = bad; return; }
    const host = new URL(v.trim()).host, def = new URL($("site").defaultValue).host;
    d.textContent = "パスワードの送り先：" + host + (host === def ? "（大学のMoodle）だけ" : "（入力されたURL）だけ。大学のMoodleのアドレスか確かめてください");
  }
  $("site").addEventListener("input", drawDest);
  // パスワードの表示切替
  $("passEye").addEventListener("click", () => {
    const on = $("pass").type === "password";
    $("pass").type = on ? "text" : "password";
    $("passEye").textContent = on ? "隠す" : "表示";
    $("passEye").setAttribute("aria-pressed", String(on));
    $("passEye").setAttribute("aria-label", on ? "パスワードを隠す" : "パスワードを表示する");
  });

  // このアプリについて（#about）
  function route() {
    const ad = /^#add=(.+)$/.exec(location.hash), ac = ad && pickCode(ad[1]);
    if (ad) { addCode = ac; addGo = !!ac; history.replaceState(null, "", location.pathname + location.search); }
    if (location.hash === "#about") { show("about"); window.scrollTo(0, 0); return true; }
    if (location.hash === "#terms") { show("terms"); $("viewTerms").hidden = false; $("viewLogin").hidden = true; window.scrollTo(0, 0); return true; }
    return false;
  }
  window.addEventListener("hashchange", () => {
    if (route()) return;
    if (auth) { show("app"); render(); } else show("login");
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("a.back")) { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = ""); }
  });
  keepAuto();
  if (DEMO) setupDemo();
  drawDate();
  if (route()) { /* 説明を先に見せる */ }
  else if (auth) openApp();
  else if (DEMO) enterDemo();
  else show("login");
  /* v0.9.125 スマホの「戻る」：開いている画面を1つ閉じる → 設定などから元のタブ → ホーム → ホームで押したらアプリを出る
     開いている段の数だけ履歴を積む。「閉じる」などで閉じた分は、あとから履歴も戻してそろえる */
  if (!EMBED) {
    history.scrollRestoration = "manual";   // 戻ったときに画面の位置が飛ばないように
    const TOP = ["tabHome", "tabTasks", "tabTT", "tabFr"];
    const sheets = () => [...document.querySelectorAll(".sheet-back:not([data-closing])")];
    const shown = () => [...document.querySelectorAll("#viewApp > section")].find((s) => !s.hidden);
    const want = () => { const t = curView === "app" && shown(); return sheets().length + (t ? (TOP.includes(t.id) ? 0 : 1) + ((TOP.includes(t.id) ? t.id : lastTab) !== "tabHome" ? 1 : 0) : 0); };
    let at = (history.state && history.state.d) || 0, moving = false, tm = 0;
    const sync = () => {
      if (moving || location.hash) return;
      const w = want();
      while (at < w) history.pushState({ d: ++at }, "");
      if (at > w) { moving = true; history.go(w - at); setTimeout(() => { moving = false; }, 600); }
    };
    const later = () => { clearTimeout(tm); tm = setTimeout(sync, 60); };
    window.addEventListener("popstate", () => {
      if (location.hash) return;   // 説明のページへの移動
      const own = moving; moving = false;
      at = (history.state && history.state.d) || 0;
      if (!own && want() > at) {
        const s = sheets(), t = shown();
        if (s.length) closeSheet(s[s.length - 1]);
        else if (t && !TOP.includes(t.id)) { const b = t.querySelector(".set-head .plain"); b ? b.click() : setTab(lastTab); }
        else setTab("tabHome");
      }
      later();
    });
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true });
    document.querySelectorAll("#viewApp, #viewApp > section").forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ["hidden"] }));
    later();
  }
  window.__mooletOK = true;   // 起動できたしるし（index.html の「表示できませんでした」用）
})();
