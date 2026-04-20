import { useState, useEffect, useRef } from 'react'
import { io } from 'socket.io-client'
import axios from 'axios'
import { useAuth } from './context/AuthContext'
import Dashboard from './components/Dashboard'
import AlertsFeed from './components/AlertsFeed'
import BlockedIps from './components/BlockedIps'
import AgentsView from './components/AgentsView'
import CampaignsView from './components/CampaignsView'
import IncidentsView from './components/IncidentsView'
import NetworkGraph from './components/NetworkGraph'
import RiskPanel from './components/RiskPanel'
import LoginPage from './components/LoginPage'
import LiveSimulationFeed from './components/LiveSimulationFeed'
import './App.css'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''

export default function App() {
  const { user, logout, isAdmin, ready } = useAuth()

  const [tab, setTab]               = useState('dashboard')
  const [alerts, setAlerts]         = useState([])
  const [stats, setStats]           = useState(null)
  const [blockedIps, setBlockedIps] = useState([])
  const [timeline, setTimeline]     = useState([])
  const [agents, setAgents]         = useState([])
  const [liveCampaigns, setLiveCampaigns] = useState([])
  const [liveRiskUpdates, setLiveRiskUpdates] = useState([])
  const [incidentEvents, setIncidentEvents]   = useState([])
  const [incidents, setIncidents]   = useState([])
  const [connected, setConnected]   = useState(false)
  
  // Simulation state
  const [attackEvents, setAttackEvents] = useState([])
  const [agentStats, setAgentStats] = useState({})
  const [simulationInfo, setSimulationInfo] = useState(null)
  const [simulationActive, setSimulationActive] = useState(false)
  
  const socketRef = useRef(null)

  useEffect(() => {
    if (!user) return  // don't connect until logged in

    fetchAlerts()
    fetchStats()
    fetchBlockedIps()
    fetchTimeline()
    fetchAgents()

    const socket = io(BACKEND, { transports: ['websocket', 'polling'] })
    socketRef.current = socket

    // Debug logging
    socket.on('connect', () => {
      console.log('✅ Socket connected:', socket.id)
      setConnected(true)
    })
    
    socket.on('connect_error', (err) => {
      console.error('❌ Socket connection error:', err)
      setConnected(false)
    })
    
    socket.on('disconnect', () => {
      console.log('❌ Socket disconnected')
      setConnected(false)
    })

    socket.on('new_alert', (alert) => {
      setAlerts(prev => [alert, ...prev].slice(0, 500))
      clearTimeout(socketRef._refreshTimer)
      socketRef._refreshTimer = setTimeout(() => {
        fetchStats(); fetchTimeline(); fetchAgents()
      }, 3000)
    })

    socket.on('campaign_new',    (c) => setLiveCampaigns(prev => [c, ...prev].slice(0, 200)))
    socket.on('campaign_update', (c) => setLiveCampaigns(prev =>
      prev.some(x => x.campaign_id === c.campaign_id)
        ? prev.map(x => x.campaign_id === c.campaign_id ? c : x)
        : [c, ...prev]
    ))
    socket.on('campaign_closed', (c) => setLiveCampaigns(prev =>
      prev.map(x => x.campaign_id === c.campaign_id ? c : x)
    ))

    socket.on('risk_update', (u) => setLiveRiskUpdates(prev => [u, ...prev].slice(0, 50)))

    socket.on('incident_created', (incident) => {
      setIncidents(prev => [incident, ...prev].slice(0, 100))
    })

    socket.on('incident_updated', (incident) => {
      setIncidents(prev => prev.map(inc => inc.id === incident.id ? incident : inc))
    })

    socket.on('incident_deleted', (data) => {
      setIncidents(prev => prev.filter(inc => inc.id !== data.id))
    })

    socket.on('incident_response', (e) => {
      setIncidentEvents(prev => [e, ...prev].slice(0, 20))
      fetchBlockedIps()
    })

    socket.on('ip_blocked', () => fetchBlockedIps())

    // Simulation events
    socket.on('simulation_started', (data) => {
      console.log('📡 RECEIVED simulation_started:', data)
      setSimulationInfo(data)
      setSimulationActive(true)
      setAttackEvents([])
      setAgentStats({})
    })

    socket.on('simulation_agent_started', (data) => {
      console.log('📡 RECEIVED simulation_agent_started:', data)
      setAgentStats(prev => ({
        ...prev,
        [data.agent_id]: { total_attacks: 0, total_alerts: 0 }
      }))
    })

    socket.on('attack_event', (event) => {
      console.log('📡 RECEIVED attack_event:', event)
      setAttackEvents(prev => [event, ...prev].slice(0, 500))
      
      // Play sound for critical alerts
      if (event.alert_count >= 5) {
        try {
          const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIGGS57OihUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6OyrWBUIQ5zd8sFuJAUuhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvs6aFQEQtMpeHxuWUcBTaN1e/OfSkFKH7M8NqPOwsSXLHo7atYFQhDnN3ywW4kBS+Ez/PbiTYGHGq77OmhUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6O2rWBUIQ5zd8sFuJAUvhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvs6aFQEQtMpeHxuWUcBTaN1e/OfSkFKH7M8NqPOwsSXLHo7atYFQhDnN3ywW4kBS+Ez/PbiTYGHGq77OmhUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6O2rWBUIQ5zd8sFuJAUvhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvs6aFQEQtMpeHxuWUcBTaN1e/OfSkFKH7M8NqPOwsSXLHo7atYFQhDnN3ywW4kBS+Ez/PbiTYGHGq77OmhUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6O2rWBUIQ5zd8sFuJAUvhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvs6aFQEQtMpeHxuWUcBTaN1e/OfSkFKH7M8NqPOwsSXLHo7atYFQhDnN3ywW4kBS+Ez/PbiTYGHGq77OmhUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6O2rWBUIQ5zd8sFuJAUvhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvs6aFQEQtMpeHxuWUcBTaN1e/OfSkFKH7M8NqPOwsSXLHo7atYFQhDnN3ywW4kBS+Ez/PbiTYGHGq77OmhUBELTKXh8bllHAU2jdXvzn0pBSh+zPDajzsKElyx6O2rWBUIQ5zd8sFuJAUvhM/z24k2Bhxqu+zpoVARC0yl4fG5ZRwFNo3V7859KQUofszw2o87ChJcsejtq1gVCEOc3fLBbiQFL4TP89uJNgYcarvsw==')
          audio.volume = 0.3
          audio.play().catch(() => {})
        } catch (e) {}
      }
    })

    socket.on('agent_stats_update', (stats) => {
      console.log('📡 RECEIVED agent_stats_update:', stats)
      setAgentStats(prev => ({
        ...prev,
        [stats.agent_id]: {
          total_attacks: stats.total_attacks,
          total_alerts: stats.total_alerts
        }
      }))
    })

    socket.on('simulation_agent_stopped', (data) => {
      console.log('📡 RECEIVED simulation_agent_stopped:', data)
      // Keep stats but mark as inactive
    })

    socket.on('simulation_summary', (summary) => {
      console.log('📡 RECEIVED simulation_summary:', summary)
      setSimulationInfo(prev => ({ ...prev, ...summary }))
      setSimulationActive(false)
    })

    socket.on('simulation_error', (error) => {
      console.error('📡 RECEIVED simulation_error:', error)
    })

    return () => socket.disconnect()
  }, [user])

  async function fetchAlerts() {
    try {
      const { data: res } = await axios.get(`${BACKEND}/api/alerts?limit=200`)
      setAlerts(res.data ?? res)
    } catch (e) { console.error('fetchAlerts:', e.message) }
  }
  async function fetchStats() {
    try { const { data } = await axios.get(`${BACKEND}/api/stats`); setStats(data) }
    catch (e) { console.error('fetchStats:', e.message) }
  }
  async function fetchBlockedIps() {
    try { const { data } = await axios.get(`${BACKEND}/api/blocked-ips`); setBlockedIps(data) }
    catch (e) { console.error('fetchBlockedIps:', e.message) }
  }
  async function fetchTimeline() {
    try { const { data } = await axios.get(`${BACKEND}/api/stats/timeline?hours=24&bucket=hour`); setTimeline(data) }
    catch (e) { console.error('fetchTimeline:', e.message) }
  }
  async function fetchAgents() {
    try { const { data } = await axios.get(`${BACKEND}/api/agents`); setAgents(data) }
    catch (e) { console.error('fetchAgents:', e.message) }
  }
  async function unblockIp(id) {
    try { await axios.delete(`${BACKEND}/api/blocked-ips/${id}`); fetchBlockedIps() }
    catch (e) { console.error('unblockIp:', e.message) }
  }
  async function acknowledgeAlert(id) {
    try {
      await axios.patch(`${BACKEND}/api/alerts/${id}/acknowledge`)
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, acknowledged: true } : a))
    } catch (e) { console.error('acknowledgeAlert:', e.message) }
  }

  if (!ready) return null
  if (!user)  return <LoginPage />

  const activeCampaigns = liveCampaigns.filter(c => c.status === 'active').length

  const tabs = [
    { id: 'dashboard',  label: '📊 Dashboard'     },
    { id: 'simulation', label: '⚡ Live Simulation', badge: simulationActive ? 'LIVE' : null },
    { id: 'alerts',     label: '🚨 Live Alerts'    },
    { id: 'incidents',  label: '📋 Incidents'      },
    { id: 'campaigns',  label: '🎯 Campaigns', badge: activeCampaigns },
    { id: 'network',    label: '🕸️ Network'        },
    { id: 'risk',       label: '🤖 Risk'           },
    { id: 'agents',     label: '🖥️ Agents'         },
    { id: 'blocked',    label: '🚫 Blocked IPs'    },
    ...(isAdmin ? [{ id: 'admin', label: '⚙️ Admin' }] : []),
  ]

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <span className="logo">🛡️ Blue Team Defense</span>
          <span className={`status-dot ${connected ? 'online' : 'offline'}`}>
            {connected ? '● LIVE' : '○ OFFLINE'}
          </span>
          {incidentEvents.length > 0 && (
            <span style={{
              fontSize: 11, background: 'rgba(239,68,68,0.15)', color: 'var(--critical)',
              padding: '2px 8px', borderRadius: 10, fontWeight: 600,
            }}>
              ⚡ {incidentEvents[0].action} triggered
            </span>
          )}
        </div>
        <nav className="nav">
          {tabs.map(t => (
            <button key={t.id} className={`nav-btn ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
              {t.badge && (
                <span style={{ 
                  marginLeft: 5, 
                  background: t.badge === 'LIVE' ? 'var(--critical)' : 'var(--critical)', 
                  color: '#fff', 
                  borderRadius: 8, 
                  fontSize: 9, 
                  padding: '1px 5px', 
                  fontWeight: 700,
                  animation: t.badge === 'LIVE' ? 'pulse 2s infinite' : 'none'
                }}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
          <div style={{ marginLeft: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {user.username} <span className={`badge badge-${user.role === 'admin' ? 'critical' : 'low'}`}>{user.role}</span>
            </span>
            <button className="btn" onClick={logout}>Sign out</button>
          </div>
        </nav>
      </header>

      <main className="main">
        {tab === 'dashboard' && <Dashboard stats={stats} alerts={alerts} timeline={timeline} />}
        {tab === 'simulation' && <LiveSimulationFeed attackEvents={attackEvents} agentStats={agentStats} simulationInfo={simulationInfo} />}
        {tab === 'alerts'    && <AlertsFeed alerts={alerts} onAcknowledge={acknowledgeAlert} />}
        {tab === 'incidents' && <IncidentsView />}
        {tab === 'campaigns' && <CampaignsView liveCampaigns={liveCampaigns} isAdmin={isAdmin} />}
        {tab === 'network'   && <NetworkGraph alerts={alerts} campaigns={liveCampaigns} />}
        {tab === 'risk'      && <RiskPanel liveRiskUpdates={liveRiskUpdates} />}
        {tab === 'agents'    && <AgentsView alerts={alerts} agents={agents} />}
        {tab === 'blocked'   && <BlockedIps ips={blockedIps} onUnblock={unblockIp} />}
        {tab === 'admin'     && isAdmin && <AdminPanel />}
      </main>
      
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  )
}

// ── Admin Panel ───────────────────────────────────────────────────────────────
function AdminPanel() {
  const [thresholds, setThresholds] = useState([])
  const [users, setUsers]           = useState([])
  const [newUser, setNewUser]       = useState({ username: '', password: '', role: 'analyst' })
  const [msg, setMsg]               = useState('')

  useEffect(() => {
    axios.get(`${BACKEND}/api/response/thresholds`).then(r => setThresholds(r.data)).catch(() => {})
    axios.get(`${BACKEND}/api/auth/users`).then(r => setUsers(r.data)).catch(() => {})
  }, [])

  async function updateThreshold(id, field, value) {
    await axios.put(`${BACKEND}/api/response/thresholds/${id}`, { [field]: value })
    setThresholds(prev => prev.map(t => t.id === id ? { ...t, [field]: value } : t))
  }

  async function addUser(e) {
    e.preventDefault()
    try {
      const { data } = await axios.post(`${BACKEND}/api/auth/users`, newUser)
      setUsers(prev => [...prev, data])
      setNewUser({ username: '', password: '', role: 'analyst' })
      setMsg('User created')
    } catch (err) { setMsg(err.response?.data?.error || 'Error') }
  }

  async function deleteUser(id) {
    await axios.delete(`${BACKEND}/api/auth/users/${id}`)
    setUsers(prev => prev.filter(u => u.id !== id))
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
      {/* Thresholds */}
      <div className="card">
        <div className="card-title">Response Thresholds</div>
        {thresholds.map(t => (
          <div key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{t.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.condition} → {t.action}</div>
            </div>
            <input
              type="number" min="1" value={t.threshold}
              onChange={e => updateThreshold(t.id, 'threshold', parseInt(e.target.value))}
              style={{ width: 60, background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)', padding: '4px 8px', borderRadius: 4, fontSize: 12 }}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={t.enabled}
                onChange={e => updateThreshold(t.id, 'enabled', e.target.checked)} />
              On
            </label>
          </div>
        ))}
      </div>

      {/* User management */}
      <div className="card">
        <div className="card-title">User Management</div>
        {users.map(u => (
          <div key={u.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ flex: 1, fontSize: 12 }}>{u.username}</span>
            <span className={`badge badge-${u.role === 'admin' ? 'critical' : 'low'}`}>{u.role}</span>
            <button className="btn btn-danger" onClick={() => deleteUser(u.id)} style={{ fontSize: 10 }}>✕</button>
          </div>
        ))}
        <form onSubmit={addUser} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>Add User</div>
          <input placeholder="Username" value={newUser.username} onChange={e => setNewUser(p => ({ ...p, username: e.target.value }))}
            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)', padding: '6px 10px', borderRadius: 4, fontSize: 12 }} />
          <input type="password" placeholder="Password" value={newUser.password} onChange={e => setNewUser(p => ({ ...p, password: e.target.value }))}
            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)', padding: '6px 10px', borderRadius: 4, fontSize: 12 }} />
          <select value={newUser.role} onChange={e => setNewUser(p => ({ ...p, role: e.target.value }))}
            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)', padding: '6px 10px', borderRadius: 4, fontSize: 12 }}>
            <option value="analyst">Analyst</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }}>Create User</button>
          {msg && <span style={{ fontSize: 11, color: 'var(--success)' }}>{msg}</span>}
        </form>
      </div>
    </div>
  )
}
