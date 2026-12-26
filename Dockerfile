# syntax=docker/dockerfile:1
# Two small images from one build. deploy/build-and-send.sh tags both with the Git commit.
#   runner  the website: the Next.js standalone server
#   tools   the same, plus every scripts/*.ts as one plain file: migrations, catalog import, search index, jobs
# The build needs no database, no secrets and, after npm ci, no network.

FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencies come from the lockfile only, so a code change doesn't reinstall them.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM deps AS builder
COPY . .
# Bundled so the tools image needs no node_modules of its own. sharp has native code and stays outside.
RUN npx esbuild scripts/*.ts --bundle --platform=node --target=node24 --format=esm --outdir=/out/scripts --out-extension:.js=.mjs \
  --external:sharp --log-level=warning --banner:js="import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);"
# NEXT_PUBLIC_ values are written into the browser code at build time, so this is a build argument. Public by nature, test keys only.
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
ARG APP_COMMIT=
ENV NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY} APP_COMMIT=${APP_COMMIT}
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 MEDIA_DIR=/media
# Files belong to root, so the running app cannot change its own code. It may only write its cache.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/static ./.next/static
RUN mkdir -p .next/cache /media && chown node:node .next/cache /media
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
LABEL choovie.stripe="key:${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}"
ARG APP_COMMIT=
ENV APP_COMMIT=${APP_COMMIT}
USER node
EXPOSE 3000
# A release that starts but does not work is refused after about 25 seconds.
HEALTHCHECK --interval=5s --timeout=5s --start-period=10s --start-interval=1s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health
CMD ["node", "server.js"]

# docker compose run --rm tools scripts/migrate.mjs
FROM runner AS tools
HEALTHCHECK NONE
COPY --from=builder /out/scripts ./scripts
COPY --from=builder /app/drizzle ./drizzle
# The catalog only. Its pictures travel as sized files in /media, and would make this image 50 MB bigger.
COPY --from=builder /app/data/catalog ./data/catalog
ENTRYPOINT ["node"]
CMD ["scripts/migrate.mjs"]
