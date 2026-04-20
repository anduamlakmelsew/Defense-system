# ✅ Complete System Verification Guide

## System Components Overview

The SOC system has three integrated layers that work together:

### 1. 🔴 Red Side (Attack Execution)
- **Location**: `backend/scripts/simulateAgents.js` + `backend/src/utils/agentRegistry.js`
- **Function**: Generates realistic attack patterns
- **Attack Types**: SSH brute force, SQL injection, XSS, DoS, port scanning, privilege escalation, reverse shell, file integrity violations

### 2. 🔵 Blue Side (Detection & Analysis)
- **Location**: `backend/src/services/detection/`
- **Function**: Analyzes logs and detects threats
- **Modules**: 8 detection modules with sliding windows, cooldowns, and threshold logic

### 3. 🟢 Response & Correlation
- **Location**: `backend/src/services/correlation/` + `backend/src/services/response/`
- **Function**: Correlates alerts into campaigns, triggers automated responses
- **Features**: Campaign correlation, incident creation, IP blocking, risk scoring

## Complete Data Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│ 1. ATTACK EXECUTION (Red Side)                                     │
│                                                                     │
│ simulateAgents.js                                                   │
│   └─► AgentSimulator._fireAttack()                                 │
│       └─► randomAttack(agent)  [agentRegistry.js]                  │
│           └─► Returns: { logs: [...], attackType: "ssh_brute_force" }│
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 2. DETECTION & ANALYSIS (Blue Side)                                │
│                                                                     │
│ analyzeLog(log, agent)                                              │
│   └─► analyze(enrichedLog, agentId)  [detectionEngine.js]          │
│       └─► Runs through 8 detection modules:                        │
│           ├─► sshBruteForce.detect()                                │
│           ├─► suspiciousLogin.detect()                              │
│           ├─► privilegeEscalation.detect()                          │
│           ├─► webAttack.detect()                                    │
│           ├─► dosDetection.detect()                                 │
│           ├─► reverseShell.detect()                                 │
│           ├─► portScanning.detect()                                 │
│           └─► fileIntegrity.detect()                                │
│                                                                     │
│ Each module calls emitAlert() if threat detected                   │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 3. ALERT EMISSION & PERSISTENCE                                    │
│                                                                     │
│ emitAlert(data, agentMeta)  [alertEmitter.js]                      │
│   ├─► buildAlert() - Creates normalized alert object               │
│   ├─► persistAlert() - Batches and saves to database               │
│   ├─► correlate() - Assigns to campaign                            │
│   └─► getIO().emit('new_alert') - Broadcasts to dashboard          │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 4. CAMPAIGN CORRELATION (Analysis)                                 │
│                                                                     │
│ campaignCorrelator.correlate(alert)                                 │
│   ├─► Matches alert to existing campaign OR creates new one        │
│   ├─► Updates campaign stats (total_alerts, severity_counts)       │
│   ├─► persistCampaign() - Saves to database (debounced)            │
│   ├─► linkAlertToCampaign() - Links alert to campaign (batched)    │
│   └─► emitCampaignUpdate() - Broadcasts to dashboard               │
│                                                                     │
│ Correlation Logic:                                                  │
│   • Same IP address within 10 min window, OR                       │
│   • Same agent + same attack type within 10 min window             │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 5. AUTOMATED RESPONSE (Blue Team Action)                           │
│                                                                     │
│ incidentResponseEngine.evaluate(campaign)                           │
│   ├─► Checks thresholds (critical_count, high_count, total_alerts) │
│   ├─► Triggers actions when thresholds crossed:                    │
│   │   ├─► block_ips - Auto-blocks attacker IPs                     │
│   │   ├─► create_incident - Creates incident record                │
│   │   └─► emit_alert - Sends high-priority alert                   │
│   └─► Logs response to incident_responses table                    │
│                                                                     │
│ Default Thresholds:                                                 │
│   • critical_count >= 5 → block_ips                                 │
│   • high_count >= 10 → create_incident                              │
│   • total_alerts >= 20 → create_incident + block_ips               │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 6. RISK SCORING (ML Analysis)                                      │
│                                                                     │
│ riskScorer.scoreAndPersist(campaign)                                │
│   ├─► Calculates risk score (0-100) based on:                      │
│   │   • Severity distribution                                      │
│   │   • Attack diversity                                           │
│   │   • Target spread                                              │
│   │   • Attack velocity                                            │
│   └─► Persists score to database                                   │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ 7. REAL-TIME DASHBOARD (Frontend)                                  │
│                                                                     │
│ Socket.IO Events Received:                                          │
│   • new_alert - Individual alerts                                  │
│   • campaign_new - New campaign created                            │
│   • campaign_update - Campaign updated                             │
│   • campaign_closed - Campaign closed                              │
│   • incident_response - Automated action taken                     │
│   • ip_blocked - IP blocked                                        │
│   • risk_update - Risk score updated                               │
│   • attack_event - Simulation attack executed                      │
│   • agent_stats_update - Agent statistics                          │
│                                                                     │
│ Dashboard Tabs:                                                     │
│   • Dashboard - Overview with stats and charts                     │
│   • Live Simulation - Real-time attack stream                      │
│   • Alerts - All detected threats                                  │
│   • Campaigns - Correlated attack campaigns                        │
│   • Incidents - Security incidents                                 │
│   • Network Graph - Visual attack relationships                    │
│   • Risk - ML-based risk analysis                                  │
│   • Agents - Agent performance and status                          │
│   • Blocked IPs - Auto-blocked attackers                           │
└─────────────────────────────────────────────────────────────────────┘
```

## Verification Checklist

### ✅ 1. Attack Execution (Red Side)

**Test:**
```bash
cd backend
node scripts/simulateAgents.js
```

**Expected Console Output:**
```
🚀 Multi-agent simulation starting
  ▶  [agent-web-01]  web-server-01  @  10.0.1.10  (Web Server)
  ⚡ [agent-web-01]  #1  ssh_brute_force        8 log(s) → 1 alert(s)
  ⚡ [agent-db-01]   #1  sqli                   1 log(s) → 1 alert(s)
  ⚡ [agent-web-01]  #2  dos_flood              110 log(s) → 1 alert(s)
