#!/usr/bin/env bash
# Публікує site/index.html на Cloudflare Pages (проєкт vyizna-optyka → https://vyizna-optyka.pages.dev).
# Сторінку віддає _worker.js у самому розгортанні: так не потрібен окремий завантажувач файлів.
# Потрібен токен з правом «Account → Cloudflare Pages → Edit» (у хмарному середовищі Claude його додає проксі).
set -euo pipefail
cd "$(dirname "$0")"
node build.mjs
TMP=$(mktemp -d)
node -e "
const h = require('fs').readFileSync('site/index.html', 'utf8');
require('fs').writeFileSync(process.argv[1], 'const HTML = ' + JSON.stringify(h) + ';\nexport default { async fetch(req) { const u = new URL(req.url); if (u.pathname !== \"/\" && u.pathname !== \"/index.html\") return new Response(\"Not found\", { status: 404 }); return new Response(HTML, { headers: { \"content-type\": \"text/html; charset=utf-8\", \"cache-control\": \"public, max-age=300\" } }); } };\n');
" "$TMP/_worker.js"
AUTH=()
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN")
ACC=${CLOUDFLARE_ACCOUNT_ID:-$(curl -s "${AUTH[@]}" https://api.cloudflare.com/client/v4/accounts | node -pe "JSON.parse(require('fs').readFileSync(0)).result[0].id")}
curl -s -X POST "${AUTH[@]}" "https://api.cloudflare.com/client/v4/accounts/$ACC/pages/projects/vyizna-optyka/deployments" \
  --form-string 'manifest={}' --form-string 'branch=main' \
  -F "_worker.js=@$TMP/_worker.js;filename=_worker.js;type=application/javascript+module" \
  | node -pe "const d = JSON.parse(require('fs').readFileSync(0)); d.success ? 'OK ' + d.result.url : JSON.stringify(d.errors)"
rm -rf "$TMP"
