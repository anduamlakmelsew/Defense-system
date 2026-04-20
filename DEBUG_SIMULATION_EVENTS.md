# 🐛 Debug Guide: Live Simulation Events

## Problem Fixed

The Live Simulation tab was not showing data because `simulateAgents.js` runs as a **separate Node.js process** and couldn't access the Socket.IO server instance from the main backend.

## Solution Implemented

Changed the architecture so that:
1. **Simulation process** uses Socket.IO **CLIENT** to connect to main backend
2. **Main backend** relays events from simulation client to all dashboard clients
3. **Frontend** receives events and updates UI

## Architecture Flow

```
┌─────────────────────┐
│ simulateAgents.js   │ (Separate Process)
│ Socket.IO CLIENT    │
└──────────┬──────────┘
           │ emit('attack_event', data)
           ▼
┌─────────────────────┐
│ Backend Server      │ (Main Process, Port 4000)
│ Socket.IO SERVER    │
│                     │
│ socket.on('attack_event', data => {
│   io.emit('attack_event', data)  // Relay to all
│ })                  │
└──────────┬──────────┘
           │ broadcast to all clients
           ▼
┌─────────────────────┐
│ Frontend Dashboard  │ (Browser)
│ Socket.IO CLIENT    │
│                     │
│ socket.on('attack_event', data => {
│   setAttackEvents([data, ...prev])
│ })                  │
└─────────────────────┘
```

## Testing Steps

### 1. Start Backend Server

```bash
cd backend
node server.js
```

**Expected output:**
```
✅ Database connected
🔌 Socket.IO initialized
🚀 Server listening on http://localhost:4000
```

### 2. Test Event Emission

```bash
cd backend
node scripts/testSimulationEvents.js
```

**Expected output:**
```
🧪 Testing simulation event emission...

1️⃣  Connecting to backend Socket.IO...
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
```

**Backend console should show:**
```
⚡ Client connected: <socket-id>
📡 Relaying simulation_started to all clients
📡 Relaying attack_event to all clients
📡 Relaying agent_stats_update to all clients
```

### 3. Check Frontend

Open http://localhost:3000 in browser

**Browser console should show:**
```
✅ Socket connected: <socket-id>
📡 RECEIVED simulation_started: {num_agents: 3, ...}
📡 RECEIVED attack_event: {agent_id: "test-agent-01", ...}
📡 RECEIVED agent_stats_update: {agent_id: "test-agent-01", ...}
```

**Dashboard should show:**
- "● LIVE" indicator in header
- "⚡ Live Simulation" tab with "LIVE" badge
- Test events in the attack stream

### 4. Start Real Simulation

```bash
cd backend
node scripts/simulateAgents.js
```

**Expected output:**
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

**Dashboard should show:**
- Real-time attack events streaming in
- Agent statistics updating
- Total counters incrementing
- Color-coded alerts

## Debugging Checklist

### ❌ No "Socket connected" in browser console

**Problem:** Frontend can't connect to backend

**Fix:**
1. Check backend is running on port 4000
2. Check `frontend/.env` has `VITE_BACKEND_URL=http://localhost:4000`
3. Check CORS is enabled in `socketServer.js`
4. Restart frontend: `npm run dev`

### ❌ Simulation can't connect to backend

**Problem:** Simulation client can't reach Socket.IO server

**Fix:**
1. Ensure backend is running FIRST
2. Check backend port (default 4000)
3. Check firewall isn't blocking connections
4. Look for error: "Failed to connect to backend Socket.IO"

### ❌ Events emitted but not received in frontend

**Problem:** Event names don't match or relay not working

**Fix:**
1. Check `socketServer.js` has relay listeners for all events
2. Verify event names match EXACTLY:
   - Backend emits: `attack_event`
   - Server relays: `attack_event`
   - Frontend listens: `attack_event`
3. Check browser console for "RECEIVED" logs
4. Check backend console for "Relaying" logs

### ❌ Events received but UI not updating

**Problem:** React state not updating correctly

