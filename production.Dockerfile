# Global args, set before the first FROM, shared by all stages
ARG PORT=5678
ARG NODE_ENV="production"
ARG TARGET="server"
# Reflect the same as on `.env.production`
ARG ROOT_URL="ROOT_URL_PLACEHOLDER"
ARG SHA

################################################################################
# Build stage 1 - Dependencies

FROM node:24.15.0-alpine3.23 AS deps
# Import our shared args
ARG NODE_ENV
ARG ROOT_URL

WORKDIR /app/

RUN corepack enable

# Cache node_modules for as long as possible
COPY turbo.json package.json yarn.lock .yarnrc.yml /app/
COPY .yarn/ /app/.yarn
COPY patches/ /app/patches
COPY scripts/ /app/scripts

COPY apps/homepage/package.json /app/apps/homepage/package.json
COPY apps/project/package.json /app/apps/project/package.json
COPY apps/remote/package.json /app/apps/remote/package.json
COPY apps/renderer/package.json /app/apps/renderer/package.json
COPY apps/shared/package.json /app/apps/shared/package.json
COPY backend/backend-shared/package.json /app/backend/backend-shared/package.json
COPY backend/config/package.json /app/backend/config/package.json
COPY backend/db/package.json /app/backend/db/package.json
COPY backend/server/package.json /app/backend/server/package.json
COPY backend/worker/package.json /app/backend/worker/package.json
COPY packages/base-plugin/package.json /app/packages/base-plugin/package.json
COPY packages/eslint-config/package.json /app/packages/eslint-config/package.json
COPY packages/graphql/package.json /app/packages/graphql/package.json
COPY packages/portable-file/package.json /app/packages/portable-file/package.json
COPY packages/base-types/package.json /app/packages/base-types/package.json
COPY packages/desktop-bridge/package.json /app/packages/desktop-bridge/package.json
COPY packages/lib/package.json /app/packages/lib/package.json
COPY packages/ai-chat/package.json /app/packages/ai-chat/package.json
COPY packages/layout/package.json /app/packages/layout/package.json
COPY packages/media-picker/package.json /app/packages/media-picker/package.json
COPY packages/observability/package.json /app/packages/observability/package.json
COPY packages/prettier-config/package.json /app/packages/prettier-config/package.json
COPY packages/shared-modules/package.json /app/packages/shared-modules/package.json
COPY packages/shared-runtime/package.json /app/packages/shared-runtime/package.json
COPY packages/typescript-config/package.json /app/packages/typescript-config/package.json
COPY packages/tailwind-config/package.json /app/packages/tailwind-config/package.json
COPY packages/test/package.json /app/packages/test/package.json
COPY packages/ui/package.json /app/packages/ui/package.json
COPY packages/video/package.json /app/packages/video/package.json
COPY plugins/embed/package.json /app/plugins/embed/package.json
COPY plugins/timer/package.json /app/plugins/timer/package.json
COPY plugins/slides/package.json /app/plugins/slides/package.json
COPY plugins/lyrics-presenter/package.json /app/plugins/lyrics-presenter/package.json
COPY plugins/audio-recorder/package.json /app/plugins/audio-recorder/package.json
COPY plugins/video-player/package.json /app/plugins/video-player/package.json
COPY plugins/radio/package.json /app/plugins/radio/package.json
COPY plugins/worship-pads/package.json /app/plugins/worship-pads/package.json
COPY plugins/bible/package.json /app/plugins/bible/package.json
COPY plugins/screen-share/package.json /app/plugins/screen-share/package.json
COPY plugins/slido/package.json /app/plugins/slido/package.json

RUN yarn install

################################################################################
# Build stage 2 - Build core

FROM deps AS builder-core

COPY tsconfig.json .gitignore /app/
COPY data/ /app/data

COPY packages/typescript-config/ /app/packages/typescript-config/
COPY packages/tailwind-config/ /app/packages/tailwind-config/
COPY packages/shared-modules/ /app/packages/shared-modules/
RUN yarn workspace @repo/shared-modules build

COPY packages/graphql/ /app/packages/graphql/
COPY apps/project/src/graphql/ /app/apps/project/src/graphql/
COPY apps/remote/src/graphql/ /app/apps/remote/src/graphql/
COPY apps/renderer/src/graphql/ /app/apps/renderer/src/graphql/
RUN yarn graphql build

COPY backend/config/ /app/backend/config/
RUN yarn workspace @repo/config build

COPY packages/portable-file/ /app/packages/portable-file/
RUN yarn workspace @repo/portable-file build

COPY packages/base-types/ /app/packages/base-types/
RUN yarn workspace @repo/base-types build

COPY packages/lib/ /app/packages/lib/
RUN yarn workspace @repo/lib build

