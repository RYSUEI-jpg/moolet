#!/bin/sh
# Cloudflare Pages（https://moolet.pages.dev/）へ公開する。使い方: sh deploy.sh
set -e
D=$(mktemp -d)
cp index.html app.js lib.js talk.js style.css sw.js manifest.webmanifest icon-m-192.png icon-m-512.png "$D"/
mkdir -p "$D/start" && cp start/index.html "$D/start/"
(cd "$D" && npx wrangler pages deploy . --project-name moolet --branch main --commit-dirty=true < /dev/null)
rm -rf "$D"
