# Container für den Buchungsdienst. Gebaut von einrichtung/docker-compose.yml.
FROM node:22-alpine
WORKDIR /dienst
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY intern ./intern
USER node
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "src/server.ts"]