COPY packages/observability/ /app/packages/observability/
RUN yarn workspace @repo/observability build

COPY packages/desktop-bridge/ /app/packages/desktop-bridge/
RUN yarn workspace @repo/desktop-bridge build

COPY backend/backend-shared/ /app/backend/backend-shared/
RUN yarn workspace @repo/backend-shared build

COPY packages/base-plugin/ /app/packages/base-plugin/
RUN yarn workspace @repo/base-plugin build

COPY packages/ui/ /app/packages/ui/
RUN yarn workspace @repo/ui build

COPY packages/video/ /app/packages/video/
RUN yarn workspace @repo/video build

COPY packages/media-picker/ /app/packages/media-picker/
RUN yarn workspace @repo/media-picker build

COPY packages/ai-chat/ /app/packages/ai-chat/
RUN yarn workspace @repo/ai-chat build

COPY packages/layout/ /app/packages/layout/
RUN yarn workspace @repo/layout build

RUN node scripts/build_utils/extract_core.js

################################################################################
# Build stage 3 - Build server

FROM builder-core AS builder-server

COPY backend/worker/ /app/backend/worker/
RUN yarn worker build

COPY backend/server/ /app/backend/server/
RUN yarn server build

COPY packages/shared-runtime/ /app/packages/shared-runtime/
RUN SHARED_RUNTIME_NO_MAPS=1 yarn workspace @repo/shared-runtime build

RUN node scripts/build_utils/extract_server.js

################################################################################
# Build stage 4 - Build client

FROM builder-core AS builder-client

# Import our shared args
ARG NODE_ENV
ARG ROOT_URL

COPY apps/shared/ /app/apps/shared/
RUN yarn shared build

COPY apps/homepage/ /app/apps/homepage/
RUN yarn workspace @repo/homepage build

COPY apps/project/ /app/apps/project/
RUN yarn project build

COPY apps/remote/ /app/apps/remote/
RUN yarn remote build

COPY apps/renderer/ /app/apps/renderer/
RUN yarn renderer build

################################################################################
# Build stage 5 - Build plugin

FROM builder-core AS builder-plugin

COPY plugins/embed/ /app/plugins/embed/
RUN yarn workspace @repo/plugin-embed build

COPY plugins/timer/ /app/plugins/timer/
RUN yarn workspace @repo/plugin-timer build

COPY plugins/slides/ /app/plugins/slides/
RUN yarn workspace @repo/plugin-slides build

COPY plugins/lyrics-presenter/ /app/plugins/lyrics-presenter/
RUN yarn workspace @repo/plugin-lyrics-presenter build

COPY plugins/audio-recorder/ /app/plugins/audio-recorder/
RUN yarn workspace @repo/plugin-audio-recorder build

COPY plugins/video-player/ /app/plugins/video-player/
RUN yarn workspace @repo/plugin-video-player build

COPY plugins/radio/ /app/plugins/radio/
RUN yarn workspace @repo/plugin-radio build

COPY plugins/worship-pads/ /app/plugins/worship-pads/
RUN yarn workspace @repo/plugin-worship-pads build

COPY plugins/bible/ /app/plugins/bible/
RUN yarn workspace @repo/plugin-bible build

COPY plugins/screen-share/ /app/plugins/screen-share/
RUN yarn workspace @repo/plugin-screen-share build

COPY plugins/slido/ /app/plugins/slido/
RUN yarn workspace @repo/plugin-slido build

RUN node scripts/build_utils/extract_plugins.js

################################################################################
# Build stage 6 - Extract just the needed dependencies for runtime

FROM deps AS nft-extract

# We don't need to copy from core since both builder extends core
COPY --from=builder-server /app/nft_results /app/nft_results
COPY --from=builder-plugin /app/nft_results /app/nft_results
COPY --from=builder-core /app/packages/shared-modules/ /app/packages/shared-modules/
RUN node scripts/build_utils/copy_deps.js

################################################################################
# Build stage 7 - Combine deps and build, taking only needed files

FROM node:24.15.0-alpine3.23 AS clean
# Import our shared args
ARG NODE_ENV
ARG ROOT_URL

# Copy over selectively just the tings we need, try and avoid the rest
COPY --from=deps /app/turbo.json /app/package.json /app/yarn.lock /app/.yarnrc.yml /app/
COPY --from=deps /app/.yarn /app/.yarn/
# Copy only the dependencies we need
COPY --from=nft-extract /app/node_modules_nft/node_modules /app/node_modules
# Copy over the yarn state
COPY --from=deps /app/node_modules/.yarn-state.yml /app/node_modules/
# And also the @repo symlink
COPY --from=deps /app/node_modules/@repo /app/node_modules/@repo/
# And last but not least, ffmpeg since it's not detected
COPY --from=deps /app/node_modules/ffmpeg-static /app/node_modules/ffmpeg-static/

