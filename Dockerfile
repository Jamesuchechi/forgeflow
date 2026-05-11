FROM node:20-alpine AS base
WORKDIR /app

# Install dependencies
COPY package.json ./
RUN npm install --omit=dev

# Copy source
COPY config.js ./
COPY api/ ./api/
COPY agents/ ./agents/
COPY mcp/ ./mcp/
COPY memory/ ./memory/
COPY orchestrator/ ./orchestrator/

EXPOSE 3000

ENV NODE_ENV=production

CMD ["node", "api/server.js"]
