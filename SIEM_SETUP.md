# Blue Team SIEM Platform - Setup Guide

This guide will help you set up and run the complete SIEM platform with all enhanced features.

## 🏗️ Architecture Overview

The SIEM platform consists of:

- **Frontend**: React dashboard with real-time updates
- **Backend**: Node.js API with Socket.IO for real-time communication
- **Database**: PostgreSQL with optimized schema
- **Log Agents**: Lightweight agents for log ingestion
- **Detection Engine**: 8 detection modules with correlation
- **Incident Management**: Full incident lifecycle management
- **External Alerting**: Email and webhook notifications

## 📋 Prerequisites

- Node.js 18+ and npm
- PostgreSQL 12+
- Git

## 🚀 Quick Start

### 1. Clone and Setup

```bash
git clone <repository-url>
cd blue-team-defense-system

# Install dependencies
cd backend && npm install
cd ../frontend && npm install
cd ../agent && npm install
```

### 2. Database Setup

```bash
# Start PostgreSQL (adjust for your system)
sudo systemctl start postgresql

# Create database and user
sudo -u postgres psql
CREATE DATABASE blueteam_siem;
CREATE USER blueteam WITH PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE blueteam_siem TO blueteam;
\q

# Initialize schema
cd backend
psql -h localhost -U blueteam -d blueteam_siem -f ../database/init.sql
```

### 3. Environment Configuration

Create `.env` files:

**backend/.env**:
```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=blueteam_siem
DB_USER=blueteam
DB_PASS=secure_password

# Server
PORT=4000
NODE_ENV=development

# JWT Secret (important for password hashing)
JWT_SECRET=your-super-secret-jwt-key-change-in-production

# Campaign Correlation
CAMPAIGN_WINDOW_MIN=10
CAMPAIGN_CLOSE_MIN=15

# External Alerting
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
FROM_EMAIL=siem@yourcompany.com
SOC_EMAIL=soc@yourcompany.com

# Webhooks
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK

# Rate Limiting
RATE_LIMIT_WINDOW=300000
RATE_LIMIT_MAX=10
WEBHOOK_TIMEOUT=10000
ALERT_MAX_RETRIES=3
```

**frontend/.env**:
```env
VITE_BACKEND_URL=http://localhost:4000
```

**agent/.env**:
```env
AGENT_ID=agent-001
BACKEND_URL=http://localhost:4000
LOG_PATHS=/var/log/auth.log,/var/log/syslog,/var/log/nginx/access.log
BATCH_SIZE=10
BATCH_TIMEOUT=5000
RETRY_DELAY=30000
MAX_RETRIES=5
```

### 4. Start Services

**Terminal 1 - Database**:
```bash
# Ensure PostgreSQL is running
sudo systemctl status postgresql
```

**Terminal 2 - Backend**:
```bash
cd backend
npm start
```

**Terminal 3 - Frontend**:
```bash
cd frontend
npm run dev
```

**Terminal 4 - Log Agent** (optional):
```bash
cd agent
npm run log-agent
```

**Terminal 5 - Attack Simulation**:
```bash
cd backend
node scripts/simulateAgents.js
```

### 5. Access the Platform

- **Dashboard**: http://localhost:3000
- **API**: http://localhost:4000
- **Health Check**: http://localhost:4000/api/health

**Default Login**:
- Username: `admin`
- Password: `admin123`

## 🔧 Configuration

### Detection Engine

The detection engine includes 8 modules:

1. **SSH Brute Force**: 5+ failed attempts in 60s
2. **Suspicious Login**: Root/admin SSH access
3. **Privilege Escalation**: Dangerous sudo commands
4. **SQL Injection**: SQLi pattern detection
5. **XSS Attack**: Script injection patterns
6. **DoS Flood**: 100+ requests in 10s
7. **Port Scanning**: 15+ ports in 30s
8. **File Integrity**: Critical file modifications

### Correlation Rules

Pre-configured rules in the database:

- **Multi-Stage Attack**: SSH brute force → privilege escalation
- **Coordinated Web Attack**: Multiple web attacks from different IPs
- **Reconnaissance Pattern**: Port scanning → web attacks

### Response Thresholds

Default automated responses:

- **Critical Alert Threshold**: 3+ critical alerts → block IPs
- **High Volume Attack**: 10+ total alerts → create incident
- **Sustained Attack**: 5+ high alerts → emit alert

## 📊 Features Overview

### 1. Log Ingestion System

- **Real-time log monitoring** with file watching
- **Batch processing** for efficiency
- **Retry logic** with exponential backoff
- **Multiple log sources** (auth.log, syslog, web logs)

### 2. Log Normalization & Enrichment

- **GeoIP lookup** for country identification
- **Threat intelligence** scoring
- **Structured field extraction** by log type
- **Automatic IP extraction** and validation

### 3. Incident Management

- **Full CRUD operations** for incidents
- **Status tracking** (open, investigating, resolved, closed)
- **Assignment and notes** management
- **Campaign linking** for context

### 4. Rule-Based Correlation

- **Configurable rules** stored in database
- **Time-window correlation** (default 10 minutes)
- **Multi-condition matching** (IP, agent, attack type)
- **Automatic incident creation** and severity escalation

### 5. External Alerting

