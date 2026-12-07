#!/bin/sh
# Builds pngdeer's WebAssembly modules and copies them, with the worker that loads them, into
# site/public/ so Vite ships them as-is.
#
# Toolchain (one-time):
#   rustup target add wasm32-unknown-unknown
#   rustup toolchain install nightly --profile minimal --component rust-src --target wasm32-unknown-unknown
#   cargo install wasm-bindgen-cli --version 0.2.129 --locked
#   brew install llvm
#
# oxipng's deflate is C, so it needs a clang that targets wasm32. Apple's does not; Homebrew's does.
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PNGDEER="$ROOT/third_party/pngdeer"
OUT="$ROOT/site/public"

# Homebrew's llvm is keg-only: `llvm` may be versioned as llvm@21, so `brew --prefix llvm` misses it.
if [ -z "$LLVM_BIN" ]; then
  for candidate in "$(brew --prefix llvm 2>/dev/null)" \
                   "$(brew --prefix llvm@21 2>/dev/null)" \
                   "$(brew --prefix llvm@20 2>/dev/null)"; do
    [ -x "$candidate/bin/clang" ] && LLVM_BIN="$candidate/bin" && break
  done
fi
if [ ! -x "$LLVM_BIN/clang" ]; then
  echo "no wasm32 clang found: brew install llvm, or set LLVM_BIN" >&2
  exit 1
fi
export PATH="$HOME/.cargo/bin:$PATH"

echo "==> building WebAssembly in $PNGDEER (LLVM_BIN=$LLVM_BIN)"
cd "$PNGDEER"
LLVM_BIN="$LLVM_BIN" sh web/build.sh

echo "==> copying into $OUT"
mkdir -p "$OUT"
rm -rf "$OUT/pkg" "$OUT/pkg-mt"
cp -R web/pkg "$OUT/pkg"
cp -R web/pkg-mt "$OUT/pkg-mt"
cp web/worker.js "$OUT/worker.js"
cp web/THIRD_PARTY_LICENSES.txt "$OUT/THIRD_PARTY_LICENSES.txt"

echo "==> sizes"
du -sh "$OUT/pkg" "$OUT/pkg-mt"
ls -l "$OUT/pkg"/*.wasm "$OUT/pkg-mt"/*.wasm
for f in "$OUT"/pkg/*.wasm "$OUT"/pkg-mt/*.wasm; do
  printf '%s raw=%s gzip=%s\n' "$(basename "$f")" \
    "$(wc -c <"$f" | tr -d ' ')" "$(gzip -9 -c "$f" | wc -c | tr -d ' ')"
done
