#!/bin/sh
set -eu

if [ "${RUN_DB_SETUP:-false}" = "true" ]; then
  case "${SEED_PROFILE:-none}" in
    none|migrate-only)
      # Safe default: apply pending migrations without seeding or resetting data.
      node server/scripts/migrate.js
      ;;
    minimal)
      # Settings-only seed; creates no users and never resets existing data.
      node server/scripts/setup-db.js --minimal
      ;;
    demo)
      if [ "${ALLOW_DEMO_SEED:-false}" != "true" ]; then
        echo "Refusing to seed demo users: set ALLOW_DEMO_SEED=true only for a disposable demo stack, or use SEED_PROFILE=minimal/none." >&2
        exit 1
      fi
      node server/scripts/setup-db.js
      ;;
    *)
      echo "Unsupported SEED_PROFILE value: ${SEED_PROFILE}. Use none, minimal or demo (demo requires ALLOW_DEMO_SEED=true)." >&2
      exit 1
      ;;
  esac
fi

exec node server/src/server.js
