// きょうの課題（スマホ版）
// サーバーを使わない Web アプリ。スマホのブラウザから大学の Moodle の
// モバイル用 Web サービス（公式アプリと同じ入り口）を直接呼ぶ。
// 保存するのはこの端末の localStorage だけ。パスワードは保存しない。
(function () {
  "use strict";
  const K = globalThis.KYM; // 拡張機能と共通の表示用の関数（lib.js）
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem("kym:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem("kym:" + k, JSON.stringify(v)); } catch (e) {} },
    del: (k) => localStorage.removeItem("kym:" + k),
  };
  const ATT_WORDS = /出席|出欠|点呼|受講(確認|登録|報告)|リアクション\s*ペーパー|コメント\s*シート|ミニッツ\s*ペーパー|attendance|roll\s*call|check-?in/i;

  let auth = store.get("auth", null);         // { site, token, userid, sitename }
  let data = store.get("data", null);         // { events, courses, others, fetchedAt }
  let tt = store.get("tt", {});               // 授業id → {d,p} | "none"
  let done = store.get("done", {});           // 課題id → 締切
  let att = store.get("att", {});             // 授業id → { url, at }
  let periods = store.get("periods", K.DEFAULTS.periods);
  let editing = false, picked = null, query = "";

  /* ---------- Moodle との通信 ---------- */
  function flat(obj, prefix, out) {
    Object.entries(obj).forEach(([k, v]) => {
      const key = prefix ? `${prefix}[${k}]` : k;
      if (v && typeof v === "object") flat(v, key, out);
      else out.append(key, v === true ? 1 : v === false ? 0 : v);
    });
    return out;
  }
  async function ws(fn, args = {}) {
    const body = flat(args, "", new URLSearchParams({ wstoken: auth.token, wsfunction: fn, moodlewsrestformat: "json" }));
    const res = await fetch(auth.site + "/webservice/rest/server.php", { method: "POST", body });
    const j = await res.json();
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
      const r = await fetch(site + "/lib/ajax/service-nologin.php?info=tool_mobile_get_public_config", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ index: 0, methodname: "tool_mobile_get_public_config", args: {} }]),
      });
      cfg = (await r.json())[0].data;
    } catch (e) { /* 古い Moodle などで取れなくても、ログインは試す */ }
    if (cfg && !cfg.enablemobilewebservice) throw new Error("この大学のMoodleは、スマホアプリ用の機能が止められているため使えません。");
    if (cfg && cfg.typeoflogin && cfg.typeoflogin !== 1) {
      throw new Error("この大学は大学独自のログイン画面（SSO）を使っているため、今は対応していません。");
    }
    const body = new URLSearchParams({ username: user, password: pass, service: "moodle_mobile_app" });
    const res = await fetch(site + "/login/token.php", { method: "POST", body });
    const j = await res.json();
    if (!j.token) throw new Error(j.error || "ログインできませんでした。");
    auth = { site, token: j.token };
    const info = await ws("core_webservice_get_site_info");
    auth.userid = info.userid;
    auth.sitename = info.sitename;
    store.set("auth", auth);
  }

  async function loadData() {
    const now = Math.floor(Date.now() / 1000);
    const [ev, all, up] = await Promise.allSettled([
      ws("core_calendar_get_action_events_by_timesort", { timesortfrom: now, limitnum: 50 }),
      ws("core_course_get_enrolled_courses_by_timeline_classification", { classification: "all", limit: 0, offset: 0, sort: "fullname" }),
      ws("core_calendar_get_calendar_upcoming_view", { courseid: 1, categoryid: 0 }),
    ]);
    if (ev.status !== "fulfilled") throw ev.reason;
    const rawEv = (ev.value.events || []).filter((e) => e.timesort > now);
    const allCourses = all.status === "fulfilled" ? all.value.courses || [] : [];

    const events = rawEv.map((e) => ({
      id: e.id, title: e.activityname || e.name, due: e.timesort,
      url: e.url || (e.action && e.action.url) || auth.site + "/my/",
      course: e.course ? { id: e.course.id, name: e.course.fullname } : null,
    }));
    // タイムラインに出ない締切（カレンダーにだけ出るもの）を足す
    if (up.status === "fulfilled") {
      const have = new Set(events.map((e) => e.id));
      const haveKey = new Set(events.map((e) => (e.course && e.course.id) + ":" + e.title));
      (up.value.events || []).forEach((e) => {
        const due = e.timesort || e.timestart;
        const title = e.activityname || e.name;
        if (!e.modulename || have.has(e.id) || !(due > now) || !/due|close|expectcompletionon/.test(e.eventtype || "")) return;
        if (haveKey.has((e.course && e.course.id) + ":" + title)) return;
        events.push({ id: e.id, title, due, extra: true, url: e.url || auth.site + "/calendar/view.php?view=upcoming",
          course: e.course ? { id: e.course.id, name: e.course.fullname } : null });
      });
    }
    events.sort((a, b) => a.due - b.due);

    // 今学期 = 締切のある授業と同じカテゴリ。ほかは検索して置ける
    const cats = new Set(rawEv.map((e) => e.course && e.course.coursecategory).filter(Boolean));
    if (!cats.size) allCourses.filter((c) => !c.hidden && c.enddate * 1000 > Date.now()).slice(0, 1).forEach((c) => cats.add(c.coursecategory));
    const courses = [], others = [];
    allCourses.forEach((c) => {
      const x = { id: c.id, name: c.fullname, url: c.viewurl, cat: c.coursecategory || "", end: c.enddate || 0,
        hint: [c.shortname, c.idnumber, (c.summary || "").replace(/<[^>]*>/g, " ")].join(" ") };
      (cats.has(c.coursecategory) ? courses : others).push(x);
    });
    others.sort((a, b) => (b.end || 9e9) - (a.end || 9e9));
    data = { events, courses, others, fetchedAt: Date.now() };
    store.set("data", data);
  }

  async function checkAttendance() {
    const DAY = 86400000;
    let changed = false;
    for (const c of ttCourses().filter((x) => place(x))) {
      if (att[c.id] && Date.now() - att[c.id].at < DAY) continue;
      try {
        const sections = await ws("core_course_get_contents", { courseid: c.id, options: [{ name: "excludecontents", value: true }] });
        let url = null;
        const mods = sections.flatMap((s) => s.modules || []).filter((m) => m.uservisible !== false && m.url);
        const hit = mods.find((m) => m.modname === "attendance") ||
          mods.filter((m) => ATT_WORDS.test(m.name)).pop();
        if (hit) url = hit.url;
        att[c.id] = { url, at: Date.now() };
        changed = true;
      } catch (e) { /* 次の機会に */ }
    }
    if (changed) { store.set("att", att); renderTT(); }
  }

  /* ---------- 画面 ---------- */
  function show(view) {
    $("viewAbout").hidden = view !== "about";
    $("viewLogin").hidden = view !== "login";
    $("viewApp").hidden = view !== "app";
    $("tabs").hidden = view !== "app";
    $("btnReload").hidden = view !== "app";
  }
  function setTab(id) {
    ["tabTasks", "tabTT", "tabSet"].forEach((t) => { $(t).hidden = t !== id; });
    document.querySelectorAll("#tabs button").forEach((b) => {
      if (b.dataset.tab === id) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (id === "tabTT") renderTT();
  }

  const live = () => (data ? data.events.filter((e) => !done[e.id] && e.due > Date.now() / 1000) : []);

  function render() {
    if (!data) return;
    const now = Date.now() / 1000, ev = live();
    const n48 = ev.filter((e) => e.due - now < 48 * 3600).length;
    $("summary").textContent = ev.length ? `48時間以内 ${n48}件 ・ ぜんぶで ${ev.length}件` : "今出せる課題はありません";
    renderTasks(ev, now);
    renderTT();
    renderSettings();
  }

  function dot(id) { const d = el("span", "dot"); d.style.background = K.courseColor(id); return d; }
  function doneBtn(e) {
    const b = el("button", "done", "済");
    b.type = "button";
    b.setAttribute("aria-label", e.title + " を済にする");
    b.addEventListener("click", () => {
      done[e.id] = e.due;
      Object.keys(done).forEach((k) => { if (done[k] < Date.now() / 1000 - 7 * 86400) delete done[k]; });
      store.set("done", done);
      render();
    });
    return b;
  }

  function renderTasks(ev, now) {
    const box = $("tabTasks");
    box.textContent = "";
    const head = el("div", "head");
    head.append(el("h2", "", "まだ出せる課題"));
    const doneN = data.events.filter((e) => done[e.id] && e.due > now).length;
    if (doneN) {
      const u = el("button", "ghost", `済の${doneN}件を戻す`);
      u.type = "button";
      u.addEventListener("click", () => { data.events.forEach((e) => delete done[e.id]); store.set("done", done); render(); });
      head.append(u);
    }
    box.append(head);
    if (!ev.length) { box.append(el("p", "muted", "今出せる課題はありません。")); return; }
    const f = ev[0], fl = f.due - now;
    const hero = el("a", "hero " + K.urgency(fl));
    hero.href = f.url; hero.target = "_blank"; hero.rel = "noopener";
    hero.append(el("div", "lab", "いちばん近い締切"), el("div", "left", K.leftText(fl)), el("div", "ttl", f.title));
    const meta = el("div", "lab");
    if (f.course) meta.append(dot(f.course.id), f.course.name + " ・ ");
    meta.append(K.fmtDue(f.due) + " まで");
    hero.append(meta);
    box.append(hero);
    const hd = doneBtn(f); hd.textContent = "済にする"; hd.style.marginBottom = "12px";
    box.append(hd);
    ev.slice(1).forEach((e) => {
      const row = el("div", "row");
      const a = el("a");
      a.href = e.url; a.target = "_blank"; a.rel = "noopener";
      const t = el("span", "t", e.title);
      if (e.extra) t.append(el("span", "tag", "タイムライン外"));
      const c = el("span", "c");
      if (e.course) c.append(dot(e.course.id), e.course.name + " ・ ");
      c.append(K.fmtDue(e.due));
      a.append(t, c);
      row.append(a, el("span", "pill " + K.urgency(e.due - now), K.leftText(e.due - now)), doneBtn(e));
      box.append(row);
    });
  }

  function place(c) { const s = tt[c.id]; if (s === "none") return null; return s || K.detectSlot(c); }
  function ttCourses() {
    if (!data) return [];
    return data.courses.concat((data.others || []).filter((c) => tt[c.id] && tt[c.id] !== "none"));
  }
  function saveTT() { store.set("tt", tt); }

  function chip(c, onPick) {
    const b = el("button", "chip");
    b.type = "button";
    b.setAttribute("aria-pressed", String(picked === c.id));
    b.append(K.shortName(c.name));
    if (c.cat !== undefined && onPick === "search" && c.cat) b.append(el("small", "", c.cat));
    b.addEventListener("click", () => { editing = true; picked = picked === c.id ? null : c.id; renderTT(); });
    return b;
  }

  function renderTT() {
    const box = $("tabTT");
    if (!data) return;
    box.textContent = "";
    const now = new Date(), today = now.getDay(), pNow = K.periodNow(periods, now);
    const tasks = {};
    live().forEach((e) => { if (e.course) tasks[e.course.id] = (tasks[e.course.id] || 0) + 1; });
    const cell = {}, used = new Set();
    ttCourses().forEach((c) => { const p = place(c); if (p && p.d >= 0 && p.p >= 1) { cell[p.d + "-" + p.p] = c; used.add(c.id); } });
    const unplaced = data.courses.filter((c) => !used.has(c.id));
    const days = Object.keys(cell).some((k) => k.startsWith("5-")) ? 6 : 5;
    const maxP = Math.max(5, ...Object.keys(cell).map((k) => +k.split("-")[1]));

    const head = el("div", "head");
    head.append(el("h2", "", "今学期の時間割"));
    const eb = el("button", "ghost", editing ? "編集を終える" : "編集");
    eb.type = "button";
    eb.addEventListener("click", () => { editing = !editing; picked = null; renderTT(); });
    head.append(eb);
    box.append(head);

    if (editing || (!used.size && unplaced.length)) {
      box.append(el("p", "help", picked ? "置きたいマスを押してください。" :
        used.size ? "授業を押してから、置きたいマスを押します。置いた授業を押すと外せます。"
          : "曜日と時限はMoodleから分からなかったので、最初に1回だけ置いてください。"));
      if (unplaced.length) {
        const chips = el("div", "chips");
        unplaced.forEach((c) => chips.append(chip(c)));
        box.append(chips);
      }
      // ゼミ・通年など
      const lab = el("label", "", "ほかの授業を探す（ゼミ・通年など）");
      const inp = el("input");
      inp.type = "search"; inp.placeholder = "授業名やカテゴリで検索"; inp.value = query;
      lab.append(inp);
      const res = el("div", "chips");
      const shown = new Set(ttCourses().map((c) => c.id));
      const draw = () => {
        res.textContent = "";
        const q = query.trim().toLowerCase();
        if (!q) return;
        const hits = (data.others || []).filter((c) => !shown.has(c.id) && (c.name + " " + c.cat).toLowerCase().includes(q)).slice(0, 12);
        if (!hits.length) res.append(el("span", "help", "見つかりませんでした。"));
        hits.forEach((c) => res.append(chip(c, "search")));
      };
      inp.addEventListener("input", () => { query = inp.value; draw(); });
      draw();
      box.append(lab, res);
    }

    const wrap = el("div", "grid-wrap"), t = el("table", "grid");
    const hr = el("tr");
    hr.append(el("th", "per", ""));
    for (let d = 0; d < days; d++) hr.append(el("th", d + 1 === today ? "today" : "", K.DAYS[d]));
    t.append(hr);
    for (let p = 1; p <= maxP; p++) {
      const tr = el("tr"), ph = el("th", "per", p + "限");
      tr.append(ph);
      for (let d = 0; d < days; d++) {
        const td = el("td", d + 1 === today && p === pNow ? "now" : "");
        const c = cell[d + "-" + p];
        if (c) {
          const inner = editing ? el("button", "cls") : el("a", "cls");
          if (editing) {
            inner.type = "button";
            inner.addEventListener("click", () => { tt[c.id] = "none"; saveTT(); renderTT(); });
          } else { inner.href = c.url; inner.target = "_blank"; inner.rel = "noopener"; }
          inner.append(el("span", "", K.shortName(c.name)));
          const foot = el("span", "foot");
          if (tasks[c.id]) foot.append(el("span", "badge", "課題" + tasks[c.id]));
          if (!editing && att[c.id] && att[c.id].url) {
            const a = el("a", "att", "出席");
            a.href = att[c.id].url; a.target = "_blank"; a.rel = "noopener";
            a.addEventListener("click", (e) => e.stopPropagation());
            foot.append(a);
          }
          inner.append(foot);
          td.append(inner);
        } else if (editing && picked) {
          const s = el("button", "slot", "ここに置く");
          s.type = "button";
          s.addEventListener("click", () => {
            Object.keys(tt).forEach((id) => { const v = tt[id]; if (v && v.d === d && v.p === p) tt[id] = "none"; });
            tt[picked] = { d, p }; picked = null; saveTT(); renderTT(); checkAttendance();
          });
          td.append(s);
        }
        tr.append(td);
      }
      t.append(tr);
    }
    wrap.append(t);
    box.append(wrap);
  }

  function renderSettings() {
    const box = $("tabSet");
    box.textContent = "";
    // スマホに通知（カレンダー登録）
    const cal = el("div", "card");
    cal.append(el("h2", "", "締切をスマホのカレンダーに入れる"),
      el("p", "muted", "1回登録すると、Moodleの締切がスマホのカレンダーに自動で入ります。カレンダーの通知（例：1日前）を設定すれば、アプリを開いていなくても届きます。"));
    const b = el("button", "", "登録用のURLを作る");
    b.type = "button";
    const out = el("div", "stack");
    b.addEventListener("click", async () => {
      b.disabled = true;
      out.textContent = "";
      try {
        const r = await ws("core_calendar_get_calendar_export_token");
        const url = `${auth.site}/calendar/export_execute.php?userid=${auth.userid}&authtoken=${r.token}&preset_what=all&preset_time=recentupcoming`;
        const webcal = url.replace(/^https?:/, "webcal:");
        const a1 = el("a", "", "iPhone：ここを押してカレンダーに登録");
        a1.href = webcal;
        const a2 = el("a", "", "Android・Google：ここを押してGoogleカレンダーに追加");
        a2.href = "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal);
        a2.target = "_blank"; a2.rel = "noopener";
        out.append(a1, a2, el("p", "muted", "このURLを知っている人は締切を見られます。人に送らないでください。Googleカレンダーへの反映には数時間かかることがあります。"));
      } catch (e) {
        out.append(el("p", "msg ng", "作れませんでした：" + e.message));
      }
      b.disabled = false;
    });
    cal.append(b, out);

    // 時限
    const per = el("div", "card");
    per.append(el("h2", "", "時限の時刻"), el("p", "muted", "時間割で「いま」の授業を目立たせるのに使います。"));
    const tbl = el("table", "per-tbl");
    periods.forEach((p, i) => {
      const tr = el("tr");
      const mk = (j) => {
        const inp = el("input"); inp.type = "time"; inp.value = p[j];
        inp.setAttribute("aria-label", `${i + 1}限の${j ? "終わり" : "始まり"}`);
        inp.addEventListener("change", () => { periods[i][j] = inp.value; store.set("periods", periods); });
        const td = el("td"); td.append(inp); return td;
      };
      tr.append(el("td", "", `${i + 1}限`), mk(0), el("td", "", "〜"), mk(1));
      tbl.append(tr);
    });
    per.append(tbl);

    // アカウント
    const acc = el("div", "card");
    acc.append(el("h2", "", "アカウント"),
      el("p", "muted", `${auth.sitename || auth.site} にログイン中。データはこのスマホの中にだけ保存し、作者を含め誰にも送りません。`));
    const out2 = el("button", "ghost", "ログアウトしてデータを消す");
    out2.type = "button";
    out2.addEventListener("click", () => {
      if (!confirm("ログアウトして、このスマホに保存した課題・時間割を消しますか？")) return;
      Object.keys(localStorage).filter((k) => k.startsWith("kym:")).forEach((k) => localStorage.removeItem(k));
      location.reload();
    });
    const ab = el("a", "", "このアプリについて・プライバシー・不具合の報告");
    ab.href = "#about";
    acc.append(out2, el("p", "muted small", "個人が作った非公式アプリです。大学・Moodle社とは関係ありません。"), ab);
    box.append(cal, per, acc);
  }

  async function refresh() {
    $("btnReload").disabled = true;
    $("summary").textContent = "読み込み中…";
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
        $("summary").textContent = "読み込めませんでした（通信を確かめて「更新」を押してください）" + (data ? "。前回の内容を表示しています" : "");
        if (data) { renderTasks(live(), Date.now() / 1000); }
      }
    }
    $("btnReload").disabled = false;
  }

  /* ---------- 起動 ---------- */
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const site = K.originOf($("site").value.trim());
    const msg = $("loginMsg");
    if (!site) { msg.textContent = "https:// から始まるURLを入れてください。"; msg.className = "msg ng"; return; }
    $("btnLogin").disabled = true;
    msg.textContent = "ログイン中…"; msg.className = "msg";
    try {
      await login(site, $("user").value.trim(), $("pass").value);
      $("pass").value = "";
      msg.textContent = "";
      show("app"); setTab("tabTasks");
      await refresh();
    } catch (err) {
      msg.textContent = err.message === "Failed to fetch" ? "Moodleにつながりませんでした。URLと通信を確かめてください。" : err.message;
      msg.className = "msg ng";
    }
    $("btnLogin").disabled = false;
  });
  $("btnReload").addEventListener("click", refresh);
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && auth && (!data || Date.now() - data.fetchedAt > 10 * 60 * 1000)) refresh();
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // このアプリについて（#about）
  function route() {
    if (location.hash === "#about") { show("about"); window.scrollTo(0, 0); return true; }
    return false;
  }
  window.addEventListener("hashchange", () => {
    if (route()) return;
    if (auth) { show("app"); render(); } else show("login");
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("a.back")) { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = ""); }
  });
  if (route()) { /* 説明を先に見せる */ }
  else if (auth) { show("app"); setTab("tabTasks"); if (data) render(); refresh(); }
  else show("login");
})();
