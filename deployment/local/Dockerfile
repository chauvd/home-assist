FROM node:26.15.1-bookworm-slim

WORKDIR /workspace
COPY package.json ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
    && chown node:node /workspace

USER node
ENV HUSKY=0 NX_DAEMON=false NX_NO_CLOUD=true
COPY --chown=node:node pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/assistant-api/package.json apps/assistant-api/
RUN pnpm install --frozen-lockfile && mkdir -p .nx/cache

COPY --chown=node:node nx.json tsconfig.base.json eslint.config.mjs vitest.config.mts jest.preset.js ./
COPY --chown=node:node libs/shared/contracts/ libs/shared/contracts/
COPY --chown=node:node apps/ apps/
