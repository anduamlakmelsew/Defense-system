import { useState, useEffect } from 'react'

export default function LiveSimulationFeed({ attackEvents, agentStats, simulationInfo }) {
  const [filter, setFilter] = useState('all')
  const [sortBy, setSortBy] = useState('time')
  const [showStats, setShowStats] = useState(true)
  const [showHelp, setShowHelp] = useState(false)

  // Calculate real-time metrics
  const totalAttacks = attackEvents.length
  const totalAlerts = attackEvents.reduce((sum, e) => sum + e.alert_count, 0)
  const attacksPerSec = simulationInfo?.duration 
    ? (totalAttacks / simulationInfo.duration).toFixed(2) 
    : '0.00'
  
  // Get unique attack types
  const attackTypes = [...new Set(attackEvents.map(e => e.attack_type))]
  
  // Filter events
  const filteredEvents = filter === 'all' 
    ? attackEvents 
    : attackEvents.filter(e => e.attack_type === filter)

  // Get severity color based on alert count
  const getSeverityColor = (alertCount) => {
    if (alertCount === 0) return 'var(--text-muted)'
    if (alertCount >= 5) return 'var(--critical)'
    if (alertCount >= 3) return 'var(--high)'
    if (alertCount >= 1) return 'var(--medium)'
    return 'var(--low)'
  }

  // Format attack type for display
  const formatAttackType = (type) => {
    return type.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, height: '100%' }}>
      {/* Help Modal */}
      {showHelp && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.8)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 20
        }} onClick={() => setShowHelp(false)}>
          <div className="card" style={{ 
            maxWidth: 600, maxHeight: '80vh', overflow: 'auto', padding: 24 
          }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 16, color: 'var(--accent)' }}>
              Live Simulation Help
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text)' }}>
              <p><strong>What is this?</strong></p>
              <p>This dashboard shows real-time attack simulation events as they happen. All attacks are simulated and safe.</p>
              
              <p style={{ marginTop: 16 }}><strong>How to start simulation:</strong></p>
              <ol style={{ paddingLeft: 20 }}>
                <li>Ensure backend is running on port 4000</li>
                <li>Run: <code style={{ background: 'var(--surface2)', padding: '2px 6px', borderRadius: 3 }}>node backend/scripts/simulateAgents.js</code></li>
                <li>Watch this dashboard for live events</li>
              </ol>
              
              <p style={{ marginTop: 16 }}><strong>Color Coding:</strong></p>
              <ul style={{ paddingLeft: 20 }}>
                <li><span style={{ color: 'var(--critical)' }}>Red (5+ alerts)</span> - Critical severity</li>
                <li><span style={{ color: 'var(--high)' }}>Orange (3-4 alerts)</span> - High severity</li>
                <li><span style={{ color: 'var(--medium)' }}>Blue (1-2 alerts)</span> - Medium/Low severity</li>
                <li><span style={{ color: 'var(--text-muted)' }}>Gray (0 alerts)</span> - No detection</li>
              </ul>
              
              <p style={{ marginTop: 16 }}><strong>Features:</strong></p>
              <ul style={{ paddingLeft: 20 }}>
                <li>Filter by attack type</li>
                <li>Sort by time, alerts, or agent</li>
                <li>Sound notification for critical alerts</li>
                <li>Real-time agent statistics</li>
              </ul>
            </div>
            <button 
              className="btn" 
              onClick={() => setShowHelp(false)}
              style={{ marginTop: 16, width: '100%' }}
            >
              Got it!
            </button>
          </div>
        </div>
      )}

      {/* Header with stats */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div className="card" style={{ flex: 1, minWidth: 200, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Total Attacks</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--accent)' }}>{totalAttacks}</div>
        </div>
        <div className="card" style={{ flex: 1, minWidth: 200, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Total Alerts</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--critical)' }}>{totalAlerts}</div>
        </div>
        <div className="card" style={{ flex: 1, minWidth: 200, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Attacks/sec</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--success)' }}>{attacksPerSec}</div>
        </div>
        <div className="card" style={{ flex: 1, minWidth: 200, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Active Agents</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--info)' }}>
            {Object.keys(agentStats).length}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Filter:</span>
          <select 
            value={filter} 
            onChange={e => setFilter(e.target.value)}
            style={{ 
              background: 'var(--surface2)', 
              border: '1px solid var(--border)', 
              color: 'var(--text)', 
              padding: '4px 8px', 
              borderRadius: 4, 
              fontSize: 12 
            }}
          >
            <option value="all">All Types ({totalAttacks})</option>
            {attackTypes.map(type => (
              <option key={type} value={type}>
                {formatAttackType(type)} ({attackEvents.filter(e => e.attack_type === type).length})
              </option>
            ))}
          </select>
        </div>
        
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Sort:</span>
          <select 
            value={sortBy} 
            onChange={e => setSortBy(e.target.value)}
            style={{ 
              background: 'var(--surface2)', 
              border: '1px solid var(--border)', 
              color: 'var(--text)', 
              padding: '4px 8px', 
              borderRadius: 4, 
              fontSize: 12 
            }}
          >
            <option value="time">Time (Newest)</option>
            <option value="alerts">Alert Count</option>
            <option value="agent">Agent ID</option>
          </select>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
          <input 
            type="checkbox" 
            checked={showStats} 
            onChange={e => setShowStats(e.target.checked)} 
          />
          Show Agent Stats
        </label>

        <button 
          className="btn" 
          onClick={() => setShowHelp(true)}
          style={{ marginLeft: 'auto', fontSize: 12, padding: '4px 12px' }}
        >
          ❓ Help
        </button>
      </div>

      {/* Agent Stats Panel */}
      {showStats && Object.keys(agentStats).length > 0 && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: 'var(--text)' }}>
            Agent Statistics
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
            {Object.entries(agentStats).map(([agentId, stats]) => (
              <div 
                key={agentId}
                style={{ 
                  background: 'var(--surface2)', 
                  padding: 12, 
                  borderRadius: 6,
                  border: '1px solid var(--border)'
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)', marginBottom: 6 }}>
                  {agentId}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                  <span>Attacks: {stats.total_attacks}</span>
                  <span style={{ color: 'var(--critical)' }}>Alerts: {stats.total_alerts}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Attack Feed */}
      <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: 16, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>
            Live Attack Stream
            <span style={{ 
              marginLeft: 8, 
              fontSize: 10, 
              background: 'var(--critical)', 
              color: '#fff', 
              padding: '2px 6px', 
              borderRadius: 8,
              fontWeight: 700
            }}>
              LIVE
            </span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {filteredEvents.length} events
          </div>
        </div>
        
        <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
          {filteredEvents.length === 0 ? (
            <div style={{ 
              textAlign: 'center', 
              padding: 40, 
              color: 'var(--text-muted)', 
              fontSize: 12 
            }}>
              {attackEvents.length === 0 ? (
                <>
                  <div style={{ fontSize: 48, marginBottom: 16 }}>⚡</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>
                    Waiting for simulation to start...
                  </div>
                  <div style={{ fontSize: 12 }}>
                    Run: <code style={{ background: 'var(--surface2)', padding: '2px 6px', borderRadius: 3 }}>
                      node backend/scripts/simulateAgents.js
                    </code>
                  </div>
                </>
              ) : (
                'No events match the current filter'
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredEvents.map((event, idx) => (
                <div 
                  key={`${event.agent_id}-${event.attack_number}-${idx}`}
                  style={{ 
                    background: 'var(--surface2)', 
                    padding: 12, 
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'center',
                    animation: 'slideIn 0.3s ease-out'
                  }}
                >
                  {/* Attack number badge */}
                  <div style={{ 
                    minWidth: 40,
                    height: 40,
                    borderRadius: 6,
                    background: 'var(--surface)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--text-muted)'
                  }}>
                    #{event.attack_number}
                  </div>

                  {/* Event details */}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ 
                        fontSize: 12, 
                        fontWeight: 600, 
                        color: 'var(--accent)' 
                      }}>
                        {event.agent_id}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {event.hostname}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>
                      {formatAttackType(event.attack_type)}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {event.log_count} log(s) → {event.alert_count} alert(s)
                    </div>
                  </div>

                  {/* Alert indicator */}
                  <div style={{ 
                    minWidth: 60,
                    textAlign: 'center'
                  }}>
                    <div style={{ 
                      fontSize: 20, 
                      fontWeight: 700, 
                      color: getSeverityColor(event.alert_count)
                    }}>
                      {event.alert_count}
                    </div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      alerts
                    </div>
                  </div>

                  {/* Timestamp */}
                  <div style={{ 
                    fontSize: 10, 
                    color: 'var(--text-muted)',
                    minWidth: 80,
                    textAlign: 'right'
                  }}>
                    {new Date(event.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes slideIn {
          from {
            opacity: 0;
            transform: translateX(-20px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
      `}</style>
    </div>
  )
}
