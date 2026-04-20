# ⚡ Test Live Simulation - Quick Start

## 🚀 Quick Test (3 Steps)

### Step 1: Install Dependencies
```bash
cd backend
npm install
```

This installs `socket.io-client` which is required for the simulation to connect to the backend.

### Step 2: Start Backend
```bash
cd backend
node server.js
```

**Wait for:**
```
✅ Database connected
🔌 Socket.IO initialized
🚀 Server listening on http://localhost:4000
```

### Step 3: Test Events (New Terminal)
```bash
cd backend
node scripts/testSimulationEvents.js
```

**Expected Output:**
```
🧪 Testing simulation event emission...

1️⃣  Connecting to backend Socket.IO...
🔌 Connecting simulation to backend at http://localhost:4000...
✅ Simulation Socket.IO connected: <socket-id>
✅ Connected!

2️⃣  Emitting simulation_started event...
🔊 EMITTING simulation_started: {"num_agents":3,"min_interval":5000...
✅ Emitted!

3️⃣  Emitting attack_event...
🔊 EMITTING attack_event: {"agent_id":"test-agent-01","hostname":"test-host"...
✅ Emitted!

4️⃣  Emitting agent_stats_update...
🔊 EMITTING agent_stats_update: {"agent_id":"test-agent-01","total_attacks":1...
✅ Emitted!

✅ All test events emitted successfully!
📺 Check your dashboard at http://localhost:3000
```

**Backend Console Should Show:**
```
⚡ Client connected: <socket-id>
📡 Relaying simulation_started to all clients
📡 Relaying attack_event to all clients
📡 Relaying agent_stats_update to all clients
❌ Client disconnected: <socket-id>
```

## ✅ If Test Passes

Great! Now start the real simulation:

```bash
cd backend
node scripts/simulateAgents.js
```

**Expected:**
```
🔌 Connecting simulation to backend at http://localhost:4000...
✅ Simulation Socket.IO connected: <socket-id>
✅ Simulation Socket.IO ready
✅ Database connected

🚀 Multi-agent simulation starting
   Agents:    5
   Interval:  5000–10000 ms per agent
   Duration:  ∞  (Ctrl+C to stop)

  ▶  [agent-web-01]  web-server-01  @  10.0.1.10  (Web Server)
🔊 EMITTING simulation_agent_started: {"agent_id":"agent-web-01"...
  ▶  [agent-db-01]  db-server-01  @  10.0.1.20  (Database Server)
🔊 EMITTING simulation_agent_started: {"agent_id":"agent-db-01"...
...
  ⚡ [agent-web-01]  #1  ssh_brute_force        8 log(s) → 1 alert(s)
🔊 EMITTING attack_event: {"agent_id":"agent-web-01"...
🔊 EMITTING agent_stats_update: {"agent_id":"agent-web-01"...
```

## 📺 Check Frontend

### Start Frontend (if not running)
```bash
cd frontend
npm run dev
```

### Open Dashboard
http://localhost:3000

**Login:**
- Username: `admin`
- Password: `admin123`

### Go to Live Simulation Tab
Click **"⚡ Live Simulation"** in the navigation

**You Should See:**
- ✅ "LIVE" badge pulsing on the tab
- ✅ Real-time metrics (attacks, alerts, rate, agents)
- ✅ Agent statistics cards
- ✅ Live attack stream with events
- ✅ Events sliding in with animations
- ✅ Color-coded alerts (red/orange/blue/gray)

**Browser Console Should Show:**
```
✅ Socket connected: <socket-id>
📡 RECEIVED simulation_started: {num_agents: 5, ...}
📡 RECEIVED simulation_agent_started: {agent_id: "agent-web-01", ...}
📡 RECEIVED attack_event: {agent_id: "agent-web-01", ...}
📡 RECEIVED agent_stats_update: {agent_id: "agent-web-01", ...}
```

## ❌ If Test Fails

### Error: "Connection timeout"

**Problem:** Backend not running or wrong port

**Fix:**
```bash
# Check if backend is running
curl http://localhost:4000/api/stats

# If not, start it
cd backend
node server.js
```

### Error: "Module not found: socket.io-client"

**Problem:** Dependencies not installed

**Fix:**
```bash
cd backend
npm install
```

### Error: "EADDRINUSE: port 4000 already in use"

**Problem:** Another process using port 4000

**Fix:**
```bash
# Find and kill the process
lsof -i :4000
kill -9 <PID>

# Or use different port
PORT=4001 node server.js
```

### No Events in Frontend

**Problem:** Frontend not connected or not listening

**Fix:**
1. Check browser console for "Socket connected"
2. If not connected, check `frontend/.env`:
   ```
   VITE_BACKEND_URL=http://localhost:4000
   ```
3. Restart frontend:
   ```bash
   cd frontend
   npm run dev
   ```

## 🎯 Success Criteria

✅ Test script completes without errors  
✅ Backend shows "Relaying" messages  
✅ Frontend shows "RECEIVED" messages  
✅ Dashboard shows "● LIVE" indicator  
✅ Live Simulation tab shows events  
✅ Attack stream updates in real-time  
✅ Agent stats update  
✅ Counters increment  

## 📚 More Help

- **Full Debug Guide:** See `DEBUG_SIMULATION_EVENTS.md`
- **Architecture Details:** See `SIMULATION_ARCHITECTURE.md`
- **Fix Summary:** See `SIMULATION_FIX_SUMMARY.md`
- **User Guide:** See `LIVE_SIMULATION_GUIDE.md`

## 🎉 That's It!

If all tests pass, your live simulation dashboard is working perfectly!

Enjoy real-time SOC monitoring! 🛡️
