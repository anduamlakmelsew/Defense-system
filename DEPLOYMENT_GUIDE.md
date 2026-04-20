# 🚀 SOC System Deployment Guide

Complete deployment guide for the Blue Team SOC system with real log ingestion capabilities.

## Overview

This guide covers deploying the SOC system in production with:
- Real-time log monitoring from system logs
- Persistent PostgreSQL database
- Scalable backend API
- React dashboard
- Log collector agent

## Prerequisites

### System Requirements
- **OS**: Linux (Ubuntu 20.04+ recommended)
- **RAM**: 4GB minimum, 8GB recommended
- **Storage**: 20GB minimum for logs and database
- **Network**: Internet access for dependencies

### Software Dependencies
- **Node.js**: 18.x or higher
- **PostgreSQL**: 14.x or higher
- **Docker & Docker Compose**: Latest stable
- **Git**: For cloning the repository

### Permissions
- **Root access**: Required for log file monitoring
- **Firewall**: Ports 3001 (backend), 5173 (frontend), 5432 (database)

## Installation Steps

### 1. System Preparation

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Logout and login to apply docker group changes
```

### 2. Clone and Setup

```bash
# Clone repository
git clone <repository-url>
cd blue-team-soc

# Make scripts executable
chmod +x *.sh
chmod +x backend/agent/*.sh
```

### 3. Database Setup

```bash
# Start PostgreSQL with Docker
docker-compose up -d postgres

# Wait for database to be ready
sleep 10

# Setup database schema
./setup-database.sh
```

### 4. Backend Configuration

```bash
cd backend

# Install dependencies
npm install

# Configure environment
cp .env.example .env

# Edit .env file with your settings
nano .env
```

**Backend Environment Variables:**
```env
PORT=3001
DB_HOST=localhost
DB_PORT=5432
DB_NAME=blueteam
DB_USER=blueteam
DB_PASSWORD=blueteam123
NODE_ENV=production
```

### 5. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Build for production
npm run build
```

### 6. Log Collector Agent Setup

```bash
cd backend/agent

# Install agent dependencies
./install.sh

# Configure agent
cp config.example.json config.json

# Edit configuration
nano config.json
```

**Agent Configuration:**
```json
{
  "backend_url": "http://localhost:3001",
  "agent_id": "production-log-collector",
  "batch_size": 50,
  "batch_timeout": 5000,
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

## Production Deployment

### Option 1: Systemd Services (Recommended)

#### Backend Service

Create `/etc/systemd/system/soc-backend.service`:

```ini
[Unit]
Description=SOC Backend API
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=soc
Group=soc
WorkingDirectory=/opt/soc/backend
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

# Security settings
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/soc

[Install]
WantedBy=multi-user.target
```

#### Log Collector Service

Create `/etc/systemd/system/soc-log-collector.service`:

```ini
[Unit]
Description=SOC Log Collector Agent
After=network.target soc-backend.service
Wants=soc-backend.service

[Service]
Type=simple
User=root
Group=root
WorkingDirectory=/opt/soc/backend/agent
ExecStart=/usr/bin/node logCollector.js --config config.json
Restart=always
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

#### Frontend Service (with nginx)

Install nginx:
```bash
sudo apt install nginx
```

Create `/etc/nginx/sites-available/soc-dashboard`:

```nginx
server {
    listen 80;
    server_name your-domain.com;
    
    root /opt/soc/frontend/dist;
    index index.html;
    
    # Frontend static files
    location / {
        try_files $uri $uri/ /index.html;
    }
    
    # Backend API proxy
    location /api/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
    
    # WebSocket proxy for real-time updates
    location /socket.io/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/soc-dashboard /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

#### Deploy and Start Services

```bash
# Create SOC user
sudo useradd -r -s /bin/false soc

# Copy files to production location
sudo mkdir -p /opt/soc
sudo cp -r . /opt/soc/
sudo chown -R soc:soc /opt/soc
sudo chmod +x /opt/soc/backend/agent/logCollector.js

# Enable and start services
sudo systemctl enable soc-backend soc-log-collector nginx
sudo systemctl start soc-backend soc-log-collector nginx

# Check status
sudo systemctl status soc-backend soc-log-collector nginx
```

### Option 2: Docker Deployment

Create `docker-compose.prod.yml`:

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:14
    environment:
      POSTGRES_DB: blueteam
      POSTGRES_USER: blueteam
      POSTGRES_PASSWORD: blueteam123
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./database/init.sql:/docker-entrypoint-initdb.d/init.sql
    ports:
      - "5432:5432"
    restart: unless-stopped

  backend:
    build: ./backend
    environment:
      NODE_ENV: production
      DB_HOST: postgres
      DB_PORT: 5432
      DB_NAME: blueteam
      DB_USER: blueteam
      DB_PASSWORD: blueteam123
    ports:
      - "3001:3001"
    depends_on:
      - postgres
    restart: unless-stopped

  frontend:
    build: ./frontend
    ports:
      - "80:80"
    depends_on:
      - backend
    restart: unless-stopped

  log-collector:
    build: ./backend/agent
    environment:
      NODE_ENV: production
    volumes:
      - /var/log:/var/log:ro
      - ./backend/agent/config.json:/app/config/config.json
    depends_on:
      - backend
    restart: unless-stopped
    privileged: true  # Required for log file access

volumes:
  postgres_data:
```

Deploy with Docker:
```bash
# Build and start all services
docker-compose -f docker-compose.prod.yml up -d

# Check logs
docker-compose -f docker-compose.prod.yml logs -f
```

## Security Configuration

### 1. Firewall Setup

```bash
# Allow SSH
sudo ufw allow ssh

# Allow HTTP/HTTPS
sudo ufw allow 80
sudo ufw allow 443

# Allow backend (if external access needed)
sudo ufw allow 3001

# Enable firewall
sudo ufw enable
```

### 2. SSL/TLS (Production)

Install Certbot for Let's Encrypt:
```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

### 3. Database Security

```bash
# Secure PostgreSQL
sudo -u postgres psql <<EOF
ALTER USER blueteam WITH PASSWORD 'your-strong-password';
EOF

# Update backend .env with new password
```

### 4. Log Rotation

Create `/etc/logrotate.d/soc-logs`:

```
/var/log/soc/*.log {
    daily
    rotate 30
    compress
    delaycompress
    missingok
    notifempty
    create 644 soc soc
    postrotate
        systemctl reload soc-backend soc-log-collector
    endscript
}
```

## Monitoring and Maintenance

### 1. Health Checks

Create monitoring script `/opt/soc/health-check.sh`:

```bash
#!/bin/bash

# Check backend health
if ! curl -f http://localhost:3001/api/stats >/dev/null 2>&1; then
    echo "Backend health check failed"
    systemctl restart soc-backend
fi

# Check database connection
if ! pg_isready -h localhost -p 5432 -U blueteam >/dev/null 2>&1; then
    echo "Database health check failed"
fi

# Check log collector
if ! pgrep -f "logCollector.js" >/dev/null; then
    echo "Log collector not running"
    systemctl restart soc-log-collector
fi
```

Add to crontab:
```bash
# Run health check every 5 minutes
*/5 * * * * /opt/soc/health-check.sh
```

### 2. Log Management

Monitor disk usage:
```bash
# Check log sizes
du -sh /var/log/*

# Monitor SOC logs
tail -f /var/log/syslog | grep soc
journalctl -u soc-backend -f
journalctl -u soc-log-collector -f
```

### 3. Performance Monitoring

```bash
# Monitor system resources
htop

# Monitor database performance
sudo -u postgres psql blueteam -c "SELECT * FROM pg_stat_activity;"

# Monitor network connections
netstat -tulpn | grep :3001
```

## Troubleshooting

### Common Issues

1. **Permission Denied on Log Files**
   ```bash
   # Check log file permissions
   ls -la /var/log/auth.log
   
   # Add user to adm group
   sudo usermod -a -G adm soc
   ```

2. **Database Connection Failed**
   ```bash
   # Check PostgreSQL status
   sudo systemctl status postgresql
   
   # Test connection
   psql -h localhost -U blueteam -d blueteam
   ```

3. **High Memory Usage**
   ```bash
   # Monitor memory usage
   free -h
   
   # Restart services if needed
   sudo systemctl restart soc-backend soc-log-collector
   ```

4. **Log Collector Not Receiving Logs**
   ```bash
   # Check log file activity
   tail -f /var/log/auth.log
   
   # Check agent logs
   journalctl -u soc-log-collector -f
   ```

### Log Files

- **Backend**: `journalctl -u soc-backend`
- **Log Collector**: `journalctl -u soc-log-collector`
- **Nginx**: `/var/log/nginx/access.log`, `/var/log/nginx/error.log`
- **PostgreSQL**: `/var/log/postgresql/`

## Backup and Recovery

### Database Backup

```bash
# Create backup script
cat > /opt/soc/backup.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/opt/soc/backups"
DATE=$(date +%Y%m%d_%H%M%S)

mkdir -p $BACKUP_DIR
pg_dump -h localhost -U blueteam blueteam > $BACKUP_DIR/soc_backup_$DATE.sql
gzip $BACKUP_DIR/soc_backup_$DATE.sql

# Keep only last 7 days of backups
find $BACKUP_DIR -name "soc_backup_*.sql.gz" -mtime +7 -delete
EOF

chmod +x /opt/soc/backup.sh

# Add to crontab for daily backups
echo "0 2 * * * /opt/soc/backup.sh" | crontab -
```

### Restore Database

```bash
# Restore from backup
gunzip -c /opt/soc/backups/soc_backup_YYYYMMDD_HHMMSS.sql.gz | psql -h localhost -U blueteam blueteam
```

## Performance Tuning

### PostgreSQL Optimization

Edit `/etc/postgresql/14/main/postgresql.conf`:

```
# Memory settings
shared_buffers = 256MB
effective_cache_size = 1GB
work_mem = 4MB

# Connection settings
max_connections = 100

# Logging
log_min_duration_statement = 1000
```

### Backend Optimization

Set environment variables:
```env
NODE_ENV=production
UV_THREADPOOL_SIZE=16
```

## Scaling Considerations

### Horizontal Scaling

1. **Multiple Log Collectors**: Deploy agents on multiple servers
2. **Load Balancer**: Use nginx or HAProxy for backend API
3. **Database Clustering**: PostgreSQL streaming replication
4. **Caching**: Redis for session management and caching

### Vertical Scaling

1. **Increase Resources**: More RAM, CPU cores
2. **SSD Storage**: Faster disk I/O for database
3. **Network**: Higher bandwidth for log ingestion

---

## Support

For issues and questions:
1. Check the troubleshooting section above
2. Review system logs for error messages
3. Verify all services are running correctly
4. Test with the integration test: `node test-integration.js`