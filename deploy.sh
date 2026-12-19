#!/bin/sh
# Cloudflare Pages（https://moolet.pages.dev/）へ公開する。使い方: sh deploy.sh
set -e
D=$(mktemp -d)
cp index.html app.js lib.js style.css sw.js manifest.webmanifest icon-192.png icon-512.png "$D"/
(cd "$D" && npx wrangler pages deploy . --project-name moolet --branch main --commit-dirty=true < /dev/null)
rm -rf "$D"
