# Jotbrink 24H Private Cloud Container
# Build from project root: docker build -f deploy/Dockerfile -t jotbrink:latest .
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --engine-strict

# Only bring build inputs into the image, even when Compose data exists locally.
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY scripts ./scripts
COPY src ./src
COPY server ./server
COPY plugins ./plugins
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4173
ENV JOTBRINK_CONFIG_DIR=/data

COPY package.json package-lock.json ./
# Verify the locked loader at build time. Startup must not consult npm.
RUN npm ci --omit=dev --engine-strict \
    && node --import tsx --eval "" \
    && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts/check-node.cjs ./scripts/check-node.cjs

VOLUME ["/data"]
EXPOSE 4173

CMD ["node", "--import", "tsx", "server/serve.ts"]
