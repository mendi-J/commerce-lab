#!/bin/sh
set -e
# Prisma Migrate uses the direct connection (schema directUrl). Default it to DATABASE_URL so a
# plain PostgreSQL setup needs only one variable; on Neon pass the non-pooled URL here.
export DATABASE_URL_UNPOOLED="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"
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
