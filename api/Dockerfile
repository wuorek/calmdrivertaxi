FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir -p /app/data && chown node:node /app/data

COPY server.js store.js protection.js recruitment.js ./

EXPOSE 3000

USER node

CMD ["node", "server.js"]