**Fix:**
1. Check browser console for "RECEIVED" logs
2. Verify state updates use functional form:
   ```javascript
   setAttackEvents(prev => [event, ...prev])  // ✅ Correct
   // NOT: attackEvents.push(event)  // ❌ Wrong
   ```
3. Check React DevTools for state changes
4. Ensure component is mounted (tab is active)

### ❌ "Socket.IO not initialized" error

**Problem:** Backend Socket.IO server not started

**Fix:**
1. Check `server.js` calls `initSocket(server)`
2. Ensure server is created with `http.createServer(app)`
3. Check for errors in backend startup

## Event Reference

### Events Emitted by Simulation

| Event | When | Data |
|-------|------|------|
| `simulation_started` | Simulation begins | `{ num_agents, min_interval, max_interval, run_duration, timestamp }` |
| `simulation_agent_started` | Agent starts | `{ agent_id, hostname, ip_address, role, timestamp }` |
| `attack_event` | Attack executed | `{ agent_id, hostname, attack_type, log_count, alert_count, attack_number, timestamp }` |
| `agent_stats_update` | Stats updated | `{ agent_id, total_attacks, total_alerts, timestamp }` |
| `simulation_agent_stopped` | Agent stops | `{ agent_id, attacks, alerts, timestamp }` |
| `simulation_summary` | Simulation ends | `{ duration, total_attacks, total_alerts, per_agent_stats, timestamp }` |
| `simulation_error` | Error occurs | `{ agent_id, error, timestamp }` |

### Events Relayed by Backend

All simulation events are relayed to all connected clients via:
```javascript
socket.on('event_name', (data) => {
  io.emit('event_name', data);  // Broadcast to all
});
```

### Events Received by Frontend

All events are listened to in `App.jsx`:
```javascript
socket.on('attack_event', (event) => {
  console.log('📡 RECEIVED attack_event:', event);
  setAttackEvents(prev => [event, ...prev].slice(0, 500));
});
```

## Common Issues

### Issue: Port Already in Use

**Error:** `EADDRINUSE: address already in use :::4000`

**Fix:**
```bash
# Find process using port 4000
lsof -i :4000

# Kill it
kill -9 <PID>

# Or use different port
PORT=4001 node server.js
```

### Issue: Module Not Found

**Error:** `Cannot find module 'socket.io-client'`

**Fix:**
```bash
cd backend
npm install socket.io-client
```

### Issue: CORS Error

**Error:** `Access to XMLHttpRequest blocked by CORS policy`

**Fix:**
Ensure `socketServer.js` has:
```javascript
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
```

### Issue: Events Delayed

**Problem:** Events appear seconds after emission

**Fix:**
1. Check network latency
2. Ensure WebSocket transport is used (not long-polling)
3. Check for console errors
4. Restart both backend and simulation

## Verification Commands

### Check Backend is Running
```bash
curl http://localhost:4000/api/stats
```

### Check Socket.IO Endpoint
```bash
curl http://localhost:4000/socket.io/
```

### Check Simulation Process
```bash
ps aux | grep simulateAgents
```

### Monitor Backend Logs
```bash
# In backend directory
node server.js | grep -E "Socket|EMIT|Relay"
```

### Monitor Simulation Logs
```bash
# In backend directory
node scripts/simulateAgents.js | grep -E "EMIT|Socket"
```

## Success Criteria

✅ Backend starts without errors  
✅ Frontend connects (shows "● LIVE")  
✅ Test script emits events successfully  
✅ Backend relays events (console shows "Relaying")  
✅ Frontend receives events (console shows "RECEIVED")  
✅ UI updates in real-time  
✅ Simulation connects and emits events  
✅ Attack stream shows events  
✅ Agent stats update  
✅ Counters increment  

## Next Steps

If everything works:
1. ✅ Events are flowing correctly
2. ✅ UI is updating in real-time
3. ✅ Simulation is connected
4. 🎉 System is fully operational!

If issues persist:
1. Check all logs carefully
2. Verify each step in the checklist
3. Use the test script to isolate the problem
4. Check browser DevTools Network tab for WebSocket connection
5. Ensure all dependencies are installed: `npm install`
