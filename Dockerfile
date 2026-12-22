# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS manifests
WORKDIR /app
RUN npm install --global pnpm@9.15.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/

FROM manifests AS production
RUN pnpm install --prod --frozen-lockfile

FROM manifests AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @echo/db... build

FROM build AS bot-build
RUN pnpm --filter @echo/bot build

FROM build AS web-build
ARG DEPLOYMENT_ID
ENV NEXT_TELEMETRY_DISABLED=1
RUN NEXT_DEPLOYMENT_ID="${DEPLOYMENT_ID:-$(date +%s)}" pnpm --filter @echo/web build \
 && mv apps/web/.next/static static-build \
 && rm -rf apps/web/.next/cache

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production /app/ ./
COPY --from=build /app/packages/db/dist packages/db/dist
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY packages/db/migrate.mjs packages/db/
COPY db/migrations db/migrations
COPY deploy/start.sh deploy/

# Separate, optional worker. Never run two replicas against one treasury.
FROM runtime AS bot
COPY --from=bot-build /app/apps/bot/dist apps/bot/dist
ENV DRY_RUN=true DETECTION_ONLY=true
USER node
CMD ["sh", "deploy/start.sh", "bot"]

FROM runtime AS web
ENV PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY apps/web/next.config.mjs apps/web/
COPY apps/web/public apps/web/public
COPY deploy/publish-static.mjs deploy/
COPY --from=web-build /app/static-build static-build
COPY --from=web-build --chown=node:node /app/apps/web/.next apps/web/.next
RUN mkdir -p apps/web/.next/static && chown node:node apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["sh", "deploy/start.sh", "web"]
