# Choovie Rentals image, built by `docker compose build` (or `up --build`). Two targets:
#   runner  the website: the Next.js standalone server, no dev dependencies. This is what staging runs.
#   tools   the source with every dependency, for migrations, seeding and search indexing.

ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencies come from the lockfile only, so a code change doesn't reinstall them.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM deps AS tools
COPY . .
USER node
CMD ["npm", "run", "db:migrate"]

FROM deps AS builder
COPY . .
# NEXT_PUBLIC_ values are written into the browser code at build time, so they are build args, not runtime env.
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
ENV NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}
RUN npm run build

FROM builder AS test
ENV NODE_ENV=test
# Runs your test suite. If tests fail, docker build stops here.
RUN npm test

FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server.js"]
