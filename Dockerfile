# Stage 1: build
FROM node:20-bookworm AS builder
WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# Stage 2: runtime
FROM node:20-bookworm-slim AS runtime

WORKDIR /app

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src

ENV NODE_ENV=production

# Sessão do WhatsApp (Baileys): /app é do root, então o usuário "node" não conseguia criar a pasta.
RUN mkdir -p /app/.wwebjs_auth && chown -R node:node /app/.wwebjs_auth

USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]