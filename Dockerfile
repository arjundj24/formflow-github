# FormFlow — no dependencies to install, so the image is a few lines.
# node:20-slim (Debian) is used rather than alpine because the mail path uses
# Node's tls module with the system CA store.
FROM node:20-slim

ENV NODE_ENV=production
WORKDIR /app

# package.json first for a stable layer, though there is nothing to install
COPY package.json ./
COPY . .

# The database must not live in the image. /data is the volume mount point;
# the app creates it if it is missing so a first boot without a volume still
# runs (just not persistently).
ENV FF_DATA_DIR=/data
RUN mkdir -p /data

# Run as the unprivileged user that the node image already provides.
RUN chown -R node:node /data /app
USER node

EXPOSE 8080
ENV PORT=8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "server.js"]
