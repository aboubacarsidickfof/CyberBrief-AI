# Image du site, construite sur le serveur par deploy/server.sh.
FROM node:26.15.1-trixie-slim AS construction
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Le site tourne sans droits d'administration : ses fichiers doivent être lisibles.
RUN chmod -R a+rX package.json next.config.ts tsconfig.json public scripts database src
# Les réglages sont prêtés le temps de la construction, sans rester dans l'image.
# L'empreinte force une nouvelle construction quand ils changent.
ARG SITE_SETTINGS
RUN --mount=type=secret,id=site,required=true \
    echo "Réglages ${SITE_SETTINGS}" \
    && CHECK_DEPLOYMENT=1 node --env-file=/run/secrets/site scripts/check-deployment.mjs \
    && node --env-file=/run/secrets/site node_modules/next/dist/bin/next build \
    && rm -rf .next/cache \
    && npm prune --omit=dev --no-audit --no-fund

FROM node:26.15.1-trixie-slim
LABEL cyberbrief=site
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1

COPY --from=construction /app/package.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=construction /app/node_modules ./node_modules
COPY --from=construction /app/src/lib/security ./src/lib/security
COPY --from=construction /app/public ./public
COPY --from=construction /app/scripts ./scripts
COPY --from=construction /app/database ./database
# Seul dossier que le site a le droit d'écrire : ses pages préparées.
COPY --from=construction --chown=node:node /app/.next ./.next

USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0"]