```

**Verify:**
- [ ] Multiple agents start
- [ ] Attacks are generated every 5-10 seconds
- [ ] Different attack types appear
- [ ] Log count → alert count shown

### ✅ 2. Detection & Analysis (Blue Side)

**Test:** Check backend console during simulation

**Expected Console Output:**
```
🚨 [CRITICAL] [agent-web-01] ssh_brute_force — SSH brute force: 8 failed attempts from 192.168.100.5 within 60s
🚨 [HIGH] [agent-db-01] sqli — SQL injection detected in web request from 203.0.113.42
🚨 [CRITICAL] [agent-web-01] dos_flood — DoS flood: 110 requests from 192.168.100.5 in 10s
```

**Verify:**
- [ ] Alerts are logged with severity
- [ ] Attack types are correctly identified
- [ ] IP addresses are extracted
- [ ] Descriptions are meaningful

### ✅ 3. Alert Persistence

**Test:** Query database
```bash
psql -U blueteam -d blueteam_siem -c "SELECT COUNT(*) FROM alerts;"
psql -U blueteam -d blueteam_siem -c "SELECT attack_type, severity, COUNT(*) FROM alerts GROUP BY attack_type, severity ORDER BY COUNT(*) DESC LIMIT 10;"
```

**Expected Output:**
```
 count 
-------
   156
   
 attack_type        | severity | count 
--------------------+----------+-------
 ssh_brute_force    | critical |    45
 dos_flood          | critical |    32
 sqli               | high     |    28
 privilege_escalation| high    |    21
```

**Verify:**
- [ ] Alerts are being saved to database
- [ ] Multiple attack types present
- [ ] Severity levels are correct
- [ ] Count increases over time

### ✅ 4. Campaign Correlation

**Test:** Query campaigns
```bash
psql -U blueteam -d blueteam_siem -c "SELECT id, status, total_alerts, top_severity, array_length(ips, 1) as ip_count FROM campaigns ORDER BY total_alerts DESC LIMIT 5;"
```

**Expected Output:**
```
        id         | status | total_alerts | top_severity | ip_count 
