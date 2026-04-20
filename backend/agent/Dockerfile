FROM node:18-alpine

# Install required packages for log monitoring
RUN apk add --no-cache \
    bash \
    curl \
    && rm -rf /var/cache/apk/*

# Create app directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY . .

# Create non-root user (though agent may need root for log access)
RUN addgroup -g 1001 -S nodejs && \
    adduser -S agent -u 1001 -G nodejs

# Create config directory
RUN mkdir -p /app/config && \
    chown -R agent:nodejs /app

# Copy default config
COPY config.example.json /app/config/config.json

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "console.log('Agent health check')" || exit 1

# Switch to non-root user (may need to override for log access)
USER agent

# Expose any ports if needed (none for this agent)
# EXPOSE 3000

# Default command
CMD ["node", "logCollector.js", "--config", "/app/config/config.json"]