- **Email notifications** via SMTP
- **Webhook support** (Slack, Discord, custom)
- **Rate limiting** to prevent spam
- **Retry logic** with failure tracking

### 6. Advanced Analytics

- **Anomaly detection** based on historical baselines
- **Risk scoring** (0-100) for alerts and campaigns
- **Statistical analysis** of hourly/daily patterns
- **Behavioral analysis** for agents and IPs

### 7. Network Visualization

- **Interactive network graph** showing attack topology
- **Real-time updates** with severity-based coloring
- **Node details** with connection information
- **Live vs historical** view modes

### 8. Enhanced Search

- **Full-text search** across alerts and logs
- **Advanced filtering** by multiple criteria
- **Optimized indexes** for performance
- **Highlighted results** for search terms

## 🔍 API Endpoints

### Core Endpoints

```
# Health Check
GET /api/health

# Authentication
POST /api/auth/login
POST /api/auth/logout
GET /api/auth/me

# Log Ingestion
POST /api/logs/ingest
GET /api/logs
GET /api/logs/search

# Alerts
GET /api/alerts
GET /api/alerts/search
PATCH /api/alerts/:id/acknowledge

# Incidents
GET /api/incidents
POST /api/incidents
GET /api/incidents/:id
PATCH /api/incidents/:id
DELETE /api/incidents/:id

# Campaigns
GET /api/campaigns
GET /api/campaigns/:id

# Agents
GET /api/agents
GET /api/agents/:id

# Blocked IPs
GET /api/blocked-ips
POST /api/blocked-ips
DELETE /api/blocked-ips/:id

# Statistics
GET /api/stats
GET /api/stats/timeline
GET /api/stats/by-agent
GET /api/stats/by-type

# Risk Scoring
GET /api/ml/risk
```

## 🔒 Security Features

### Authentication & Authorization

- **JWT-based authentication**
- **Role-based access control** (Admin, Analyst, Viewer)
- **Session management** with automatic logout
- **Password hashing** with bcrypt

### Data Protection

- **SQL injection prevention** with parameterized queries
- **Input validation** and sanitization
- **Rate limiting** on API endpoints
- **CORS configuration** for cross-origin requests

### Audit Trail

- **All actions logged** with timestamps
- **User activity tracking**
- **Incident response logging**
- **Configuration change tracking**

## 📈 Performance Optimization

### Database

- **Optimized indexes** on frequently queried columns
- **Partitioning** for large tables (logs, alerts)
- **Connection pooling** for efficient resource usage
- **Query optimization** with EXPLAIN analysis

### Caching

- **In-memory caching** for correlation rules
- **Campaign state caching** for real-time performance
- **Rate limiting cache** for external alerting
- **Baseline caching** for anomaly detection

### Real-time Updates

- **Socket.IO** for efficient real-time communication
- **Event-driven architecture** for scalability
- **Non-blocking operations** for high throughput
- **Batch processing** for log ingestion

## 🚨 Troubleshooting

### Common Issues

**Database Connection Failed**:
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Verify credentials
psql -h localhost -U blueteam -d blueteam_siem -c "SELECT 1;"
```

**Log Agent Not Connecting**:
```bash
# Check backend health
curl http://localhost:4000/api/health

# Verify log file permissions
ls -la /var/log/auth.log
```

**Frontend Not Loading**:
```bash
# Check if backend is running
curl http://localhost:4000/api/health

# Verify environment variables
cat frontend/.env
```

### Log Locations

- **Backend logs**: Console output
- **Database logs**: `/var/log/postgresql/`
- **System logs**: `/var/log/syslog`
- **Application logs**: Check console for errors

### Performance Monitoring

```sql
-- Check database performance
SELECT * FROM pg_stat_activity WHERE state = 'active';

-- Monitor table sizes
SELECT schemaname, tablename, pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) as size
FROM pg_tables WHERE schemaname = 'public' ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;

-- Check index usage
SELECT schemaname, tablename, indexname, idx_scan, idx_tup_read, idx_tup_fetch
FROM pg_stat_user_indexes ORDER BY idx_scan DESC;
```

## 🔄 Maintenance

### Regular Tasks

**Daily**:
- Monitor disk space for logs
- Check system performance
- Review critical alerts

**Weekly**:
- Update anomaly baselines
- Clean old logs (>30 days)
- Review correlation rules

**Monthly**:
- Database maintenance (VACUUM, ANALYZE)
- Update threat intelligence feeds
- Review user access permissions

### Backup Strategy

```bash
# Database backup
pg_dump -h localhost -U blueteam blueteam_siem > backup_$(date +%Y%m%d).sql

# Configuration backup
tar -czf config_backup_$(date +%Y%m%d).tar.gz backend/.env frontend/.env agent/.env
```

## 📚 Additional Resources

- **PostgreSQL Documentation**: https://www.postgresql.org/docs/
- **Node.js Best Practices**: https://nodejs.org/en/docs/guides/
- **React Documentation**: https://reactjs.org/docs/
- **Socket.IO Guide**: https://socket.io/docs/

## 🤝 Support

For issues and questions:

1. Check the troubleshooting section above
2. Review application logs for error messages
3. Verify all environment variables are set correctly
4. Ensure all services are running and accessible

The SIEM platform is now ready for production use with comprehensive security monitoring, incident management, and real-time alerting capabilities.