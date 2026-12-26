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
    // v0.9.99 カテゴリ名から年度・前期後期を読む（例「2026後期講義」「令和8年度 前期」「26年度春学期」）
    {
      const t = new Date(now * 1000), m = t.getMonth(), fy = m >= 3 ? t.getFullYear() : t.getFullYear() - 1, half = m >= 3 && m <= 8 ? 1 : 2;
      const named = new Set();
      allCourses.forEach((c) => { const k = catTerm(c && c.coursecategory); if (k && k.y === fy && (!k.h || k.h === half)) named.add(c.coursecategory); });
      named.forEach((x) => cats.add(x));
    }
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
        hint: [(c.customfields || []).map((f) => (f.name || "") + " " + (f.value || f.valueraw || "")).join(" "), c.shortname, c.idnumber, c.coursecategory, stripHtml(c.summary)].join(" "),
      });
    });

    // 今学期のカテゴリ以外の授業（ゼミ・通年など）。時間割の編集で検索して置けるようにする
    const others = [];
    allCourses.forEach((c) => {
      if (!c || seen.has(c.id)) return;
      seen.add(c.id);
      others.push({ id: c.id, name: c.fullname, url: c.viewurl, cat: c.coursecategory || "", end: c.enddate || 0,
        hint: [(c.customfields || []).map((f) => (f.name || "") + " " + (f.value || f.valueraw || "")).join(" "), c.shortname, c.idnumber].join(" ") });
    });
    others.sort((a, b) => (b.end || 9e9) - (a.end || 9e9));

    const events = rawEv.map((e) => ({
      id: e.id,
      title: e.activityname || e.name,
      due: e.timesort,
      mod: e.modulename || "",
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
          id: e.id, title, due, extra: true, mod: e.modulename || "",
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
  // v0.9.99 読める書き方を増やした：「月曜1限」「月1・2限」「(月)2」「月曜日 第3時限」「水4-5」「Mon 2」「Tue.3」「時間割 金3」など
  const EN_DAY = { mon: "月", tue: "火", wed: "水", thu: "木", fri: "金", sat: "土" };
  function detectSlot(course) {
    const norm = (t) => Z2H(t || "").replace(/[（(［\[【]\s*([月火水木金土])\s*[）)］\]】]/g, "$1曜")
      .replace(/\b(mon|tue|wed|thu|fri|sat)[a-z]*\.?/gi, (x, a) => EN_DAY[a.toLowerCase()] + "曜");
    const text = norm(course.name + " " + (course.hint || "")), hint = norm(course.hint || "");
    // 後読み (?<! は iOS 16.4 より前の iPhone でアプリごと止まるので使わない（v0.9.115）
    const pats = [
      /(?:^|[^0-9年])([月火水木金土])(?:曜日?)?\s*(?:第\s*)?([1-5])\s*(?:[・,，\-〜~]\s*[1-6]\s*)?(?:限|時限|コマ)/,
      /(?:^|[^0-9年])([月火水木金土])曜日?\s*(?:第\s*)?([1-5])(?![0-9日月年回分時週])/,
      /(?:^|[^0-9年])([月火水木金土])\s*([1-5])\s*(?:[・,，\-〜~]\s*[1-6])?(?![0-9日月年回分時週])/,
    ];
    for (const re of pats.slice(0, 2)) { const m = re.exec(text); if (m) return { d: DAYS.indexOf(m[1]), p: +m[2] }; }
    const m = pats[2].exec(hint.slice(0, 200)) || pats[2].exec(Z2H(course.name || ""));
    return m ? { d: DAYS.indexOf(m[1]), p: +m[2] } : null;
  }
  // カテゴリ名の年度・学期（"2026後期" "令和8年度 前期" "26年度 春学期" "2026年度"）
  function catTerm(name) {
    const t = Z2H(name || "");
    let y = 0, m;
    if ((m = /(20[2-4][0-9])/.exec(t))) y = +m[1];
    else if ((m = /令和\s*([0-9]{1,2})/.exec(t))) y = 2018 + +m[1];
    else if ((m = /(?:^|[^0-9])([2-4][0-9])\s*年度/.exec(t))) y = 2000 + +m[1];
    if (!y) return null;
    const h = /前期|春学期|第?1学期|1st/.test(t) ? 1 : /後期|秋学期|第?2学期|2nd/.test(t) ? 2 : 0;
    return { y, h };
  }

  // 今学期の授業の分類（v0.9.137）。締切のある授業の分類だけで決めると、締切のない時期に時間割から授業が消える。
  // evCats：締切のある授業の分類、prev：同じ学期に前に決めた分類、guess：手がかりがなく1つだけ仮に選んだか
  function termCats(all, evCats, prev, now) {
    const m = now.getMonth(), y = m >= 3 ? now.getFullYear() : now.getFullYear() - 1, h = m >= 3 && m <= 8 ? 1 : 2;
    const cats = new Set([...evCats, ...(prev || [])].filter(Boolean));
    all.forEach((c) => { const k = catTerm(c.coursecategory); if (k && k.y === y && k.h === h) cats.add(c.coursecategory); });
    if (cats.size) return { cats, guess: false };
    all.filter((c) => !c.hidden && c.enddate * 1000 > now.getTime()).slice(0, 1).forEach((c) => cats.add(c.coursecategory));
    return { cats, guess: true };
  }

  // Moodle は名前の & や < を &amp; &lt; の形で返す。画面には元の字で出す（v0.9.138）
  const plain = (s) => String(s == null ? "" : s).replace(/&(?:(amp|lt|gt|quot|nbsp)|#(\d{1,6})|#x([0-9a-f]{1,5}));/gi,
    (m, n, d, x) => (n ? { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " }[n.toLowerCase()] : String.fromCodePoint(d ? +d : parseInt(x, 16))));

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
  // 締切の日と時刻。0:00 締切は前の日の夜のことなので、前の日の「24:00」とする（v0.9.126）
  function dueAt(sec) {
    const d = new Date(sec * 1000), mid = d.getHours() === 0 && d.getMinutes() === 0;
    const day = mid ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d;
    return { day, md: `${day.getMonth() + 1}/${day.getDate()}（${DOW[day.getDay()]}）`, hm: mid ? "24:00" : `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  const fmtDue = (sec) => { const x = dueAt(sec); return x.md + x.hm; };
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

  // 時間割のマス用：授業名を「意味のかたまり」で行に分ける（v0.9.68）
  // コンピュータ概論B → ["コンピュータ", "概論B"]。カタカナ・漢字・英数字のかたまりで切り、長すぎるかたまりだけ途中で切る
  const NO_START = /^[ァィゥェォャュョッヮヵヶーぁぃぅぇぉゃゅょっ、。・）」』]/;
  const cw = (ch) => (/[\x20-\x7e]/.test(ch) ? 0.6 : 1);
  const wOf = (t) => [...t].reduce((a, ch) => a + cw(ch), 0);
  // 区切りはブラウザの日本語の単語分け（Intl.Segmenter）。無ければ字の種類で分ける
  const SEG = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("ja", { granularity: "word" }) : null;
  const SUFFIX = /^[学論法史語術科系会]$/;
  function chunksOf(name) {
    const src = name.replace(/[\s\u3000]+/g, " ").trim();
    const raw = SEG ? [...SEG.segment(src)].map((x) => x.segment).filter((t) => t.trim())
      : (src.match(/[ァ-ヺー]+|[\u4e00-\u9fff々〆]+|[ぁ-ゖ]+|[A-Za-z0-9.+#\-]+|[^ ]/g) || [src]);
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const t = raw[i], prev = out[out.length - 1], next = raw[i + 1] || "";
      const single = /^[\u4e00-\u9fff]$/.test(t);
      // 前にくっつける：ひらがな（「と」「の」）・記号・短い英数字や番号（B・2・Ⅱ）・「学」「論」など後ろに付く漢字1字
      const glueBack = /^[ぁ-ゖ]+$/.test(t) || /^[・:：\-]$/.test(t) || /^([A-Za-zＡ-Ｚ]|[0-9０-９]+|[Ⅰ-Ⅻ]+|I{1,3}|IV|VI{0,3})$/.test(t) || (single && SUFFIX.test(t));
      if (prev != null && glueBack) out[out.length - 1] = prev + t;
      else if (single && /^[\u4e00-\u9fff]/.test(next)) raw[i + 1] = t + next;   // 「代|数学」→「代数学」
      else out.push(t);
    }
    return out;
  }
  function splitLong(t, cap) {
    // cap に入らないかたまりを、なるべく同じ長さに分ける。行頭に来てはいけない字（ュ・ー など）は避ける
    const chs = [...t], total = wOf(t);
    if (total <= cap) return [t];
    // 漢字だけのかたまりは2字ずつ（端の1字は最後に付ける）：情報処理論 → 情報・処理論
    if (/^[\u4e00-\u9fff々〆]+$/.test(t)) {
      const a = []; for (let i = 0; i < chs.length; i += 2) a.push(chs.slice(i, i + 2).join(""));
      if (a.length > 1 && a[a.length - 1].length === 1) a[a.length - 2] += a.pop();
      return a;
    }
    const res = []; let pieces = Math.ceil(total / cap);
    while (chs.length) {
      const goal = Math.min(cap, Math.ceil(wOf(chs.join("")) / pieces));
      let k = 0, w = 0; while (k < chs.length && w + cw(chs[k]) <= goal) w += cw(chs[k++]);
      while (k > 1 && k < chs.length && NO_START.test(chs[k])) k--;
      res.push(chs.splice(0, Math.max(1, k)).join("")); pieces = Math.max(1, pieces - 1);
    }
    return res;
  }
  function layoutName(name, cap) {
    const lines = []; let splits = 0;
    for (const t of chunksOf(name)) {
      const parts = splitLong(t, cap); if (!/^[\u4e00-\u9fff々〆]+$/.test(t)) splits += parts.length - 1;
      for (const ch of parts) {
        const last = lines[lines.length - 1];
        if (last != null && wOf(last + ch) <= cap) lines[lines.length - 1] = last + ch; else lines.push(ch);
      }
    }
    return { lines, splits };
  }
  // v0.9.112 QRコードを作る（型番3・誤り訂正M・42文字までの英数字）。白黒の表 [行][列] を返す
  function qr(text) {
    const N = 29, DATA = 44, EC = 26, bytes = [...new TextEncoder().encode(text)];
    if (bytes.length > 42) throw new Error("qr");
    // データ：種類(4)・長さ(8)・中身・終わり・詰め物
    let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
    bits += "0".repeat(Math.min(4, DATA * 8 - bits.length));
    bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
    const cw = bits.match(/.{8}/g).map((x) => parseInt(x, 2));
    for (let k = 0; cw.length < DATA; k++) cw.push(k % 2 ? 0x11 : 0xec);
    // 誤り訂正（リード・ソロモン）
    const mul = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a << 1 ^ (a & 128 ? 0x11d : 0); } return r; };
    let g = [1];
    for (let k = 0, a = 1; k < EC; k++, a = mul(a, 2)) { const n = g.concat(0); g.forEach((c, j) => { n[j + 1] ^= mul(c, a); }); g = n; }
    const rem = cw.concat(Array(EC).fill(0));
    for (let k = 0; k < DATA; k++) { const c = rem[k]; if (c) g.forEach((v, j) => { rem[k + j] ^= mul(v, c); }); }
    const stream = cw.concat(rem.slice(DATA)).map((b) => b.toString(2).padStart(8, "0")).join("");
    // 決まった模様（fix＝データを置かない所）
    const m = Array.from({ length: N }, () => Array(N).fill(false)), fix = Array.from({ length: N }, () => Array(N).fill(false));
    const put = (r, c, v) => { if (r >= 0 && c >= 0 && r < N && c < N) { m[r][c] = !!v; fix[r][c] = true; } };
    for (let k = 0; k < N; k++) { put(6, k, k % 2 === 0); put(k, 6, k % 2 === 0); }
    for (const [r0, c0] of [[3, 3], [3, N - 4], [N - 4, 3]])
      for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); put(r0 + r, c0 + c, d !== 2 && d !== 4); }
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) put(22 + r, 22 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    const format = (mask) => {
      let d = mask << 10; for (let k = 4; k >= 0; k--) if (d >> (k + 10) & 1) d ^= 0x537 << k;   // M＝00
      const f = (mask << 10 | d) ^ 0x5412, b = (k) => f >> k & 1;
      for (let k = 0; k <= 5; k++) put(k, 8, b(k));
      put(7, 8, b(6)); put(8, 8, b(7)); put(8, 7, b(8));
      for (let k = 9; k < 15; k++) put(8, 14 - k, b(k));
      for (let k = 0; k < 8; k++) put(8, N - 1 - k, b(k));
      for (let k = 8; k < 15; k++) put(N - 15 + k, 8, b(k));
      put(N - 8, 8, 1);
    };
    format(0);
    const cells = [];
    for (let c = N - 1, up = true; c > 0; c -= 2, up = !up) {
      if (c === 6) c--;
      for (let k = 0; k < N; k++) for (const x of [c, c - 1]) { const r = up ? N - 1 - k : k; if (!fix[r][x]) cells.push([r, x]); }
    }
    const MASK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
      (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
    const draw = (k) => { format(k); cells.forEach(([r, c], j) => { m[r][c] = (stream[j] === "1") !== (MASK[k](r, c) === 0); }); };
    // 読み取りにくい並び（同じ色の続き・かたまり・目印に似た並び・かたより）が一番少ない模様を選ぶ
    const cost = () => {
      let n = 0, dark = 0;
      const rows = m.map((r) => r.map((v) => +v).join("")), cols = m.map((_, c) => m.map((r) => +r[c]).join(""));
      for (const l of rows.concat(cols)) {
        for (const x of l.match(/0{5,}|1{5,}/g) || []) n += x.length - 2;
        n += 40 * (l.match(/(?=10111010000|00001011101)/g) || []).length;
      }
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) n += 3; }
      return n + 10 * Math.floor(Math.abs(dark / N / N * 20 - 10));
    };
    let best = 0, low = Infinity;
    for (let k = 0; k < 8; k++) { draw(k); const v = cost(); if (v < low) { low = v; best = k; } }
    draw(best);
    return m;
  }

  // 幅4字で3行に入ればそれ。言葉の途中で切れるなら、5字（4行まで）で切れずに済むか試す。最後は6字で4行（あふれは…）
  function cellLines(name) {
    const pack = (l, cap, max) => ({ lines: l.lines.slice(0, max), cut: l.lines.length > max, n: Math.max(cap === 4 ? 3.4 : 0, ...l.lines.map(wOf)) });
    const a = layoutName(name, 4), b = layoutName(name, 5), c = layoutName(name, 6);
    if (a.lines.length <= 3 && (!a.splits || !(b.lines.length <= 4 && b.splits < a.splits))) return pack(a, 4, 3);
    if (b.lines.length <= 4) return pack(b, 5, 4);
    return pack(c, 6, 4);
  }

  // 締切が「利用制限（○日まで利用可能）」で決められている課題を探す（v0.9.132）。
  // Moodle は期限が過ぎるまでこの日付を学生に渡さず、カレンダーにも載せない。そこで、その決め方をしている授業だけ、
  // 今開いていて日付のない課題を拾う。past＝これまでの締切がいつも同じ曜日・時刻だったとき、その曜日と時刻（"水 14:50"）
  const NOT_TASK = /^(resource|url|page|folder|label|book|forum|attendance|imscp|glossary|wiki|chat|bigbluebuttonbn|zoom|lti|subsection|qbank)$/;
  function undated(sections) {
    const mods = (sections || []).flatMap((s) => s.modules || []).filter((m) => !NOT_TASK.test(m.modname) && !/出席|出欠|点呼/.test(m.name || ""));
    const past = []; let used = false;
    mods.forEach((m) => {
      if (m.uservisible !== false) return;
      const t = Z2H(String(m.availabilityinfo || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ");
      if (!/まで利用可能|available until/i.test(t)) return;
      used = true;
      const x = /(20\d\d)年 ?(\d{1,2})月 ?(\d{1,2})日[^0-9]{0,8}(\d{1,2}):(\d{2}) ?まで利用可能/.exec(t);
      if (x) past.push(DAYS[(new Date(+x[1], x[2] - 1, +x[3]).getDay() + 6) % 7] + " " + x[4] + ":" + x[5]);
    });
    if (!used) return { open: [], past: "" };
    // 開始の日付だけなら残す。締切の日付があるものは、カレンダーの方で出る（提出済みで消えたものを戻さない）
    const dated = (m) => (m.dates || []).some((d) => !/^(timeopen|allowsubmissionsfromdate|available|submissionstart)$/.test(d.dataid || ""));
    const open = mods.filter((m) => m.uservisible !== false && m.url && !dated(m) && !(m.completiondata && m.completiondata.state > 0))
      .map((m) => ({ id: "m" + m.id, title: m.name, url: m.url }));
    return { open, past: past.length > 1 && past.every((p) => p === past[0]) ? past[0] : "" };
  }

  // JPEG（base64）から、位置情報などの付け足し（APP1・APP3〜15・コメント）を取り除く。iPhone は縮めた写真にも付ける（v0.9.133）
  function bareJpeg(b64) {
    const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), out = [b[0], b[1]];
    let i = 2;
    while (i + 4 <= b.length && b[i] === 0xff && b[i + 1] !== 0xda) {
      const m = b[i + 1], n = 2 + b[i + 2] * 256 + b[i + 3];
      if (!((m >= 0xe1 && m <= 0xef && m !== 0xe2) || m === 0xfe)) for (let k = i; k < i + n; k++) out.push(b[k]);
      i += n;
    }
    for (; i < b.length; i++) out.push(b[i]);
    let s = ""; out.forEach((x) => { s += String.fromCharCode(x); });
    return btoa(s);
  }

  // 長い休みの声かけの時期（v0.9.134）。多くの大学の休みの、だいたい1週間前から休みの途中まで。学校ごとに日はちがうので、止める日は本人が選ぶ
  function breakOf(d) {
    const md = (d.getMonth() + 1) * 100 + d.getDate(), y = d.getFullYear();
    if (md >= 1222 || md <= 103) return { key: (md <= 103 ? y - 1 : y) + "-winter", name: "冬休み" };
    if (md >= 201 && md <= 320) return { key: y + "-spring", name: "春休み" };
    if (md >= 801 && md <= 910) return { key: y + "-summer", name: "夏休み" };
    return null;
  }

  // 年末年始（12/29〜1/3）は、時間割の曜日でも授業がない（v0.9.141）
  const newYear = (d) => { const md = (d.getMonth() + 1) * 100 + d.getDate(); return md >= 1229 || md <= 103; };

  g.KYM = {
    MSU, DEFAULTS, DOW, DAYS, getSettings, setSettings, originOf, fetchSesskey, loadData, getDone, setDone, notDone,
    detectSlot, courseColor, leftText, agoText, urgency, fmtDue, dueAt, periodNow, shortName, cellLines, chunksOf, qr, undated, bareJpeg, breakOf, newYear, termCats, catTerm, plain,
  };
})(globalThis);
