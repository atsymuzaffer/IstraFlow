FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --no-audit --no-fund --fetch-retries=1
COPY . .
RUN npm run team:build && npm prune --offline --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production ISTRA_DB=/data/istra.sqlite ISTRA_CONTAINER=1
RUN mkdir /data && chown node:node /data
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist-team dist-team
COPY --from=build /app/server server
COPY --from=build /app/src/domain src/domain
COPY --from=build /app/src/lib/workbook.ts src/lib/workbook.ts
COPY package.json LICENSE THIRD_PARTY_NOTICES.md ./
RUN chmod -R a+rX server src dist-team package.json LICENSE THIRD_PARTY_NOTICES.md
USER node
EXPOSE 3100
CMD ["node", "server/start.ts"]
