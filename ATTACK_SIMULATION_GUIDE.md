# 🚨 Attack Simulation & Results Guide

## ✅ System Status
- **Backend**: Running on http://localhost:4000
- **Frontend**: Running on http://localhost:3001  
- **Attack Simulation**: Running on http://localhost:4001
- **Database**: PostgreSQL (blueteam_siem) - Connected ✅

## 🎯 How to See Attack Simulation Results

### 1. **Real-Time Dashboard**
Open your browser and go to: **http://localhost:3001**

**Login Credentials:**
- **Admin**: `admin` / `admin123`
- **Analyst**: `analyst` / `analyst123`

### 2. **What You'll See in the Dashboard**

#### **Dashboard Tab**
- Real-time alert feed showing incoming attacks
- Agent status and activity metrics
- Risk scores and threat levels
- Live statistics and charts

#### **Alerts Tab**
- Complete list of all detected attacks
- Filter by severity (Critical, High, Medium, Low)
- Search by IP address, attack type, or agent
- Real-time updates via WebSocket

#### **Campaigns Tab**
- Correlated attack campaigns
- Multi-stage attack detection
- Campaign risk scores and timelines
- Automated incident creation

#### **Incidents Tab**
- Security incidents created from campaigns
- Incident management and tracking
- Assignment and resolution workflow
- Notes and investigation details

#### **Network Graph Tab**
- Visual representation of attack patterns
- Node relationships between agents and IPs
- Interactive graph with real-time updates
- Attack correlation visualization

### 3. **Current Attack Types Being Simulated**

The simulation is generating these attack types:

- **SSH Brute Force**: Multiple failed login attempts
- **Reverse Shell**: Command injection and shell attempts
- **DoS/Flood**: High-volume request flooding
- **SQL Injection**: Database attack attempts
- **Suspicious Logins**: Privileged user access from unusual IPs
- **Port Scanning**: Network reconnaissance
- **Web Attacks**: XSS, path traversal, etc.
- **Privilege Escalation**: Sudo/admin privilege attempts

### 4. **Real-Time Features**

- **Live Updates**: Dashboard updates automatically via WebSocket
- **Alert Correlation**: Related attacks are grouped into campaigns
- **Risk Scoring**: ML-based risk assessment (0-100 scale)
- **Automated Response**: Critical attacks trigger automatic IP blocking
- **External Alerting**: Email/webhook notifications for critical incidents

### 5. **API Endpoints for Testing**

You can also check the data via API:

```bash
# Get recent alerts
curl http://localhost:4000/api/alerts

# Get active campaigns  
curl http://localhost:4000/api/campaigns

# Get incidents
curl http://localhost:4000/api/incidents

# Get agent status
curl http://localhost:4000/api/agents

# Health check
curl http://localhost:4000/health
```

### 6. **Stopping the Simulation**

To stop the attack simulation:
```bash
# Find the simulation process
ps aux | grep simulateAgents

# Kill it (or use Ctrl+C in the terminal where it's running)
kill <process_id>
```

## 🔧 Troubleshooting

If you don't see attacks in the dashboard:
1. Check that all services are running (backend, frontend, simulation)
2. Verify database connection
3. Check browser console for WebSocket connection errors
4. Ensure you're logged in with valid credentials

## 📊 Expected Results

You should see:
- **5 active agents** generating attacks every 5-10 seconds
- **Multiple attack types** with varying severity levels
- **Real-time correlation** creating campaigns from related attacks
- **Automatic incident creation** for critical campaigns
- **Live dashboard updates** showing new alerts as they arrive
- **Risk scores** calculated for agents and campaigns
- **Network graph** showing attack relationships

The simulation runs continuously until stopped, generating realistic attack patterns for testing and demonstration purposes.