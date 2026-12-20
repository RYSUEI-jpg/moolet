// Moolet: 共通の処理（コンテンツスクリプト・バックグラウンド・ポップアップ・設定画面で使う）
(function (g) {
  const MSU = "https://moodle.miyasankei-u.ac.jp";
  // 時限の時刻は設定画面で変えられる。初期値は仮。
  const DEFAULTS = {
    site: MSU,
    periods: [
      ["09:00", "10:30"], ["10:40", "12:10"], ["13:10", "14:40"],
      ["14:50", "16:20"], ["16:30", "18:00"],   // 6限はない
    ],
    notify: false,
    notifyHours: 24,
    theme: "auto",
    size: "normal",
    collapsed: false,
  };
  const DOW = ["日", "月", "火", "水", "木", "金", "土"];
  const DAYS = ["月", "火", "水", "木", "金", "土"];
  const PALETTE = ["#2a4fb8", "#0f7a6c", "#8a3fb0", "#b3541e", "#2f6b2f", "#a0306a", "#1d6fa3", "#6b5a12", "#5a4fcf", "#b02a37"];
  const pad = (n) => String(n).padStart(2, "0");

  async function getSettings() {
    try {
      const r = await chrome.storage.local.get("settings");
      return Object.assign({}, DEFAULTS, r.settings || {});
    } catch (e) {
      return Object.assign({}, DEFAULTS);
    }
  }
  async function setSettings(patch) {
    const s = Object.assign(await getSettings(), patch);
    await chrome.storage.local.set({ settings: s });
    return s;
  }

  function originOf(url) {
    try {
      const u = new URL(url);
      return u.protocol === "https:" ? u.origin : null;
    } catch (e) {
      return null;
    }
  }

  // ログイン中なら、ダッシュボードのHTMLからセッションキーを取り出す
  async function fetchSesskey(site) {
    const res = await fetch(site + "/my/", { credentials: "include" });
    if (!res.ok || /\/login\//.test(res.url)) return null;
    const m = /"sesskey":"([A-Za-z0-9]+)"/.exec(await res.text());
    return m ? m[1] : null;
  }

  async function call(site, key, method, args) {
    const res = await fetch(
      `${site}/lib/ajax/service.php?sesskey=${encodeURIComponent(key)}&info=${method}`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ index: 0, methodname: method, args }]),
      }
    );
    const json = await res.json();
    if (!Array.isArray(json) || !json[0] || json[0].error) throw new Error(method);
    return json[0].data;
  }

  const stripHtml = (h) => (h || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 600);

  // 「済」にした課題（id → 締切）。本人のパソコンにだけ保存する
  async function getDone() {
    try { return (await chrome.storage.local.get("done")).done || {}; } catch (e) { return {}; }
  }
  async function setDone(id, due, on) {
    const done = await getDone();
    const now = Date.now() / 1000;
    Object.keys(done).forEach((k) => { if (done[k] < now - 7 * 86400) delete done[k]; });
    if (on) done[id] = due; else delete done[id];
    await chrome.storage.local.set({ done });
    return done;
  }
  const notDone = (events, done) => events.filter((e) => !done[e.id]);

  // スマホのカレンダーに登録するためのURL（Moodleの「カレンダーをエクスポート」と同じもの）を作る。
  // 画面のある場所（設定画面）からだけ呼ぶ。DOMParser を使うため。
  async function getCalendarUrl(site) {
    const page = await fetch(site + "/calendar/export.php", { credentials: "include" });
    if (!page.ok || /\/login\//.test(page.url)) throw new Error("login");
    const doc = new DOMParser().parseFromString(await page.text(), "text/html");
    const form = [...doc.querySelectorAll("form")].find((f) => f.querySelector('[name="generateurl"]'));
    if (!form) throw new Error("noexport");
    const body = new URLSearchParams();
    form.querySelectorAll("input[type=hidden]").forEach((i) => body.append(i.name, i.value));
    const pick = (name, want) => {
      const r = [...form.querySelectorAll(`input[type=radio][name="${name}"]`)].map((x) => x.value);
      if (r.length) body.set(name, r.includes(want) ? want : r[0]);
    };
    pick("events[exportevents]", "all");
    pick("period[timeperiod]", "recentupcoming");
    body.set("generateurl", form.querySelector('[name="generateurl"]').value || "1");
    const action = new URL(form.getAttribute("action") || "export.php", site + "/calendar/").href;
    const res = await fetch(action, { method: "POST", credentials: "include", body });
    const html = await res.text();
    const m = /https?:\/\/[^"'<>\s]*export_execute\.php\?[^"'<>\s]+/.exec(html);
    if (!m) throw new Error("nourl");
    return m[0].replace(/&amp;/g, "&");
  }

  // 締切と今学期の授業をまとめて読む
  async function loadData(site, key) {
    if (!key) throw new Error("nokey");
    const now = Math.floor(Date.now() / 1000);
    const [ev, rc, all] = await Promise.allSettled([
      call(site, key, "core_calendar_get_action_events_by_timesort", { timesortfrom: now, limitnum: 50 }),
      call(site, key, "core_course_get_recent_courses", { limit: 10 }),
      call(site, key, "core_course_get_enrolled_courses_by_timeline_classification", {
        classification: "all", limit: 0, offset: 0, sort: "fullname",
      }),
    ]);
    if (ev.status !== "fulfilled" && all.status !== "fulfilled") throw new Error("load");

    const rawEv = (ev.status === "fulfilled" ? ev.value.events || [] : [])
      .filter((e) => e.timesort > now)
      .sort((a, b) => a.timesort - b.timesort);
    const recent = rc.status === "fulfilled" ? rc.value || [] : [];
    const allCourses = all.status === "fulfilled" ? all.value.courses || [] : [];

    // 今学期 = 締切のある授業と同じカテゴリ（例: 2026後期講義）
    const cats = new Set(rawEv.map((e) => e.course && e.course.coursecategory).filter(Boolean));
    if (!cats.size) recent.slice(0, 3).forEach((c) => cats.add(c.coursecategory));
    const seen = new Set();
    const courses = [];
    [...allCourses, ...recent].forEach((c) => {
      if (!c || seen.has(c.id) || !cats.has(c.coursecategory)) return;
      seen.add(c.id);
      courses.push({
        id: c.id,
        name: c.fullname,
        url: c.viewurl,
        hint: [c.shortname, c.idnumber, stripHtml(c.summary)].join(" "),
      });
    });

    // 今学期のカテゴリ以外の授業（ゼミ・通年など）。時間割の編集で検索して置けるようにする
    const others = [];
    allCourses.forEach((c) => {
      if (!c || seen.has(c.id)) return;
      seen.add(c.id);
      others.push({ id: c.id, name: c.fullname, url: c.viewurl, cat: c.coursecategory || "", end: c.enddate || 0 });
    });
    others.sort((a, b) => (b.end || 9e9) - (a.end || 9e9));

    const events = rawEv.map((e) => ({
      id: e.id,
      title: e.activityname || e.name,
      due: e.timesort,
      url: e.url || (e.action && e.action.url) || site + "/my/",
      course: e.course ? { id: e.course.id, name: e.course.fullname } : null,
    }));

    // タイムラインに出ない締切を補う（活動が action を返さないとタイムラインに載らないため）
    try {
      const up = await call(site, key, "core_calendar_get_calendar_upcoming_view", { courseid: 1, categoryid: 0 });
      const have = new Set(events.map((e) => e.id));
      const haveKey = new Set(events.map((e) => (e.course && e.course.id) + ":" + e.title));
      (up.events || []).forEach((e) => {
        if (!e.modulename || have.has(e.id) || !/due|close|expectcompletionon/.test(e.eventtype || "")) return;
        const due = e.timesort || e.timestart;
        if (!(due > now)) return;
        const title = e.activityname || e.name;
        if (haveKey.has((e.course && e.course.id) + ":" + title)) return;
        events.push({
          id: e.id, title, due, extra: true,
          url: e.url || site + "/calendar/view.php?view=upcoming",
          course: e.course ? { id: e.course.id, name: e.course.fullname } : null,
        });
      });
      events.sort((a, b) => a.due - b.due);
    } catch (_) { /* 取れなくてもタイムラインの分は出す */ }
    return { events, courses, others, fetchedAt: Date.now() };
  }

  // 授業名などに「金曜2限」「木3」のような書き方があれば、曜日と時限を読み取る
  const Z2H = (s) => (s || "").replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));
  function detectSlot(course) {
    const text = Z2H(course.name + " " + (course.hint || ""));
    let m = /(?<![0-9年])([月火水木金土])(?:曜日?)?\s*([1-5])\s*(?:限|時限)/.exec(text);
    if (!m) m = /(?<![0-9])([月火水木金土])([1-5])(?![0-9日])/.exec(Z2H(course.hint || "").slice(0, 80));
    return m ? { d: DAYS.indexOf(m[1]), p: +m[2] } : null;
  }

  const courseColor = (id) => PALETTE[Math.abs(Number(id) || 0) % PALETTE.length];

  // 残りは1つの単位で：1時間未満は分、48時間未満は時間、それ以上は日（v0.9.53、表記ゆれをなくした）
  function leftText(sec) {
    const h = Math.floor(sec / 3600);
    if (h < 1) return "あと" + Math.max(1, Math.floor(sec / 60)) + "分";
    if (h < 48) return "あと" + h + "時間";
    return "あと" + Math.floor(h / 24) + "日";
  }
  function agoText(sec) {
    const h = Math.floor(sec / 3600);
    if (h < 1) return Math.max(1, Math.floor(sec / 60)) + "分前";
    if (h < 48) return h + "時間前";
    return Math.floor(h / 24) + "日前";
  }
  const urgency = (sec) => (sec < 48 * 3600 ? "urgent" : sec < 7 * 86400 ? "soon" : "calm");
  function fmtDue(sec) {
    const d = new Date(sec * 1000);
    return `${d.getMonth() + 1}/${d.getDate()}（${DOW[d.getDay()]}）${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  // 今が何限か（1から）。授業時間外は0
  function periodNow(periods, date) {
    const mins = date.getHours() * 60 + date.getMinutes();
    const toMin = (hm) => {
      const [h, m] = String(hm || "").split(":").map(Number);
      return h * 60 + m;
    };
    for (let i = 0; i < periods.length; i++) {
      const [s, e] = periods[i] || [];
      if (s && e && mins >= toMin(s) && mins < toMin(e)) return i + 1;
    }
    return 0;
  }
  const shortName = (name) => name.replace(/[（(][^）)]*[）)]/g, "").replace(/／.*$/, "").trim() || name;

  g.KYM = {
    MSU, DEFAULTS, DOW, DAYS, getSettings, setSettings, originOf, fetchSesskey, loadData, getCalendarUrl, getDone, setDone, notDone,
    detectSlot, courseColor, leftText, agoText, urgency, fmtDue, periodNow, shortName,
  };
})(globalThis);
