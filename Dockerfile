# Only the package files, so Docker reuses the installed packages until one of these files changes.
FROM node:24-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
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

# Builds the server. Docker keeps the two cache folders, so a code change does not compile every library again.
FROM rust:1.99-alpine AS server
WORKDIR /app/server
COPY server/Cargo.toml server/Cargo.lock ./
COPY server/src src
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/app/server/target \
  cargo build --release --locked && cp target/release/meetx-server /meetx-server

# The final image: one program and the web app. It needs neither Node.js nor Rust.
FROM alpine:3.23
ENV HOST=0.0.0.0 PORT=3001 DATA_FOLDER=/data
WORKDIR /app/server
COPY --from=server /meetx-server ./
COPY --from=build /app/client/dist /app/client/dist

# The app runs as a normal user. It may write its data, but it cannot change its own code.
# The number 1000 must stay: meetings that already exist belong to that user.
RUN adduser -D -u 1000 meetx && mkdir /data && chown meetx:meetx /data
USER meetx

EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/
CMD ["./meetx-server"]
