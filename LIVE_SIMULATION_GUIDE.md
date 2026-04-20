# ⚡ Live Simulation Dashboard Guide

## Overview

The SOC system now features a **real-time simulation dashboard** that streams all attack simulation events directly to the frontend. No more checking terminal logs - everything is visible in a beautiful, interactive UI!

## What's New

### Real-Time Event Streaming

All simulation activity is now broadcast via Socket.IO to the dashboard:

- **Attack Events**: Every simulated attack with log counts and alert counts
- **Agent Statistics**: Live updates of each agent's attack/alert totals
- **Simulation Status**: Start/stop events and summary statistics
- **Error Events**: Any simulation errors are displayed in real-time

### Live Simulation Tab

A new dedicated tab in the dashboard shows:

1. **Real-Time Metrics**
   - Total attacks executed
   - Total alerts generated
   - Attacks per second rate
   - Number of active agents

2. **Agent Statistics Panel**
   - Individual agent performance
   - Attack and alert counts per agent
   - Collapsible view for clean interface

3. **Live Attack Stream**
   - Scrollable feed of all attacks as they happen
   - Color-coded by alert severity
   - Filter by attack type
   - Sort by time, alerts, or agent
   - Animated entries for visual feedback

4. **Visual Indicators**
   - Pulsing "LIVE" badge when simulation is active
   - Color-coded alert counts (critical = red, high = orange, etc.)
   - Sound notification for critical alerts (5+ alerts)

## How to Use

### Starting the Simulation

1. **Start the main backend** (must be running first):
   ```bash
   cd backend
   node server.js
   ```
   This starts the backend on port 4000 with Socket.IO.

2. **Start the frontend**:
   ```bash
   cd frontend
   npm run dev
   ```
   Access at http://localhost:3000

3. **Start the simulation** (in a separate terminal):
   ```bash
   cd backend
   node scripts/simulateAgents.js
   ```

4. **Open the dashboard** and click the **"⚡ Live Simulation"** tab

### What You'll See

#### When Simulation Starts
- The "Live Simulation" tab badge shows "LIVE" with a pulsing animation
- Agent statistics cards appear showing each active agent
- The attack stream begins populating with events

#### During Simulation
- New attacks appear at the top of the stream with slide-in animation
- Agent stats update in real-time
- Total counters increment automatically
- Critical alerts (5+ alerts) trigger a sound notification

#### When Simulation Stops
- Summary statistics are displayed
- The "LIVE" badge disappears
- All events remain visible for review

### Filtering and Sorting

**Filter by Attack Type:**
- Use the dropdown to show only specific attack types
- Options include: SSH Brute Force, SQL Injection, XSS, DoS, Port Scan, etc.
- Shows count for each type

**Sort Options:**
- **Time (Newest)**: Most recent attacks first (default)
- **Alert Count**: Highest alert-generating attacks first
- **Agent ID**: Grouped by agent

**Toggle Agent Stats:**
- Use the checkbox to show/hide the agent statistics panel
- Useful for focusing on the attack stream

## Architecture

### Backend Changes

**simulateAgents.js**
- Emits Socket.IO events for every attack
- Sends agent statistics updates
- Broadcasts simulation lifecycle events
- No longer requires separate server port

**simulationHelper.js** (new)
- Safe Socket.IO event emission
- Handles cases where Socket.IO isn't ready
- Prevents simulation crashes from socket errors

**socketServer.js**
- Added `safeEmit()` helper function
- Improved error handling for event emission

### Frontend Changes

**LiveSimulationFeed.jsx** (new component)
- Real-time attack event display
- Agent statistics visualization
- Filtering and sorting capabilities
- Responsive grid layout

**App.jsx**
- New simulation state management
- Socket.IO listeners for simulation events
- Sound notifications for critical alerts
- Pulsing "LIVE" indicator

## Socket.IO Events

### Emitted by Backend

| Event | Payload | Description |
|-------|---------|-------------|
| `simulation_started` | `{ num_agents, min_interval, max_interval, run_duration, timestamp }` | Simulation begins |
| `simulation_agent_started` | `{ agent_id, hostname, ip_address, role, timestamp }` | Individual agent starts |
| `attack_event` | `{ agent_id, hostname, attack_type, log_count, alert_count, attack_number, timestamp }` | Attack executed |
| `agent_stats_update` | `{ agent_id, total_attacks, total_alerts, timestamp }` | Agent stats updated |
| `simulation_agent_stopped` | `{ agent_id, attacks, alerts, timestamp }` | Agent stops |
| `simulation_summary` | `{ duration, total_attacks, total_alerts, per_agent_stats, timestamp }` | Final summary |
| `simulation_error` | `{ agent_id, error, timestamp }` | Error occurred |

### Consumed by Frontend

All events above are listened to in `App.jsx` and update React state accordingly.

## Configuration

### Environment Variables