-------------------+--------+--------------+--------------+----------
 camp-1234-abc     | active |           23 | critical     |        2
 camp-1235-def     | active |           18 | high         |        1
 camp-1236-ghi     | closed |           12 | critical     |        3
```

**Verify:**
- [ ] Campaigns are created
- [ ] Alerts are grouped correctly
- [ ] Multiple IPs per campaign
- [ ] Status changes (active → closed)

### ✅ 5. Automated Response

**Test:** Check incident responses
```bash
psql -U blueteam -d blueteam_siem -c "SELECT campaign_id, trigger_type, action, executed_at FROM incident_responses ORDER BY executed_at DESC LIMIT 5;"
```

**Expected Output:**
```
   campaign_id    |    trigger_type     |     action      |      executed_at       
------------------+---------------------+-----------------+------------------------
 camp-1234-abc    | critical_threshold  | block_ips       | 2024-01-15 14:32:15
 camp-1235-def    | high_threshold      | create_incident | 2024-01-15 14:31:42
```

**Verify:**
- [ ] Responses are triggered
- [ ] IPs are blocked
- [ ] Incidents are created
- [ ] Thresholds are working

### ✅ 6. IP Blocking

**Test:** Check blocked IPs
```bash
psql -U blueteam -d blueteam_siem -c "SELECT ip_address, reason, blocked_by, active FROM blocked_ips WHERE active = TRUE LIMIT 5;"
```

**Expected Output:**
```
   ip_address    |                reason                | blocked_by | active 
-----------------+--------------------------------------+------------+--------
 192.168.100.5   | Auto-blocked: campaign camp-1234-abc | auto       | t
 203.0.113.42    | Auto-blocked: campaign camp-1235-def | auto       | t
```

**Verify:**
- [ ] IPs are blocked automatically
- [ ] Reason includes campaign ID
- [ ] blocked_by is 'auto'
- [ ] active flag is TRUE

### ✅ 7. Frontend Dashboard

**Test:** Open http://localhost:3000

**Dashboard Tab:**
- [ ] Total alerts counter updates
- [ ] Total logs counter updates
- [ ] Blocked IPs counter updates
- [ ] Recent alerts feed shows new alerts
- [ ] Trend chart updates

**Live Simulation Tab:**
- [ ] Attack events stream in real-time
- [ ] Agent statistics update
- [ ] Total counters increment
- [ ] Color-coded by severity
- [ ] Slide-in animations work

**Alerts Tab:**
- [ ] All alerts listed
- [ ] Filter by severity works
- [ ] Search by IP works
- [ ] Acknowledge button works
- [ ] Real-time updates

**Campaigns Tab:**
- [ ] Active campaigns shown
- [ ] Campaign details expand
- [ ] Alert count updates
- [ ] Status changes visible
- [ ] Manual actions available (admin)

**Incidents Tab:**
- [ ] Incidents created automatically
- [ ] Incident details shown
- [ ] Status can be updated
- [ ] Notes can be added

**Network Graph Tab:**
- [ ] Nodes for agents and IPs
- [ ] Edges show relationships
- [ ] Updates in real-time
- [ ] Interactive (hover, click)

**Blocked IPs Tab:**
- [ ] Blocked IPs listed
- [ ] Reason shown
- [ ] Unblock button works (admin)
- [ ] Real-time updates

### ✅ 8. Socket.IO Events

**Test:** Open browser console (F12)

**Expected Console Output:**
```
✅ Socket connected: <socket-id>
📡 RECEIVED new_alert: {attack_type: "ssh_brute_force", severity: "critical", ...}
📡 RECEIVED campaign_update: {campaign_id: "camp-1234-abc", total_alerts: 23, ...}
📡 RECEIVED attack_event: {agent_id: "agent-web-01", attack_type: "ssh_brute_force", ...}
📡 RECEIVED agent_stats_update: {agent_id: "agent-web-01", total_attacks: 15, ...}
📡 RECEIVED incident_response: {campaign_id: "camp-1234-abc", action: "block_ips", ...}
```

**Verify:**
- [ ] Socket connects successfully
- [ ] new_alert events received
- [ ] campaign events received
- [ ] simulation events received
- [ ] response events received

## Performance Verification

### Database Performance

**Test:**
```bash
psql -U blueteam -d blueteam_siem -c "SELECT schemaname, tablename, n_tup_ins, n_tup_upd FROM pg_stat_user_tables WHERE schemaname = 'public' ORDER BY n_tup_ins DESC;"
```

**Verify:**
- [ ] Batch inserts working (high n_tup_ins)
- [ ] Updates are batched (reasonable n_tup_upd)
- [ ] No excessive individual inserts

### Memory Usage

**Test:**
```bash
ps aux | grep "node.*simulateAgents"
ps aux | grep "node.*server"
```

**Verify:**
- [ ] Simulation process < 200MB
- [ ] Backend process < 500MB
- [ ] No memory leaks (stable over time)

### Event Throughput

**Test:** Count events in 1 minute
```bash
# In browser console:
let count = 0;
socket.onAny(() => count++);
setTimeout(() => console.log('Events in 1 min:', count), 60000);
```

**Verify:**
- [ ] 50-200 events per minute
- [ ] No event loss
- [ ] Consistent throughput

## Integration Test

**Complete End-to-End Test:**

1. **Start Backend:**
   ```bash
   cd backend && node server.js
   ```

2. **Start Frontend:**
   ```bash
   cd frontend && npm run dev
   ```

3. **Start Simulation:**
   ```bash
   cd backend && node scripts/simulateAgents.js
   ```

4. **Wait 2 Minutes**

5. **Verify All Components:**
   - [ ] Attacks generated (console logs)
   - [ ] Alerts detected (console logs)
   - [ ] Alerts persisted (database query)
   - [ ] Campaigns created (database query)
   - [ ] Responses triggered (database query)
   - [ ] IPs blocked (database query)
   - [ ] Dashboard updates (browser)
   - [ ] All tabs functional (browser)

## Troubleshooting

### No Alerts Generated

**Problem:** Attacks execute but no alerts

**Check:**
```bash
# Check detection engine is working
grep "Detection:" backend_logs.txt

