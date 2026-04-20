import { useMemo } from 'react'
import Stats from './Stats'
import TrendChart from './TrendChart'
import AgentTrendChart from './AgentTrendChart'

const ATTACK_LABELS = {
  ssh_brute_force:      'SSH Brute Force',
  suspicious_login:     'Suspicious Login',
  privilege_escalation: 'Privilege Escalation',
  port_scan:            'Port Scan',
  sqli:                 'SQL Injection',
  xss:                  'XSS Attack',
  path_traversal:       'Path Traversal',
  dos_flood:            'DoS Flood',
  file_integrity:       'File Integrity',
  reverse_shell:        'Reverse Shell',
}

function formatTime(ts) {
  return new Date(ts).toLocaleTimeString()
}

function severityColor(s) {
  return { critical: '#ef4444', high: '#f97316', medium: '#eab308', low: '#22c55e' }[s] || '#64748b'
}

/** Summarise alerts per agent_id */
function buildAgentSummary(alerts) {
  const map = {}
  for (const a of alerts) {
    const id = a.agent_id || 'unknown'
    if (!map[id]) map[id] = { agent_id: id, total: 0, critical: 0, high: 0, lastSeen: null }
    map[id].total++
    if (a.severity === 'critical') map[id].critical++
    if (a.severity === 'high')     map[id].high++
    if (!map[id].lastSeen || new Date(a.timestamp) > new Date(map[id].lastSeen)) {
      map[id].lastSeen = a.timestamp
    }
  }
  return Object.values(map).sort((a, b) => b.total - a.total)
}

export default function Dashboard({ stats, alerts, timeline = [] }) {
  const recentAlerts  = alerts.slice(0, 10)
  const byType        = stats?.alerts_by_type || []
  const maxCount      = byType[0]?.count || 1
  const agentSummary  = useMemo(() => buildAgentSummary(alerts), [alerts])
  return (
    <div>
      <Stats stats={stats} />

      <div className="dashboard-grid">
        {/* ── Recent Alerts ── */}
        <div className="card">
          <div className="card-title">Recent Alerts</div>
          {recentAlerts.length === 0 && <div className="empty">No alerts yet</div>}
          {recentAlerts.map(alert => (
            <div key={alert.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: severityColor(alert.severity), marginTop: 5, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {ATTACK_LABELS[alert.attack_type] || alert.attack_type}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {formatTime(alert.timestamp)}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {alert.description}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                  {alert.ip_address && (
                    <span style={{ fontSize: 11, color: 'var(--accent)', fontFamily: 'monospace' }}>
                      {alert.ip_address}
                    </span>
                  )}
                  {alert.agent_id && (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      [{alert.agent_id}]
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Attack Distribution ── */}
        <div className="card">
          <div className="card-title">Attack Distribution</div>
          {byType.length === 0 && <div className="empty">No data yet</div>}
          {byType.map(item => (
            <div key={item.attack_type} className="attack-type-bar">
              <div className="bar-label">{ATTACK_LABELS[item.attack_type] || item.attack_type}</div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(item.count / maxCount) * 100}%` }} />
              </div>
              <div className="bar-count">{item.count}</div>
            </div>
          ))}
        </div>

        {/* ── Agent Activity ── */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <div className="card-title">Agent Activity</div>
          {agentSummary.length === 0 && <div className="empty">No agent data yet</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {agentSummary.map(a => (
              <div key={a.agent_id} style={{
                background: 'var(--surface2)', borderRadius: 8,
                padding: '12px 14px', border: '1px solid var(--border)',
              }}>
                <div style={{ fontSize: 12, fontWeight: 600, fontFamily: 'monospace', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {a.agent_id}
                </div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>{a.total}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', alignSelf: 'flex-end', paddingBottom: 2 }}>alerts</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {a.critical > 0 && <span className="badge badge-critical">{a.critical} crit</span>}
                  {a.high     > 0 && <span className="badge badge-high">{a.high} high</span>}
                </div>
                {a.lastSeen && (
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6 }}>
                    last: {formatTime(a.lastSeen)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* ── Trend Chart ── */}
        <div style={{ gridColumn: '1 / -1' }}>
          <TrendChart timeline={timeline} hours={24} />
        </div>

        {/* ── Per-Agent Trend ── */}
        <div style={{ gridColumn: '1 / -1' }}>
          <AgentTrendChart alerts={alerts} />
        </div>
      </div>
    </div>
  )
}
