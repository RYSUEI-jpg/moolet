-- Moolet サーバー（通知とフレンド）のデータベース
-- 大学のパスワードとMoodleの合鍵は置かない。置くのは本人が送った表示名・時間割・締切・通知の設定だけ。

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,            -- ランダム。大学のIDとは無関係
  secret_hash TEXT NOT NULL,      -- 端末が持つ鍵のハッシュ（鍵そのものは置かない）
  code TEXT NOT NULL UNIQUE,      -- フレンドコード（8文字）
  name TEXT NOT NULL DEFAULT '',  -- 友だちに見せる名前
  tt TEXT NOT NULL DEFAULT '[]',  -- 時間割 [{d,p,cid,name}]
  dl TEXT NOT NULL DEFAULT '[]',  -- 締切 [{id,title,due,course}]（通知用。友だちには見せない）
  prefs TEXT NOT NULL DEFAULT '{}', -- 通知の設定 {day1,h3,h1,morning}
  push TEXT,                      -- 通知の宛先（ブラウザの購読情報）
  ntt TEXT NOT NULL DEFAULT '[]', -- 出席の通知用の時間割 [{w,s,cid,name,url}]（出席の通知を選んだ人だけ。v0.9.51 で追加：ALTER TABLE users ADD COLUMN ntt TEXT NOT NULL DEFAULT '[]'）
  past TEXT NOT NULL DEFAULT '[]', -- 昔とった授業 [{tm,name,cid}]（見せると決めた人だけ。v0.9.102 で追加：ALTER TABLE users ADD COLUMN past TEXT NOT NULL DEFAULT '[]'）
  pet TEXT NOT NULL DEFAULT '{}', -- 相棒となでた回数 {b,m,n}（フレンドのランキング用。v0.9.38 で追加：ALTER TABLE users ADD COLUMN pet TEXT NOT NULL DEFAULT '{}'）
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friends (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);

-- 同じ通知を二度送らないための記録（古いものは自動で消す）
CREATE TABLE IF NOT EXISTS sent (
  user TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user, key)
);

-- グループ（友だちを何人かまとめて、みんなの空きコマを見る）
-- 招待された人は「参加する」を押すまで、ほかの人の時間割は見えず、自分の時間割も見せない
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gmembers (
  g TEXT NOT NULL,
  user TEXT NOT NULL,
  state TEXT NOT NULL,            -- 'in'（参加中）/ 'inv'（招待中）
  inviter TEXT NOT NULL DEFAULT '',  -- 招待した人
  role TEXT NOT NULL DEFAULT '',     -- 'lead'（リーダー）/ ''（v0.9.119 で追加：ALTER TABLE gmembers ADD COLUMN role TEXT NOT NULL DEFAULT ''）
  at INTEGER NOT NULL,
  PRIMARY KEY (g, user)
);
CREATE INDEX IF NOT EXISTS gmembers_user ON gmembers (user);

-- フレンド申請（承認されるまでは名前だけ見え、時間割は見えない）
CREATE TABLE IF NOT EXISTS freq (
  src TEXT NOT NULL,              -- 申請した人
  dst TEXT NOT NULL,              -- 申請された人
  created INTEGER NOT NULL,
  PRIMARY KEY (src, dst)
);
CREATE INDEX IF NOT EXISTS freq_dst ON freq (dst);
-- ブロック（a が b をブロック。b からの申請は a に届かない。b には知らせない）
CREATE TABLE IF NOT EXISTS blocks (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);

-- 問い合わせと、アプリを消したあとの削除の依頼（v0.9.109）。削除の依頼は7日後に実行、問い合わせは180日で消す
CREATE TABLE IF NOT EXISTS inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,             -- 'del'（削除の依頼）/ 'ask'（問い合わせ）
  uid TEXT NOT NULL DEFAULT '',   -- 削除の依頼の相手（users.id）
  body TEXT NOT NULL DEFAULT '',
  reply TEXT NOT NULL DEFAULT '', -- 返事がほしい人の連絡先（任意）
  created INTEGER NOT NULL
);

-- 授業チャット（v0.9.122）。期間が終わって7日で全部消す
CREATE TABLE IF NOT EXISTS msgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,             -- Moodle のアドレス:授業の番号
  uid TEXT NOT NULL,
  nick TEXT NOT NULL,             -- チャットで見せる名前（フレンドの名前とは別）
  body TEXT NOT NULL,
  at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0, -- 3人に通報されたら 1
  edited INTEGER NOT NULL DEFAULT 0  -- 本人が編集したら 1（v0.9.129 で追加：ALTER TABLE msgs ADD COLUMN edited INTEGER NOT NULL DEFAULT 0）
);
CREATE INDEX IF NOT EXISTS msgs_room ON msgs (room, id);
CREATE INDEX IF NOT EXISTS msgs_uid ON msgs (uid, at);
CREATE TABLE IF NOT EXISTS reports (
  msg INTEGER NOT NULL,
  uid TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (msg, uid)
);

-- 大量送信を防ぐための回数（v0.9.128）。k＝接続元から作った、日ごとに変わる元に戻せない符号。住所そのものは置かない。2日以内に消す
CREATE TABLE IF NOT EXISTS hits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  at INTEGER NOT NULL
);

-- 写真のアイコン（v0.9.133）。スマホの中で160×160に縮めた JPEG だけ。承認した友だちにだけ渡す
CREATE TABLE IF NOT EXISTS pics (
  uid TEXT PRIMARY KEY,
  d TEXT NOT NULL,                -- base64
  at INTEGER NOT NULL             -- 入れた時刻（変わったかの目印にも使う）
);
-- 写真の通報。uid＝写真の人、src＝通報した人。通報した人にはその人の写真を出さない。3人で写真を消し、30日は入れられない
CREATE TABLE IF NOT EXISTS picrep (
  uid TEXT NOT NULL,
  src TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (uid, src)
);