COPY --from=builder-core /app/packages/graphql/ /app/packages/graphql/
# Needed at runtime for client plugin
COPY --from=builder-core /app/packages/tailwind-config/ /app/packages/tailwind-config/
COPY --from=builder-core /app/packages/shared-modules/ /app/packages/shared-modules/
COPY --from=builder-core /app/packages/ui/ /app/packages/ui/

COPY --from=builder-core /app/backend/config/ /app/backend/config/
COPY --from=builder-core /app/packages/observability/ /app/packages/observability/
COPY --from=builder-core /app/packages/desktop-bridge/ /app/packages/desktop-bridge/
COPY --from=builder-core /app/packages/portable-file/ /app/packages/portable-file/
COPY --from=builder-core /app/packages/base-types/ /app/packages/base-types/
COPY --from=builder-core /app/packages/lib/ /app/packages/lib/
COPY --from=builder-core /app/backend/backend-shared/ /app/backend/backend-shared/
COPY --from=builder-core /app/packages/base-plugin/ /app/packages/base-plugin/
COPY --from=builder-core /app/packages/video/ /app/packages/video/
COPY --from=builder-core /app/packages/media-picker/ /app/packages/media-picker/
COPY --from=builder-core /app/packages/ai-chat/ /app/packages/ai-chat/
COPY --from=builder-core /app/packages/layout/ /app/packages/layout/
COPY backend/db/ /app/backend/db/

COPY --from=builder-client /app/apps/project/package.json /app/apps/project/
COPY --from=builder-client /app/apps/project/dist/ /app/apps/project/dist/
COPY --from=builder-client /app/apps/remote/package.json /app/apps/remote/
COPY --from=builder-client /app/apps/remote/dist/ /app/apps/remote/dist/
COPY --from=builder-client /app/apps/remote/.env.production /app/apps/remote/
COPY --from=builder-client /app/apps/renderer/package.json /app/apps/renderer/
COPY --from=builder-client /app/apps/renderer/dist/ /app/apps/renderer/dist/
COPY --from=builder-client /app/apps/renderer/.env.production /app/apps/renderer/
COPY --from=builder-client /app/apps/homepage/package.json /app/apps/homepage/package.json
COPY --from=builder-client /app/apps/homepage/dist/ /app/apps/homepage/dist/

COPY --from=builder-server /app/backend/server/package.json /app/backend/server/
COPY --from=builder-server /app/backend/server/postgraphile.tags.jsonc /app/backend/server/
COPY --from=builder-server /app/backend/server/.env.production /app/backend/server/
COPY --from=builder-server /app/backend/server/dist/ /app/backend/server/dist/
COPY --from=builder-server /app/backend/server/scripts/ /app/backend/server/scripts/
COPY --from=builder-server /app/backend/server/public/ /app/backend/server/public/
# Copy for linux install script
COPY native-apps/desktop-screen/install.sh /app/backend/server/public/install.sh
COPY --from=builder-server /app/backend/worker/package.json /app/backend/worker/
COPY --from=builder-server /app/backend/worker/crontab /app/backend/worker/
COPY --from=builder-server /app/backend/worker/assets/ /app/backend/worker/assets/
COPY --from=builder-server /app/backend/worker/templates/ /app/backend/worker/templates/
COPY --from=builder-server /app/backend/worker/dist/ /app/backend/worker/dist/

