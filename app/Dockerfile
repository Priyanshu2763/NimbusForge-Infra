# syntax=docker/dockerfile:1
# Multi-stage build: separate dependency install from the final runtime image
# so the published image stays small and never includes devDependencies.

ARG NODE_VERSION=20

# -----------------------------------------------------------------------------
# Stage 1 — base
# Shared Node version and working directory for later stages.
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app

# -----------------------------------------------------------------------------
# Stage 2 — deps
# Install only production dependencies (lockfile ensures reproducible builds).
# -----------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# -----------------------------------------------------------------------------
# Stage 3 — production (runtime)
# Copy node_modules from deps + application source. No build step needed
# for plain JavaScript; this stage is what you run in Kubernetes/ECS/etc.
# -----------------------------------------------------------------------------
FROM base AS production
ENV NODE_ENV=production

# Bring in production node_modules only (not the whole deps stage filesystem).
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY public ./public

# Official Node image provides a non-root `node` user (better security default).
USER node

EXPOSE 3000

# Optional: container orchestrators can use this for restarts.
# Uses BusyBox wget included with Alpine-based Node images.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health > /dev/null || exit 1

# Start the HTTP server (same as `npm start` without invoking the shell for CMD).
CMD ["node", "src/server.js"]
