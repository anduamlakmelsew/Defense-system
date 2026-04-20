#!/bin/bash

# Blue Team SOC - Attack Lab Startup Script
# Starts the complete SOC system with vulnerable applications for safe testing

set -e

echo "🛡️ Blue Team SOC - Attack Lab Environment"
echo "=========================================="
echo ""

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Check if docker-compose is available
if ! command -v docker-compose >/dev/null 2>&1; then
    echo "❌ docker-compose is not installed"
    exit 1
fi

echo "✅ Docker is running"
echo ""

# Stop any existing containers
echo "🛑 Stopping existing containers..."
docker-compose down --remove-orphans 2>/dev/null || true
echo ""

# Pull latest images
echo "📥 Pulling latest images..."
docker-compose pull --quiet
echo ""

# Build custom images
echo "🔨 Building custom images..."
docker-compose build --quiet
echo ""

# Start the lab environment
echo "🚀 Starting Attack Lab Environment..."
echo ""

# Start core services first
echo "  📊 Starting database..."
docker-compose up -d db

# Wait for database
echo "  ⏳ Waiting for database to be ready..."
sleep 10

# Start backend
echo "  🔧 Starting backend API..."
docker-compose up -d backend

# Wait for backend
echo "  ⏳ Waiting for backend to be ready..."
sleep 5

# Start frontend
echo "  🎨 Starting frontend dashboard..."
docker-compose up -d frontend

# Start vulnerable applications
echo "  🧃 Starting OWASP Juice Shop..."
docker-compose up -d juice-shop

echo "  🕷️  Starting DVWA..."
docker-compose up -d dvwa-db dvwa

# Start lab proxy and log collector
echo "  🔄 Starting lab proxy..."
docker-compose up -d lab-proxy

echo "  📡 Starting lab log collector..."
docker-compose up -d lab-log-collector

# Start simulation agents
echo "  🤖 Starting simulation agents..."
docker-compose up -d agent-1 agent-2 agent-3

echo ""
echo "🎉 Attack Lab Environment Started Successfully!"
echo "=============================================="
echo ""
echo "📊 Access Points:"
echo "  🛡️  SOC Dashboard:     http://localhost:3000"
echo "  🎯 Attack Lab Portal:  http://localhost:9000"
echo "  🧃 Juice Shop:         http://localhost:3002"
echo "  🕷️  DVWA:              http://localhost:8080"
echo "  🔧 Backend API:        http://localhost:4000"
echo ""
echo "🔐 Default Credentials:"
echo "  DVWA: admin / password"
echo "  SOC:  admin / admin123"
echo ""
echo "⚠️  SAFETY NOTICE:"
echo "  • All applications run in isolated Docker network"
echo "  • No external network access from vulnerable apps"
echo "  • Safe for local testing only"
echo ""
echo "🎯 Attack Testing:"
echo "  1. Open Attack Lab Portal: http://localhost:9000"
echo "  2. Choose a vulnerable application"
echo "  3. Perform attacks (SQLi, XSS, brute force)"
echo "  4. Monitor alerts in SOC Dashboard"
echo ""
echo "📋 Useful Commands:"
echo "  View logs:     docker-compose logs -f"
echo "  Stop lab:      docker-compose down"
echo "  Restart:       ./start-attack-lab.sh"
echo ""

# Function to check service health
check_service() {
    local service=$1
    local url=$2
    local name=$3
    
    if curl -s "$url" >/dev/null 2>&1; then
        echo "  ✅ $name is running"
    else
        echo "  ⚠️  $name may not be ready yet"
    fi
}

echo "🔍 Service Health Check:"
sleep 5
check_service "backend" "http://localhost:4000/api/stats" "Backend API"
check_service "frontend" "http://localhost:3000" "Frontend Dashboard"
check_service "juice-shop" "http://localhost:3002" "Juice Shop"
check_service "dvwa" "http://localhost:8080" "DVWA"
check_service "lab-proxy" "http://localhost:9000" "Lab Portal"

echo ""
echo "🚀 Ready for attack testing!"
echo "💡 Open http://localhost:9000 to start"

# Keep script running to show logs
echo ""
echo "📋 Live Container Status (Ctrl+C to exit):"
echo "=========================================="

# Function to show container status
show_status() {
    while true; do
        clear
        echo "🛡️ Blue Team SOC - Attack Lab Status"
        echo "===================================="
        echo ""
        docker-compose ps
        echo ""
        echo "📊 Resource Usage:"
        docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}" $(docker-compose ps -q) 2>/dev/null || true
        echo ""
        echo "Press Ctrl+C to exit status monitor"
        sleep 10
    done
}

# Trap Ctrl+C to cleanup
trap 'echo -e "\n🛑 Stopping status monitor..."; exit 0' INT

# Show status in background
show_status