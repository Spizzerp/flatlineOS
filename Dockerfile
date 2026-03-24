FROM node:20-bullseye-slim

WORKDIR /app

# Install OpenSSL (Bullseye has openssl 1.1.x which Prisma needs)
RUN apt-get update -y && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy backend package files
COPY services/backend/package*.json ./

# Install dependencies
RUN npm install

# Copy backend source code
COPY services/backend/ ./

# Generate Prisma client (for Phase 2/3 features)
RUN npx prisma generate

# Build TypeScript
RUN npm run build

# Expose port
EXPOSE 3002

# Start the server
CMD ["sh", "-c", "npx prisma db push --skip-generate && npm start"]
