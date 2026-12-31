#!/usr/bin/env bash
# Веб-збірка в build/web. GODOT - шлях до Godot 4.5 зі встановленими export templates.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/web
touch build/.gdignore
"${GODOT:-godot}" --headless --path . --export-release Web build/web/index.html
gzip -9 -c build/web/index.wasm > build/web/index.wasm.bin
rm -f build/web/index.wasm
cp web/wheel.js build/web/
ls -la build/web
