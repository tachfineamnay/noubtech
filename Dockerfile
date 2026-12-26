FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN mkdir /runtime && cp package.json package-lock.json /runtime/ \
    && cd /runtime && npm ci --omit=dev --ignore-scripts

# Frontend Coolify (target web) : SPA statique et relais /api.
FROM caddy:2-alpine AS web
COPY --from=build /app/dist /srv
COPY Caddyfile.frontend /etc/caddy/Caddyfile

# Sauvegardes Coolify (target backup).
FROM postgres:17-alpine AS backup
COPY scripts/backup-db.sh scripts/restore-test.sh /scripts/

# Dernière étape : API, worker et migrations (cible par défaut).
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /runtime/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/server/sql ./server/sql
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=4 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "build/index.js"]