COPY --from=builder-plugin /app/plugins/embed/package.json /app/plugins/embed/
COPY --from=builder-plugin /app/plugins/embed/dist/ /app/plugins/embed/dist/
COPY --from=builder-plugin /app/plugins/embed/out/ /app/plugins/embed/out/
COPY --from=builder-plugin /app/plugins/timer/package.json /app/plugins/timer/
COPY --from=builder-plugin /app/plugins/timer/dist/ /app/plugins/timer/dist/
COPY --from=builder-plugin /app/plugins/timer/out/ /app/plugins/timer/out/
COPY --from=builder-plugin /app/plugins/slides/package.json /app/plugins/slides/
COPY --from=builder-plugin /app/plugins/slides/dist/ /app/plugins/slides/dist/
COPY --from=builder-plugin /app/plugins/slides/out/ /app/plugins/slides/out/
COPY --from=builder-plugin /app/plugins/slides/migrations/ /app/plugins/slides/migrations/
COPY --from=builder-plugin /app/plugins/lyrics-presenter/package.json /app/plugins/lyrics-presenter/
COPY --from=builder-plugin /app/plugins/lyrics-presenter/dist/ /app/plugins/lyrics-presenter/dist/
COPY --from=builder-plugin /app/plugins/lyrics-presenter/out/ /app/plugins/lyrics-presenter/out/
COPY --from=builder-plugin /app/plugins/lyrics-presenter/migrations/ /app/plugins/lyrics-presenter/migrations/
COPY --from=builder-plugin /app/plugins/audio-recorder/package.json /app/plugins/audio-recorder/
COPY --from=builder-plugin /app/plugins/audio-recorder/dist/ /app/plugins/audio-recorder/dist/
COPY --from=builder-plugin /app/plugins/audio-recorder/out/ /app/plugins/audio-recorder/out/
COPY --from=builder-plugin /app/plugins/video-player/package.json /app/plugins/video-player/
COPY --from=builder-plugin /app/plugins/video-player/dist/ /app/plugins/video-player/dist/
COPY --from=builder-plugin /app/plugins/video-player/out/ /app/plugins/video-player/out/
COPY --from=builder-plugin /app/plugins/radio/package.json /app/plugins/radio/
COPY --from=builder-plugin /app/plugins/radio/dist/ /app/plugins/radio/dist/
COPY --from=builder-plugin /app/plugins/radio/out/ /app/plugins/radio/out/
COPY --from=builder-plugin /app/plugins/radio/migrations/ /app/plugins/radio/migrations/
COPY --from=builder-plugin /app/plugins/worship-pads/package.json /app/plugins/worship-pads/
COPY --from=builder-plugin /app/plugins/worship-pads/dist/ /app/plugins/worship-pads/dist/
COPY --from=builder-plugin /app/plugins/worship-pads/out/ /app/plugins/worship-pads/out/
COPY --from=builder-plugin /app/plugins/bible/package.json /app/plugins/bible/
COPY --from=builder-plugin /app/plugins/bible/dist/ /app/plugins/bible/dist/
COPY --from=builder-plugin /app/plugins/bible/out/ /app/plugins/bible/out/
COPY --from=builder-plugin /app/plugins/bible/migrations/ /app/plugins/bible/migrations/
COPY --from=builder-plugin /app/plugins/screen-share/package.json /app/plugins/screen-share/
COPY --from=builder-plugin /app/plugins/screen-share/dist/ /app/plugins/screen-share/dist/
COPY --from=builder-plugin /app/plugins/screen-share/out/ /app/plugins/screen-share/out/
COPY --from=builder-plugin /app/plugins/slido/package.json /app/plugins/slido/
COPY --from=builder-plugin /app/plugins/slido/dist/ /app/plugins/slido/dist/
COPY --from=builder-plugin /app/plugins/slido/out/ /app/plugins/slido/out/

# Shared args shouldn't be overridable at runtime (because they're baked into
# the built JS).
#
# Further, they aren't available in ENTRYPOINT (because it's at runtime), so
# push them to a .env file that we can source from ENTRYPOINT.
RUN echo -e "NODE_ENV=$NODE_ENV\nROOT_URL=$ROOT_URL" > /app/.env

################################################################################
# Build stage FINAL - COPY everything

FROM node:24.15.0-alpine3.23

# Install dumbpipe
ARG DUMBPIPE_VERSION=v0.39.0
RUN set -eu; \
    apk add --no-cache curl; \
    curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors \
      "https://github.com/n0-computer/dumbpipe/releases/download/${DUMBPIPE_VERSION}/dumbpipe-${DUMBPIPE_VERSION}-linux-x86_64.tar.gz" \
      -o /tmp/dumbpipe.tar.gz; \
    mkdir -p /tmp/dumbpipe-extract; \
    tar xzf /tmp/dumbpipe.tar.gz -C /tmp/dumbpipe-extract; \
    mv /tmp/dumbpipe-extract/dumbpipe /usr/local/bin/dumbpipe; \
    chmod 755 /usr/local/bin/dumbpipe; \
    rm -rf /tmp/dumbpipe.tar.gz /tmp/dumbpipe-extract; \
    apk del curl

EXPOSE $PORT
WORKDIR /app/

COPY --from=clean /app/ /app/

# Import our shared args
ARG PORT
ARG NODE_ENV
ARG ROOT_URL
ARG TARGET

LABEL description="TheOpenPresenter $TARGET"

# You might want to disable GRAPHILE_TURBO if you have issues
ENV GRAPHILE_TURBO=1 TARGET=$TARGET PORT=$PORT
ENV DATABASE_HOST="pg"
ENV DATABASE_NAME="theopenpresenter_db"
ENV DATABASE_OWNER="${DATABASE_NAME}"
ENV DATABASE_VISITOR="${DATABASE_NAME}_visitor"
ENV DATABASE_AUTHENTICATOR="${DATABASE_NAME}_authenticator"

# Entrypoint last so that we can run `sh` in previous build steps for debugging
ENTRYPOINT [ "sh", "-c", "yarn $TARGET start" ]
