#!/bin/bash

# Stop any existing container
docker stop blueteam-db 2>/dev/null || true
docker rm blueteam-db 2>/dev/null || true

# Start PostgreSQL container
docker run -d \
  --name blueteam-db \
  -e POSTGRES_DB=blueteam \
  -e POSTGRES_USER=blueteam \
  -e POSTGRES_PASSWORD=blueteam123 \
  -p 5432:5432 \
  -v "$(pwd)/database/init.sql:/docker-entrypoint-initdb.d/init.sql" \
  postgres:15-alpine

echo "Waiting for PostgreSQL to start..."
sleep 5

# Check if container is running
if docker ps | grep -q blueteam-db; then
  echo "✅ PostgreSQL container started successfully"
  echo "Database: blueteam"
  echo "User: blueteam"
  echo "Password: blueteam123"
  echo "Port: 5432"
else
  echo "❌ Failed to start PostgreSQL container"
  docker logs blueteam-db
fi