# Check if emitAlert is called
grep "🚨" backend_logs.txt
```

**Fix:** Ensure detection modules are loaded and thresholds are met

### No Campaigns Created

**Problem:** Alerts exist but no campaigns

**Check:**
```bash
psql -U blueteam -d blueteam_siem -c "SELECT COUNT(*) FROM alerts WHERE campaign_id IS NULL;"
```

**Fix:** Run historical correlation:
```javascript
// In backend console or add to server.js
const { correlateHistorical } = require('./src/services/correlation/campaignCorrelator');
correlateHistorical();
```

### No Automated Responses

**Problem:** Campaigns exist but no responses

**Check:**
```bash
psql -U blueteam -d blueteam_siem -c "SELECT * FROM response_thresholds WHERE enabled = TRUE;"
```

**Fix:** Ensure thresholds are configured and enabled

### Dashboard Not Updating

**Problem:** Backend works but frontend doesn't update

**Check:** Browser console for Socket.IO connection

**Fix:** See `DEBUG_SIMULATION_EVENTS.md`

## Success Criteria

All three components working together:

✅ **Red Side (Attack Execution)**
- Attacks generated continuously
- Multiple attack types
- Realistic patterns

✅ **Blue Side (Detection & Analysis)**
- Alerts detected in real-time
- Correct severity levels
- Accurate descriptions
- Proper correlation

✅ **Response & Correlation**
- Campaigns created automatically
- Alerts grouped correctly
- Thresholds trigger responses
- IPs blocked automatically
- Incidents created
- Risk scores calculated

✅ **Frontend Dashboard**
- Real-time updates
- All tabs functional
- Socket.IO connected
- Data visualization works

## Conclusion

The complete SOC system integrates:
1. **Attack simulation** (Red team)
2. **Threat detection** (Blue team analysis)
3. **Automated response** (Blue team action)
4. **Real-time monitoring** (SOC dashboard)

All components work together to provide a complete security operations center experience for training and demonstration purposes.
