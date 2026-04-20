#!/bin/bash

# Blue Team SOC System Startup with Log Collector Agent
# This script starts the complete SOC system including real log ingestion

set -e

echo "🔵 Blue Team SOC System - Starting with Real Log Ingestion"
echo "============================================================"

# Check if running as root for log access
if [ "$EUID" -ne 0 ]; then
    echo "⚠️  Warning: Not running as root. Log collector may not access system logs."
    echo "💡 Consider running: sudo $0"
    echo ""
fi

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check dependencies
echo "🔍 Checking dependencies..."

if ! command_exists docker; then
    echo "❌ Docker is required but not installed"
    exit 1
fi

if ! command_exists docker-compose; then
    echo "❌ Docker Compose is required but not installed"
    exit 1
fi

if ! command_exists node; then
    echo "❌ Node.js is required but not installed"
    exit 1
fi

echo "✅ Dependencies check passed"

# Start database
echo ""
echo "🗄️  Starting PostgreSQL database..."
if [ -f "docker-compose.yml" ]; then
    docker-compose up -d postgres
    echo "⏳ Waiting for database to be ready..."
    sleep 10
else
    echo "❌ docker-compose.yml not found"
    exit 1
fi

# Setup database
echo ""
echo "🔧 Setting up database..."
if [ -f "setup-database.sh" ]; then
    chmod +x setup-database.sh
    ./setup-database.sh
else
    echo "⚠️  setup-database.sh not found, skipping database setup"
fi

# Install backend dependencies
echo ""
echo "📦 Installing backend dependencies..."
cd backend
if [ ! -d "node_modules" ]; then
    npm install
fi

# Install agent dependencies
echo ""
echo "📦 Installing agent dependencies..."
cd agent
if [ ! -d "node_modules" ]; then
    npm install
fi
cd ..

# Start backend
echo ""
echo "🚀 Starting backend server..."
NODE_ENV=development npm start &
BACKEND_PID=$!
echo "Backend PID: $BACKEND_PID"

# Wait for backend to start
echo "⏳ Waiting for backend to start..."
sleep 5

# Check if backend is running
if ! curl -s http://localhost:3001/api/stats >/dev/null; then
    echo "❌ Backend failed to start"
    kill $BACKEND_PID 2>/dev/null || true
    exit 1
fi

echo "✅ Backend started successfully"

# Start frontend
echo ""
echo "🎨 Starting frontend..."
cd ../frontend
if [ ! -d "node_modules" ]; then
    npm install
fi

npm run dev &
FRONTEND_PID=$!
echo "Frontend PID: $FRONTEND_PID"
cd ..

# Start log collector agent
echo ""
echo "📡 Starting log collector agent..."
cd backend/agent

# Create runtime config if it doesn't exist
if [ ! -f "config.json" ]; then
    echo "📝 Creating agent configuration..."
    cp config.example.json config.json
fi

# Start the agent
NODE_ENV=development node logCollector.js &
AGENT_PID=$!
echo "Agent PID: $AGENT_PID"
cd ../..

# Display status
echo ""
echo "🎉 SOC System Started Successfully!"
echo "=================================="
echo "🌐 Frontend:  http://localhost:5173"
echo "🔧 Backend:   http://localhost:3001"
echo "🗄️  Database: localhost:5432"
echo "📡 Agent:     Running (PID: $AGENT_PID)"
echo ""
echo "📊 Default login: admin / admin123"
echo ""
echo "🔍 Monitoring logs:"
echo "   • /var/log/auth.log (SSH, authentication)"
echo "   • /var/log/syslog (system events)"
echo "   • /var/log/nginx/access.log (web logs, if available)"
echo ""
echo "💡 To test the system:"
echo "   1. Generate SSH login attempts"
echo "   2. Check the dashboard for real-time alerts"
echo "   3. View logs in the SOC interface"
echo ""
echo "🛑 Press Ctrl+C to stop all services"

# Cleanup function
cleanup() {
    echo ""
    echo "🛑 Shutting down SOC system..."
    
    echo "  Stopping agent..."
    kill $AGENT_PID 2>/dev/null || true
    
    echo "  Stopping frontend..."
    kill $FRONTEND_PID 2>/dev/null || true
    
    echo "  Stopping backend..."
    kill $BACKEND_PID 2>/dev/null || true
    
    echo "  Stopping database..."
    docker-compose down
    
    echo "✅ SOC system stopped"
    exit 0
}

# Set up signal handlers
trap cleanup SIGINT SIGTERM

# Wait for user interrupt
wait