#!/bin/sh
# Deploys site/dist to Cloudflare Pages with a direct upload. Nothing is built on Cloudflare's side:
# the WebAssembly modules need a Rust nightly toolchain and a wasm32 clang, so the build happens here.
#
# Credentials come from .env in the repository root (see .env.example):
#   CLOUDFLARE_API_TOKEN   a token with "Cloudflare Pages: Edit"
#   CLOUDFLARE_ACCOUNT_ID  the account that owns the project
#
# Deliberately not `wrangler login`: the CLI's stored login may be a different Cloudflare account.
set -e

cd "$(dirname "$0")/.."
ROOT=$(pwd)

# The file is plain KEY=value without export, so read it with the shell itself.
if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/.env"
  set +a
fi

if [ -z "$CLOUDFLARE_API_TOKEN" ] || [ -z "$CLOUDFLARE_ACCOUNT_ID" ]; then
  echo "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set, in $ROOT/.env or the environment." >&2
  echo "See .env.example." >&2
  exit 1
fi
PROJECT="${CF_PAGES_PROJECT:-tinypngfree}"

if [ ! -f site/dist/index.html ]; then
  echo "site/dist is empty: run scripts/build-site.sh first" >&2
  exit 1
fi

wrangler() { npx --yes wrangler@4 "$@"; }

if ! wrangler pages project list 2>/dev/null | grep -q "[[:space:]]$PROJECT[[:space:]]"; then
  echo "==> creating project $PROJECT"
  wrangler pages project create "$PROJECT" --production-branch=main
fi

echo "==> deploying site/dist to $PROJECT"
wrangler pages deploy site/dist --project-name "$PROJECT" --branch main --commit-dirty=true

cat <<EOF

Attach the domain if it is not attached yet:
  https://dash.cloudflare.com/$CLOUDFLARE_ACCOUNT_ID/pages/view/$PROJECT
  Custom domains -> Set up a domain -> weeimg.com
EOF
