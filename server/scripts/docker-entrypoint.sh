#!/bin/sh
set -eu

if [ "${RUN_DB_SETUP:-false}" = "true" ]; then
  if [ "${SEED_PROFILE:-demo}" = "minimal" ]; then
    node server/scripts/setup-db.js --minimal
  else
    node server/scripts/setup-db.js
  fi
fi

exec node server/src/server.js
