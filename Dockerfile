# syntax=docker/dockerfile:1.7
# Multi-stage build for CommerceLab (Next.js standalone output + Prisma).

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- dependencies ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build ----
FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
# Reported by /api/health; pass with --build-arg GIT_COMMIT_SHA=$(git rev-parse HEAD).
ARG GIT_COMMIT_SHA=""
ENV GIT_COMMIT_SHA=$GIT_COMMIT_SHA
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate \
 && npm run build \
 && npx esbuild prisma/seed.ts --bundle --platform=node --target=node22 --format=cjs \
      --conditions=react-server --external:@prisma/client --outfile=dist/seed.cjs

# ---- runtime ----
FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd -r app && useradd -r -g app -d /app app \
 && npm install -g prisma@6.19.3 && npm cache clean --force

COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/dist/seed.cjs ./dist/seed.cjs
# pdfkit reads its font metrics from disk at runtime; ship the whole package.
COPY --from=build --chown=app:app /app/node_modules/pdfkit ./node_modules/pdfkit
COPY --from=build --chown=app:app /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build --chown=app:app /app/node_modules/@prisma ./node_modules/@prisma
COPY --chown=app:app docker/entrypoint.sh ./entrypoint.sh

USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sh", "./entrypoint.sh"]
