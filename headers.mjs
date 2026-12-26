// Cloudflare Pages の _headers を作る。使い方: node headers.mjs <公開するフォルダ>
// ページに直接書いたスクリプトは、中身のハッシュが合うものだけ動く（紛れ込んだスクリプトは動かない）
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const pages = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".html"));
const hashes = new Set();
for (const f of pages) {
  const html = readFileSync(join(dir, f), "utf8").replace(/\r\n?/g, "\n");   // ブラウザは改行をそろえてから数える
  if (/<[^>]+\son[a-z]+\s*=/i.test(html.replace(/<script[\s\S]*?<\/script>/gi, ""))) throw new Error(f + "：onclick= などは使えません");
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) hashes.add("'sha256-" + createHash("sha256").update(m[1]).digest("base64") + "'");
}
const csp = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "media-src 'self' blob:",
  "connect-src 'self' https:",          // 大学ごとに Moodle の住所が違うので、https は広く許す
  "frame-src 'self'", "frame-ancestors 'self'",   // 紹介ページが見本のアプリを中に出す
  "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
if (csp.length > 1900) throw new Error("_headers の1行が長すぎます（2000文字まで）");
writeFileSync(join(dir, "_headers"), `/*
  Content-Security-Policy: ${csp}
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
`);
console.log(`_headers：ページ${pages.length}枚、スクリプト${hashes.size}個`);
