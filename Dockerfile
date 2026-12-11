FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/LICENSE.md /app/THIRD-PARTY-NOTICES.md ./
COPY --from=builder /app/licenses ./licenses
COPY --from=builder /app/drizzle-pg ./drizzle-pg
COPY --from=builder /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --from=builder /app/scripts/backfill-security.mjs ./scripts/backfill-security.mjs
COPY --from=builder /app/scripts/provision-db.mjs ./scripts/provision-db.mjs
COPY --from=builder /app/scripts/db-role-command.mjs ./scripts/db-role-command.mjs
COPY --from=builder /app/scripts/check-production-config.mjs ./scripts/check-production-config.mjs
COPY --from=builder /app/scripts/security-monitor.mjs ./scripts/security-monitor.mjs
COPY --from=builder /app/scripts/audit-retention.mjs ./scripts/audit-retention.mjs
COPY --from=builder /app/scripts/audit-retention-policy.mjs ./scripts/audit-retention-policy.mjs
COPY --from=builder /app/scripts/cleanup-event-invitations.mjs ./scripts/cleanup-event-invitations.mjs
COPY --from=builder /app/scripts/media-maintenance.mjs ./scripts/media-maintenance.mjs
COPY --from=builder /app/scripts/registration-window.generated.mjs ./scripts/registration-window.generated.mjs
COPY --from=builder /app/scripts/news-translation.mjs ./scripts/news-translation.mjs
COPY --from=builder /app/scripts/news-translation-store.mjs ./scripts/news-translation-store.mjs
COPY --from=builder /app/scripts/translate-news.mjs ./scripts/translate-news.mjs

RUN mkdir -p /app/data/uploads && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["npm", "run", "docker:start"]
