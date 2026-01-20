# Multi-stage build for AI Tutor Helper

# Stage 1: Build frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches

# Install pnpm and dependencies
RUN npm install -g pnpm@10.4.1
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build frontend
RUN pnpm build

# Stage 2: Production
FROM node:22-alpine
WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@10.4.1

# Copy package files
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy built frontend from builder
COPY --from=frontend-builder /app/dist ./dist
COPY --from=frontend-builder /app/client/dist ./client/dist

# Copy server code
COPY server ./server
COPY drizzle ./drizzle
COPY shared ./shared
COPY storage ./storage

# Expose port
EXPOSE 5000

# Set environment variables
ENV NODE_ENV=production
ENV PORT=5000

# Start the application
CMD ["pnpm", "start"]
