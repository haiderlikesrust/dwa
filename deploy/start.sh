#!/bin/sh
set -eu
: "${DATABASE_URL:?Set the internal Postgres URL in Dokploy}"
case "$1" in
  bot)
    node packages/db/migrate.mjs
    cd apps/bot
    exec node dist/start.js
    ;;
  web)
    node packages/db/migrate.mjs
    node deploy/publish-static.mjs
    cd apps/web
    exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
    ;;
  *) exit 2 ;;
esac
