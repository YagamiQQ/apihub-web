# syntax=docker/dockerfile:1.7

# ============ BUILD STAGE ============
FROM node:22-alpine AS builder

WORKDIR /app

# Ставим зависимости (кэшируется отдельно от кода)
COPY package*.json ./
RUN npm ci

# Собираем Nuxt
COPY . .
RUN npm run build

# ============ RUNTIME STAGE ============
FROM node:22-alpine AS runtime

WORKDIR /app

# Только production-артефакт из сборки
COPY --from=builder /app/.output ./.output

ENV HOST=0.0.0.0
ENV PORT=3000
ENV NODE_ENV=production

EXPOSE 3000

# Минимальный пользователь без прав root
RUN addgroup -S nuxt && adduser -S nuxt -G nuxt && chown -R nuxt:nuxt /app
USER nuxt

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD wget -qO- http://localhost:3000/ > /dev/null 2>&1 || exit 1

CMD ["node", ".output/server/index.mjs"]
