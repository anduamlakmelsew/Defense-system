#!/bin/bash
docker run --rm -d \
  --name blueteam-db \
  -e POSTGRES_DB=blueteam \
  -e POSTGRES_USER=blueteam \
  -e POSTGRES_PASSWORD=blueteam123 \
  -p 5432:5432 \
  postgres:15-alpine

echo "PostgreSQL started on port 5432"
echo "Database: blueteam, User: blueteam, Password: blueteam123"