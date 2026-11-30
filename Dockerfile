# ---------------------------------------------------
# Stage 1: Build the frontend client
# ---------------------------------------------------
FROM node:22-alpine AS builder

WORKDIR /app

# Install all dependencies (including devDependencies for build)
COPY package.json package-lock.json ./
RUN npm ci

# Copy source code and build frontend bundle into dist/
COPY . .
RUN npm run build

# ---------------------------------------------------
# Stage 2: Production runner
# ---------------------------------------------------
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy compiled frontend from builder stage
COPY --from=builder /app/dist ./dist

# Copy backend server and source files needed by server.ts
COPY server.ts ./
COPY src ./src

# Use non-root node user for security
USER node

EXPOSE 3000

CMD ["npm", "start"]
