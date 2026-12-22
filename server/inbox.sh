#!/bin/sh
# 届いた問い合わせ（ask）と、待っている削除の依頼（del）を見る。使い方: cd server && sh inbox.sh
npx wrangler d1 execute moolet --remote --command "SELECT id, kind, datetime(created/1000 + 32400, 'unixepoch') AS at, body, reply FROM inbox ORDER BY created DESC LIMIT 50"
