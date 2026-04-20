# 🎯 Attack Lab Environment - RUNNING

## ✅ Status: All Services Running

The attack lab environment is now active and ready for security testing.

## 🌐 Access Points

| Service | URL | Status | Purpose |
|---------|-----|--------|---------|
| **OWASP Juice Shop** | http://localhost:3002 | ✅ Running | Modern vulnerable web app (OWASP Top 10) |
| **DVWA** | http://localhost:8080 | ✅ Running | Classic vulnerable PHP app |
| **Lab Portal** | http://localhost:9000 | ✅ Running | Unified access to all lab apps |

## 🔐 Default Credentials

### DVWA
- Username: `admin`
- Password: `password`

### SOC Dashboard (when running)
- Username: `admin`
- Password: `admin123`

## 🎯 Quick Start Testing

### 1. Access Juice Shop (Port 3002)
```bash
# Open in browser
http://localhost:3002

# Test attacks:
# - SQL Injection in search
# - XSS in product reviews
# - Authentication bypass
# - API vulnerabilities
```

### 2. Access DVWA (Port 8080)
```bash
# Open in browser
http://localhost:8080

# First time setup:
1. Click "Create / Reset Database"
2. Login with admin/password
3. Set security level (Low/Medium/High)
4. Test various vulnerabilities
```

### 3. Access Lab Portal (Port 9000)
```bash
# Unified dashboard
http://localhost:9000
```

## 🐳 Docker Management

### View Running Containers
```bash
docker-compose ps
```

### View Logs
```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f juice-shop
docker-compose logs -f dvwa
docker-compose logs -f lab-proxy
```

### Stop Attack Lab
```bash
docker-compose down
```

### Restart Attack Lab
```bash
docker-compose restart juice-shop dvwa dvwa-db lab-proxy
```

### Start Full System (including SOC)
```bash
# Note: Database port 5432 is already in use by local PostgreSQL
# Attack lab works independently without the main SOC backend

# To start just attack lab:
docker-compose up -d juice-shop dvwa dvwa-db lab-proxy
```

## 🔧 Troubleshooting

### Port Already in Use
If you get port conflicts:
```bash
# Check what's using the port
sudo lsof -i :3002  # Juice Shop
sudo lsof -i :8080  # DVWA
sudo lsof -i :9000  # Lab Proxy

# Stop conflicting service or change port in docker-compose.yml
```

### Container Won't Start
```bash
# Check logs
docker-compose logs [service-name]

# Rebuild container
docker-compose build [service-name]
docker-compose up -d [service-name]
```

### Reset Everything
```bash
# Stop and remove all containers, networks, volumes
docker-compose down -v

# Start fresh
docker-compose up -d juice-shop dvwa dvwa-db lab-proxy
```

## 🎓 Training Scenarios

### Scenario 1: SQL Injection
1. Open Juice Shop (http://localhost:3002)
2. Try SQL injection in search: `' OR 1=1--`
3. Monitor SOC dashboard for alerts (when backend is running)

### Scenario 2: Brute Force Attack
1. Open DVWA (http://localhost:8080)
2. Navigate to "Brute Force" section
3. Attempt multiple login failures
4. Check SOC for brute force detection

### Scenario 3: XSS Attack
1. Open Juice Shop
2. Submit XSS payload in product review
3. Observe detection in SOC dashboard

### Scenario 4: Port Scanning
```bash
# Simulate port scan
nmap -p 3002,8080,9000 localhost

# Check SOC for port scan detection
```

## 📊 Integration with SOC

The attack lab is designed to work with the Blue Team SOC system:

1. **Log Collection**: Lab log collector monitors vulnerable apps
2. **Detection**: SOC backend detects attacks in real-time
3. **Alerting**: Alerts appear in SOC dashboard
4. **Response**: Automated incident response triggers

### To Enable Full Integration
You need to start the SOC backend (requires fixing port 5432 conflict):

```bash
# Option 1: Stop local PostgreSQL
sudo systemctl stop postgresql

# Then start full system
docker-compose up -d

# Option 2: Change PostgreSQL port in docker-compose.yml
# Edit db service to use different port like 5433:5432
```

## 🛡️ Safety Notice

- All applications run in isolated Docker network
- No external network access from vulnerable apps
- Safe for local testing only
- DO NOT expose these ports to the internet
- DO NOT use in production environments

## 📝 Next Steps

1. ✅ Attack lab is running
2. ⏳ Start SOC backend (optional, requires fixing port conflict)
3. ⏳ Run attack simulations
4. ⏳ Monitor alerts in SOC dashboard
5. ⏳ Test incident response

---

**Current Status**: Attack lab ready for testing. SOC backend not running due to port 5432 conflict with local PostgreSQL.
