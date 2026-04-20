#!/bin/bash

# Log Collector Agent Installation Script

set -e

echo "🔧 Installing SOC Log Collector Agent"
echo "===================================="

# Check if Node.js is installed
if ! command -v node >/dev/null 2>&1; then
    echo "❌ Node.js is required but not installed"
    echo "💡 Install Node.js from https://nodejs.org/"
    exit 1
fi

echo "✅ Node.js found: $(node --version)"

# Check if npm is installed
if ! command -v npm >/dev/null 2>&1; then
    echo "❌ npm is required but not installed"
    exit 1
fi

echo "✅ npm found: $(npm --version)"

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

# Create config if it doesn't exist
if [ ! -f "config.json" ]; then
    echo ""
    echo "📝 Creating configuration file..."
    cp config.example.json config.json
    echo "✅ Created config.json from example"
    echo "💡 Edit config.json to customize settings"
else
    echo "⏭️  config.json already exists"
fi

# Check log file permissions
echo ""
echo "🔍 Checking log file access..."

LOG_FILES=(
    "/var/log/auth.log"
    "/var/log/syslog"
)

PERMISSION_ISSUES=0

for log_file in "${LOG_FILES[@]}"; do
    if [ -f "$log_file" ]; then
        if [ -r "$log_file" ]; then
            echo "✅ $log_file - readable"
        else
            echo "⚠️  $log_file - not readable (may need sudo)"
            PERMISSION_ISSUES=1
        fi
    else
        echo "⚠️  $log_file - not found"
    fi
done

# Optional log files
OPTIONAL_FILES=(
    "/var/log/nginx/access.log"
    "/var/log/apache2/access.log"
)

echo ""
echo "🔍 Checking optional log files..."

for log_file in "${OPTIONAL_FILES[@]}"; do
    if [ -f "$log_file" ]; then
        if [ -r "$log_file" ]; then
            echo "✅ $log_file - available and readable"
        else
            echo "⚠️  $log_file - found but not readable"
        fi
    else
        echo "ℹ️  $log_file - not found (optional)"
    fi
done

echo ""
echo "🎉 Installation complete!"
echo ""

if [ $PERMISSION_ISSUES -eq 1 ]; then
    echo "⚠️  Permission Issues Detected"
    echo "=============================="
    echo "Some log files require elevated permissions to read."
    echo ""
    echo "Solutions:"
    echo "1. Run the agent with sudo:"
    echo "   sudo node logCollector.js"
    echo ""
    echo "2. Add your user to the adm group:"
    echo "   sudo usermod -a -G adm \$USER"
    echo "   # Then log out and back in"
    echo ""
fi

echo "🚀 Usage:"
echo "========"
echo "# Test the agent"
echo "node test-agent.js"
echo ""
echo "# Run the agent"
echo "node logCollector.js"
echo ""
echo "# Run with custom config"
echo "node logCollector.js --config config.json"
echo ""
echo "# Run with elevated permissions"
echo "sudo node logCollector.js"
echo ""
echo "📖 See README.md for detailed documentation"