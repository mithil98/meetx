# Only the package files, so Docker reuses the installed packages until one of these files changes.
FROM node:24-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/

# Builds the web app. This stage needs all packages, but none of them reach the final image.
FROM packages AS build
RUN npm ci
# Downloads the background blur files before the source is copied, so a code change does not download them again.
COPY scripts/vision.mjs scripts/
RUN node scripts/vision.mjs
COPY tsconfig.base.json ./
COPY shared shared
COPY client client
RUN npm run build

# Only the packages the server needs while it runs.
FROM packages AS server-packages
RUN npm ci --omit=dev --workspace=server

# The final image.
FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 DATA_FOLDER=/data
WORKDIR /app/server
COPY --from=server-packages /app/node_modules /app/node_modules
COPY server/package.json ./
COPY server/src src
COPY shared /app/shared
COPY --from=build /app/client/dist /app/client/dist

# The app runs as the normal user "node". It may write its data, but it cannot change its own code.
# Its number is 1000, like the owner of meetings that already exist.
RUN mkdir /data && chown node:node /data
USER node

EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/
# Node is started directly, not through npm, so it receives the stop signal itself.
CMD ["node", "src/index.ts"]
