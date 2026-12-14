# Jotbrink 24H Private Cloud Container
# Build from project root: docker build -f deploy/Dockerfile -t jotbrink:latest .
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4173
ENV JOTBRINK_CONFIG_DIR=/data

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm install tsx

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/src ./src

VOLUME ["/data"]
EXPOSE 4173

CMD ["npx", "tsx", "server/serve.ts"]
