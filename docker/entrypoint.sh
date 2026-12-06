#!/bin/sh
set -e
# Apply pending migrations on every start (idempotent).
if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "[entrypoint] applying database migrations"
  prisma migrate deploy --schema ./prisma/schema.prisma
fi
# Seed only when asked; the seed itself skips when data already exists.
if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] seeding (skipped automatically if data exists)"
  node ./dist/seed.cjs
fi
exec node server.js
