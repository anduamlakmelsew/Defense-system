# 🛡️ Blue Team SOC — Real-Time Intrusion Detection System

A full-stack Security Operations Center (SOC) with real-time intrusion detection, **real log ingestion**, multi-agent simulation, persistent storage, and a live React dashboard.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  React Dashboard  (port 5173)                               │
│  Dashboard · Live Alerts · Agents · Blocked IPs             │
└──────────────────────┬──────────────────────────────────────┘
                       │  Socket.IO (real-time) + REST (history)
┌──────────────────────▼──────────────────────────────────────┐
│  Node.js Backend  (port 3001)                               │
│  Express API · Socket.IO · Detection Engine                 │
└──────────┬──────────────────────────────┬───────────────────┘
           │                              │
    ┌──────▼──────┐               ┌───────▼──────┐
    │ PostgreSQL  │               │ Log Collector │
    │  Database   │               │    Agent      │
    └─────────────┘               └───────┬──────┘
                                          │
                                  ┌───────▼──────┐
                                  │ System Logs  │
                                  │ /var/log/*   │
                                  └──────────────┘
```

---

## 🆕 Real Log Ingestion

The system now supports **real system log monitoring** in addition to simulated attacks:

### Log Collector Agent
- **Real-time monitoring** of system log files
- **Batch processing** for efficient network usage  
- **Automatic retry** on network failures
- **Structured parsing** with IP/username extraction

### Monitored Log Sources
| Log File | Source | Description |
|----------|--------|-------------|
| `/var/log/auth.log` | `auth` | SSH logins, sudo commands, authentication |
| `/var/log/syslog` | `syslog` | System events, process logs |
| `/var/log/nginx/access.log` | `nginx` | Web server access logs (optional) |

### Quick Start with Real Logs
```bash
# Start complete system with log collector
sudo ./start-with-agent.sh

# Or start components separately:
# 1. Start backend + database
docker-compose up -d
cd backend && npm start

# 2. Start log collector (requires root for log access)
cd backend/agent
sudo node logCollector.js

# 3. Start frontend
cd frontend && npm run dev
```

### 🎯 Attack Lab Environment
```bash
# Start safe attack lab with vulnerable applications
./start-attack-lab.sh

# Access points:
# - Attack Lab Portal: http://localhost:9000
# - OWASP Juice Shop: http://localhost:3002  
# - DVWA: http://localhost:8080
# - SOC Dashboard: http://localhost:3000

# Run attack demonstrations
./demo-attacks.sh

# Test lab functionality
./test-attack-lab.sh
```

---

## Detection Modules

| Module | Trigger | Enhanced Features |
|---|---|---|
| **SSH Brute Force** | 5+ failed SSH attempts from same IP in 60s | Sliding window, cooldowns, root login detection |
| **Suspicious Login** | Root/admin SSH login | Real-time auth.log parsing |
| **Privilege Escalation** | Dangerous sudo command or 3+ sudo failures in 5min | 50+ dangerous commands, critical command detection |
| **SQL Injection** | SQLi patterns in web request URL | Advanced regex patterns, multiple injection types |
| **XSS Attack** | Script injection patterns in web request | Event handlers, JavaScript protocols, DOM manipulation |
| **Path Traversal** | `../` and `/etc/passwd` patterns | URL encoding, null bytes, Windows paths |
| **DoS Flood** | 100+ requests from same IP in 10s | Multi-tier thresholds, burst detection, pattern analysis |
| **Port Scan** | 15+ unique ports probed from same IP in 30s | Enhanced with real log parsing |
| **File Integrity** | Modification/deletion of critical system files | Real-time monitoring |
| **Reverse Shell** | Bash/nc reverse shell patterns in syslog | Multiple shell types, obfuscation detection |

## 🗄️ **Enhanced Database System**
- **Singleton connection pool** - Optimized PostgreSQL configuration
- **Retry logic** - Automatic retry for failed operations (up to 2 attempts)
- **Connection monitoring** - Real-time pool statistics and health checks
- **Query debouncing** - Prevents database flooding from high-frequency operations
- **Batch processing** - Efficient alert persistence with transaction safety
- **Performance metrics** - Comprehensive monitoring and alerting

### **Database Configuration**
```javascript
// Optimized pool settings
max: 10,                        // Maximum connections
idleTimeoutMillis: 30000,       // 30s idle timeout
connectionTimeoutMillis: 2000,  // 2s connection timeout
```

### **Health Monitoring**
```bash
# Check database health
curl http://localhost:4000/api/health/db

# Get detailed statistics  
curl http://localhost:4000/api/health/db/stats

# Test database connection
node test-db-connection.js
```

---

## Log Collector Agent

The log collector agent monitors real system logs and sends them to the SOC backend for analysis.

### Installation & Setup

```bash
# Install agent dependencies
cd backend/agent
npm install

# Configure the agent
cp config.example.json config.json
# Edit config.json with your settings

# Run the agent (requires root for log access)
sudo node logCollector.js
```

### Configuration

Create `backend/agent/config.json`:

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
    },
    {
      "path": "/var/log/syslog", 
      "source": "syslog",
      "optional": false
    },
    {
      "path": "/var/log/nginx/access.log",
      "source": "nginx",
      "optional": true
    }
  ]
}
```

### Running as a Service

Create `/etc/systemd/system/soc-log-collector.service`:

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

```bash
sudo systemctl enable soc-log-collector
sudo systemctl start soc-log-collector
```

### Testing the Agent

```bash
# Test with sample logs
cd backend/agent
node test-agent.js

# Generate test SSH attempts
echo "$(date '+%b %d %H:%M:%S') $(hostname) sshd[$$]: Failed password for testuser from 192.168.1.100 port 22 ssh2" | sudo tee -a /var/log/auth.log
```

---

## Quick Start

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- npm

### 1. Database Setup

```bash
# Create database and user
psql -U postgres <<EOF
CREATE USER blueteam WITH PASSWORD 'blueteam123';
CREATE DATABASE blueteam OWNER blueteam;
EOF
```

### 2. Backend

```bash
cd backend
cp .env.example .env        # edit DB_HOST if needed (default: localhost)
npm install
node server.js
```

The server will:
- Connect to PostgreSQL
- Run migrations (create tables + indexes automatically)
- Start on http://localhost:4000

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                 # starts on http://localhost:3000
```

### 4. Multi-Agent Simulation

In a separate terminal:

```bash
cd backend
node scripts/simulateAgents.js
```

Configuration via env vars:

```bash
NUM_AGENTS=5 MIN_INTERVAL=3000 MAX_INTERVAL=8000 node scripts/simulateAgents.js
```

| Variable | Default | Description |
|---|---|---|
| `NUM_AGENTS` | 5 | Number of concurrent agents |
| `MIN_INTERVAL` | 5000 | Min ms between attacks per agent |
| `MAX_INTERVAL` | 10000 | Max ms between attacks per agent |
| `RUN_DURATION` | 0 | Total ms to run (0 = forever) |
| `SIM_PORT` | 4001 | HTTP port for simulation process |

---

## Docker

```bash
docker-compose up --build
```

Services:
- Frontend: http://localhost:3000
- Backend API: http://localhost:4000
- PostgreSQL: localhost:5432

---

## REST API

### Alerts

```
GET  /api/alerts
     ?agent_id=agent-web-01
     &attack_type=ssh_brute_force
     &severity=critical
     &from=2024-01-01T00:00:00Z
     &to=2024-01-02T00:00:00Z
     &acknowledged=false
     &limit=50
     &offset=0

Response: { data: Alert[], total: number, limit: number, offset: number }

PATCH /api/alerts/:id/acknowledge
GET   /api/alerts/stats          → same as /api/stats
```

### Agents

```
GET /api/agents           → all agents with counters
GET /api/agents/:id       → agent detail + recent alerts + attack breakdown
```

### Stats

```
GET /api/stats                    → summary counters
GET /api/stats/timeline           → alert frequency over time
    ?hours=24&bucket=hour|day
    &agent_id=...&attack_type=...
GET /api/stats/by-agent           → per-agent counts
GET /api/stats/by-type            → per-attack-type counts
GET /api/stats/by-severity        → per-severity counts
GET /api/stats/top-ips            → most active attacker IPs
    ?hours=24&limit=10
```

### Example Responses

**GET /api/stats**
```json
{
  "total_alerts": 1247,
  "total_logs": 8432,
  "blocked_ips": 12,
  "open_incidents": 34,
  "active_agents": 5,
  "alerts_last_hour": 87,
  "alerts_by_type": [
    { "attack_type": "ssh_brute_force", "count": 312 },
    { "attack_type": "dos_flood", "count": 198 }
  ],
  "alerts_by_severity": [
    { "severity": "critical", "count": 445 },
    { "severity": "high", "count": 389 }
  ]
}
```

**GET /api/agents**
```json
[
  {
    "agent_id": "agent-web-01",
    "hostname": "web-server-01",
    "ip_address": "10.0.1.10",
    "role": "Web Server",
    "total_alerts": 287,
    "critical_count": 45,
    "high_count": 112,
    "medium_count": 89,
    "low_count": 41,
    "first_seen": "2024-01-15T10:00:00Z",
    "last_seen": "2024-01-15T14:32:00Z"
  }
]
```

**GET /api/alerts (paginated)**
```json
{
  "data": [
    {
      "id": "1705318320000-abc123",
      "attack_type": "ssh_brute_force",
      "ip_address": "192.168.100.5",
      "severity": "high",
      "timestamp": "2024-01-15T14:32:00Z",
      "description": "SSH brute force: 8 failed attempts from 192.168.100.5 within 60s",
      "agent_id": "agent-web-01",
      "raw_log": "Failed password for root from 192.168.100.5 port 54321 ssh2",
      "acknowledged": false
    }
  ],
  "total": 1247,
  "limit": 50,
  "offset": 0
}
```

---

## Project Structure

```
├── backend/
│   ├── server.js                    # Entry point
│   ├── .env                         # DB + server config
│   ├── src/
│   │   ├── app.js                   # Express app
│   │   ├── config/db.js             # PostgreSQL pool + migrations
│   │   ├── controllers/             # Request handlers
│   │   │   ├── alertsController.js
│   │   │   ├── agentsController.js
│   │   │   ├── statsController.js
│   │   │   ├── logsController.js
│   │   │   ├── blockedIpsController.js
│   │   │   └── incidentsController.js
│   │   ├── routes/                  # Express routers
│   │   ├── services/
│   │   │   ├── detection/           # 8 detection modules + engine
│   │   │   ├── parser/logParser.js  # Log line → structured object
│   │   │   └── response/            # Auto-block IPs, create incidents
│   │   ├── utils/
│   │   │   ├── alertEmitter.js      # Build + persist + emit alerts
│   │   │   └── agentRegistry.js     # Agent pool + attack generators
│   │   └── websocket/socketServer.js
│   └── scripts/
│       └── simulateAgents.js        # Multi-agent simulation
├── frontend/
│   └── src/
│       ├── App.jsx                  # Root: tabs, socket, data fetching
│       └── components/
│           ├── Dashboard.jsx        # Stats + recent alerts + trend chart
│           ├── AlertsFeed.jsx       # Filterable alert table
│           ├── AgentsView.jsx       # Per-agent detail + charts
│           ├── TrendChart.jsx       # Pure SVG stacked bar chart
│           ├── BlockedIps.jsx       # Blocked IP management
│           └── Stats.jsx            # Summary stat cards
├── database/
│   └── init.sql                     # Schema + indexes (idempotent)
└── docker-compose.yml
```

---

## Socket.IO Events

| Event | Direction | Payload |
|---|---|---|
| `new_alert` | server → client | Alert object |
| `ip_blocked` | server → client | `{ ip, reason, timestamp }` |

Connect from React:
```js
import { io } from 'socket.io-client'
const socket = io('http://localhost:4000')
socket.on('new_alert', (alert) => console.log(alert))
```

---

## Environment Variables

```env
# backend/.env
PORT=4000
DB_HOST=localhost      # use "db" for Docker Compose
DB_PORT=5432
DB_NAME=blueteam
DB_USER=blueteam
DB_PASSWORD=blueteam123
```
