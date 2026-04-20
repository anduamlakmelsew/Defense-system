# ⚡ Quick Start: Live Simulation Dashboard

## 🚀 Get Started in 3 Steps

### Step 1: Start the Backend
```bash
cd backend
node server.js
```
✅ Backend running on http://localhost:4000

### Step 2: Start the Frontend
```bash
cd frontend
npm run dev
```
✅ Dashboard available at http://localhost:3000

### Step 3: Start the Simulation
```bash
cd backend
node scripts/simulateAgents.js
```
✅ Simulation running and streaming events

## 📺 View the Live Dashboard

1. Open http://localhost:3000 in your browser
2. Login with: `admin` / `admin123`
3. Click the **"⚡ Live Simulation"** tab
4. Watch attacks stream in real-time!

## 🎯 What You'll See

### Real-Time Metrics
- **Total Attacks**: Count of all simulated attacks
- **Total Alerts**: Count of detected threats
- **Attacks/sec**: Attack frequency rate
- **Active Agents**: Number of simulated hosts

### Live Attack Stream
- Every attack appears instantly
- Color-coded by severity (red = critical, orange = high)
- Shows: agent, attack type, logs → alerts
- Animated slide-in effect

### Agent Statistics
- Individual agent performance
- Attack and alert counts per agent
- Real-time updates

## 🎨 Features

✅ **Real-time streaming** - No page refresh needed  
✅ **Filter by attack type** - Focus on specific threats  
✅ **Sort options** - By time, alerts, or agent  
✅ **Sound alerts** - Critical attacks trigger audio  
✅ **Help modal** - Built-in documentation  
✅ **Professional UI** - Looks like a real SIEM  

## ⚙️ Configuration

### Run More Agents
```bash
NUM_AGENTS=10 node scripts/simulateAgents.js
```

### Faster Attacks
```bash
MIN_INTERVAL=2000 MAX_INTERVAL=4000 node scripts/simulateAgents.js
```

### Time-Limited Run
```bash
RUN_DURATION=60000 node scripts/simulateAgents.js  # 60 seconds
```

## 🎓 Training Tips

### For Learning
1. Start with 3-5 agents to see attacks clearly
2. Use filters to study specific attack types
3. Compare with the "Alerts" tab to see detection
4. Check "Campaigns" tab for correlated attacks

### For Demos
1. Use 8-10 agents for visual impact
2. Enable sound for critical alerts
3. Show the "Network Graph" alongside
4. Explain attack types as they appear

## 🐛 Troubleshooting

### No Events Appearing?

**Check backend:**
```bash
curl http://localhost:4000/api/stats
```

**Check simulation:**
```bash
ps aux | grep simulateAgents
```

**Check browser:**
- Look for "● LIVE" indicator in header
- Open DevTools console for errors

### Still Not Working?

1. Restart backend: `Ctrl+C` then `node server.js`
2. Restart frontend: `Ctrl+C` then `npm run dev`
3. Restart simulation: `Ctrl+C` then `node scripts/simulateAgents.js`
4. Clear browser cache and reload

## 📚 More Information

- **Full Guide**: See `LIVE_SIMULATION_GUIDE.md`
- **All Changes**: See `SIMULATION_UPGRADE_SUMMARY.md`
- **Attack Lab**: See `ATTACK_LAB_GUIDE.md`
- **Main README**: See `README.md`

## 🎉 That's It!

You now have a fully functional live simulation dashboard streaming real-time attack events. No more checking terminal logs - everything is in the beautiful UI!

**Enjoy your SOC training experience!** 🛡️
