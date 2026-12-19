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
