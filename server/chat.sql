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
