# SOC Log Collector Agent

Real-time log collector agent that monitors system logs and sends them to the Blue Team SOC backend for security analysis.

## Features

- **Real-time monitoring** of system log files using tail functionality
- **Batch processing** for efficient network usage
- **Automatic retry** on network failures
- **Structured parsing** of log entries with IP and username extraction
- **Configurable** log sources and monitoring parameters
- **Graceful shutdown** handling

## Monitored Log Sources

| Log File | Source Type | Description | Required |
|----------|-------------|-------------|----------|
| `/var/log/auth.log` | `auth` | SSH logins, sudo commands, authentication events | Yes |
| `/var/log/syslog` | `syslog` | System events, process logs | Yes |
| `/var/log/nginx/access.log` | `nginx` | Web server access logs | Optional |

## Installation

1. Install dependencies:
```bash
cd backend/agent
npm install
```

2. Copy and configure the agent:
```bash
cp config.example.json config.json
# Edit config.json with your settings
```

## Usage

### Basic Usage
```bash
# Run with default configuration
node logCollector.js

# Run with custom configuration
node logCollector.js --config config.json
```

### Running as a Service

Create a systemd service file `/etc/systemd/system/soc-log-collector.service`:

```ini
[Unit]
Description=SOC Log Collector Agent
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/path/to/backend/agent
ExecStart=/usr/bin/node logCollector.js --config config.json
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl enable soc-log-collector
sudo systemctl start soc-log-collector
sudo systemctl status soc-log-collector
```

## Configuration

The agent uses a JSON configuration file with the following structure:

```json
{
  "backend_url": "http://localhost:3001",
  "agent_id": "log-collector-production",
  "batch_size": 20,
  "batch_timeout": 3000,
  "logs": [
    {
      "path": "/var/log/auth.log",
      "source": "auth",
      "optional": false
    }
  ]
}
```

### Configuration Options

- `backend_url`: URL of the SOC backend API
- `agent_id`: Unique identifier for this agent instance
- `batch_size`: Number of logs to batch before sending (default: 10)
- `batch_timeout`: Maximum time to wait before sending partial batch in ms (default: 5000)
- `logs`: Array of log file configurations

### Log Configuration

Each log entry supports:
- `path`: Full path to the log file
- `source`: Source type identifier (`auth`, `syslog`, `nginx`)
- `optional`: If true, agent continues if file doesn't exist

## Permissions

The agent needs read access to system log files. Typically requires running as root or adding the user to appropriate groups:

```bash
# Add user to adm group for log access
sudo usermod -a -G adm $USER

# Or run with sudo
sudo node logCollector.js
```

## Log Format

The agent sends logs to the backend in this format:

```json
{
  "logs": [
    {
      "agent_id": "log-collector-hostname",
      "source": "auth",
      "raw_log": "Dec 25 10:30:45 hostname sshd[1234]: Failed password for user from 192.168.1.100",
      "timestamp": "2024-12-25T10:30:45.000Z",
      "ip_address": "192.168.1.100"
    }
  ]
}
```

## Monitoring

The agent provides console output for monitoring:

```
🔍 Log Collector Agent starting...
📡 Backend: http://localhost:3001
🏷️  Agent ID: log-collector-hostname
👀 Monitoring: /var/log/auth.log (auth)
👀 Monitoring: /var/log/syslog (syslog)
✅ Log collector started successfully
📤 Sent 15 logs - 3 alerts generated
```

## Troubleshooting

### Permission Denied
```bash
# Check file permissions
ls -la /var/log/auth.log

# Run with appropriate permissions
sudo node logCollector.js
```

### Connection Refused
- Verify backend is running on configured URL
- Check firewall settings
- Verify network connectivity

### Log File Not Found
- Check if log files exist
- Verify paths in configuration
- Set `optional: true` for non-critical logs

## Development

### Testing with Sample Logs

Create test log entries:
```bash
# Generate auth log entries
echo "$(date '+%b %d %H:%M:%S') $(hostname) sshd[$$]: Failed password for testuser from 192.168.1.100 port 22 ssh2" | sudo tee -a /var/log/auth.log

# Monitor agent output
node logCollector.js
```

### Debug Mode

Set environment variable for verbose logging:
```bash
NODE_ENV=development node logCollector.js
```