```bash
# Number of concurrent agents
NUM_AGENTS=5

# Attack interval range (milliseconds)
MIN_INTERVAL=5000
MAX_INTERVAL=10000

# Run duration (0 = infinite)
RUN_DURATION=0
```

### Customization

**Change attack frequency:**
```bash
MIN_INTERVAL=2000 MAX_INTERVAL=5000 node scripts/simulateAgents.js
```

**Run more agents:**
```bash
NUM_AGENTS=10 node scripts/simulateAgents.js
```

**Time-limited simulation:**
```bash
RUN_DURATION=60000 node scripts/simulateAgents.js  # 60 seconds
```

## Features

### Sound Notifications

Critical alerts (5+ alerts from a single attack) trigger an audio notification:
- Subtle beep sound
- Volume set to 30% to avoid annoyance
- Automatically catches and ignores browser autoplay restrictions

### Visual Feedback

**Color Coding:**
- 0 alerts: Gray (muted)
- 1-2 alerts: Blue (low)
- 3-4 alerts: Orange (medium/high)
- 5+ alerts: Red (critical)

**Animations:**
- Slide-in animation for new events
- Pulsing "LIVE" badge
- Smooth transitions

### Performance

**Optimizations:**
- Events limited to 500 most recent
- Agent stats limited to 50 updates
- Efficient React state updates
- No unnecessary re-renders

## Troubleshooting

### No Events Appearing

1. **Check backend is running:**
   ```bash
   curl http://localhost:4000/api/stats
   ```

2. **Check Socket.IO connection:**
   - Look for "● LIVE" indicator in header
   - Check browser console for connection errors

3. **Verify simulation is running:**
   ```bash
   ps aux | grep simulateAgents
   ```

### Events Delayed or Missing

1. **Check network tab** in browser DevTools
2. **Verify WebSocket connection** is established
3. **Check backend logs** for Socket.IO errors

### Sound Not Playing

- Browser autoplay policy may block audio
- User interaction required before sound can play
- Check browser console for audio errors

## Best Practices

### For Training

1. **Start with fewer agents** (3-5) to see individual attacks clearly
2. **Use filters** to focus on specific attack types
3. **Monitor agent stats** to understand attack distribution
4. **Compare with Alerts tab** to see detection accuracy

### For Demonstrations

1. **Use more agents** (8-10) for impressive visual effect
2. **Enable sound** for critical alerts
3. **Show the Network Graph** alongside simulation
4. **Explain attack types** as they appear in the stream

### For Testing

1. **Run time-limited simulations** to test specific scenarios
2. **Filter by attack type** to validate detection rules
3. **Monitor alert counts** to tune detection thresholds
4. **Check agent stats** for load balancing

## Integration with Other Features

### Alerts Tab
- All simulated attacks that trigger detection appear here
- Real-time updates via same Socket.IO connection
- Acknowledge alerts to track investigation

### Campaigns Tab
- Correlated attacks form campaigns automatically
- Multi-stage attack patterns detected
- Risk scores calculated in real-time

### Network Graph
- Visual representation of attack patterns
- Shows relationships between agents and IPs
- Updates as simulation runs

### Incidents Tab
- Critical campaigns create incidents automatically
- Incident response actions triggered
- IP blocking happens in real-time

## Advanced Usage

### Custom Attack Patterns

Modify `backend/src/utils/agentRegistry.js` to add new attack types:

```javascript
attackGenerators.custom_attack = function(agent) {
  return [{
    type: 'custom',
    // ... your attack logic
  }];
};
```

### Custom Visualization

Create new components in `frontend/src/components/` to visualize simulation data differently:

```jsx
import { useState, useEffect } from 'react'

export default function CustomSimView({ attackEvents }) {
  // Your custom visualization
}
```

### Export Simulation Data

Add export functionality to save simulation results:

```javascript
const exportSimulation = () => {
  const data = {
    attacks: attackEvents,
    stats: agentStats,
    summary: simulationInfo
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `simulation-${Date.now()}.json`;
  a.click();
};
```

## Future Enhancements

Potential improvements for the live simulation feature:

- [ ] Pause/resume simulation from UI
- [ ] Adjust attack frequency in real-time
- [ ] Replay saved simulations
- [ ] Attack heatmap visualization
- [ ] Timeline view with zoom/pan
- [ ] Export to CSV/PDF
- [ ] Custom attack scenario builder
- [ ] Multi-simulation comparison
- [ ] Performance metrics dashboard
- [ ] Integration with external threat feeds

---

## Summary

The live simulation dashboard transforms the SOC training experience by providing:

✅ **Real-time visibility** into all simulation activity  
✅ **Interactive filtering** and sorting capabilities  
✅ **Visual feedback** with animations and color coding  
✅ **Sound notifications** for critical events  
✅ **Agent performance** tracking  
✅ **Professional UI** that mimics real SIEM systems  

No more terminal logs - everything you need is in the dashboard!
