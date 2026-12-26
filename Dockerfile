FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/extension/package.json apps/extension/
COPY packages/contracts/package.json packages/contracts/
COPY packages/form-engine/package.json packages/form-engine/
COPY packages/ui/package.json packages/ui/

FROM base AS dashboard
RUN npm ci --no-audit --no-fund -w @jobpilot/web -w @jobpilot/contracts -w @jobpilot/ui --include-workspace-root
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @jobpilot/web

FROM base
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4100 DATA_DIR=/data CHROME_PATH=/usr/bin/chromium
# The browser opens forms and prints PDFs. Carlito has the same letter sizes as Calibri.
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-crosextra-carlito fonts-noto-core && rm -rf /var/lib/apt/lists/*
RUN npm ci --no-audit --no-fund --omit=dev -w @jobpilot/server -w @jobpilot/contracts -w @jobpilot/form-engine && npm cache clean --force
COPY packages packages
COPY apps/server/src apps/server/src
COPY --from=dashboard /app/apps/web/dist apps/web/dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4100
# The same address for both roles: the dashboard's backend and an AI worker.
HEALTHCHECK --interval=5s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4101/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
WORKDIR /app/apps/server
CMD ["node", "--import", "tsx", "src/main.ts"]
