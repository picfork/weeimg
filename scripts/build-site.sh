#!/bin/sh
# Builds the static site into site/dist. The WebAssembly modules have to be in site/public/pkg and
# site/public/pkg-mt first (scripts/build-wasm.sh does that), and are copied as-is.
set -e
cd "$(dirname "$0")/../site"

if [ ! -d public/pkg ]; then
  echo "public/pkg is missing: run scripts/build-wasm.sh first" >&2
  exit 1
fi

# Every language, from site/templates and site/i18n. English included: its output is what vite compiles.
node ../scripts/build-i18n.mjs

# vite.config.js sets emptyOutDir false, so the directory is cleared here.
rm -rf dist 2>/dev/null || echo "note: could not clear dist, building over it" >&2

npx vite build

# After the build, because it belongs in dist next to the pages it lists.
node ../scripts/build-i18n.mjs --sitemap

du -sh dist
