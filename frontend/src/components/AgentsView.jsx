import { useMemo, useState } from 'react'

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

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }

function severityColor(s) {
  return { critical: '#ef4444', high: '#f97316', medium: '#eab308', low: '#22c55e' }[s] || '#64748b'
}

function formatTime(ts) {
  return ts ? new Date(ts).toLocaleTimeString() : '—'
}

function formatDateTime(ts) {
  return ts ? new Date(ts).toLocaleString() : '—'
}

/**
 * Merge DB agent rows with in-memory alert groups.
 * DB rows provide hostname/role/ip; alert groups provide live counts.
 */
function buildGroups(alerts, dbAgents) {
  // Index DB agents by agent_id
  const dbMap = {}
  for (const a of dbAgents) dbMap[a.agent_id] = a

  // Build groups from in-memory alerts
  const map = {}
  for (const alert of alerts) {
    const id = alert.agent_id || 'unknown'
    if (!map[id]) {
      map[id] = {
        agent_id:      id,
        alerts:        [],
        criticalCount: 0,
        highCount:     0,
        lastSeen:      null,
        attackTypes:   {},
      }
    }
    const g = map[id]
    g.alerts.push(alert)
    if (alert.severity === 'critical') g.criticalCount++
    if (alert.severity === 'high')     g.highCount++
    if (!g.lastSeen || new Date(alert.timestamp) > new Date(g.lastSeen)) {
      g.lastSeen = alert.timestamp
    }
    g.attackTypes[alert.attack_type] = (g.attackTypes[alert.attack_type] || 0) + 1
  }

  // Merge DB metadata into groups; also add DB-only agents (no live alerts yet)
  for (const db of dbAgents) {
    if (!map[db.agent_id]) {
      map[db.agent_id] = {
        agent_id:      db.agent_id,
        alerts:        [],
        criticalCount: db.critical_count || 0,
        highCount:     db.high_count     || 0,
        lastSeen:      db.last_seen      || null,
        attackTypes:   {},
      }
    }
    // Attach DB metadata
    map[db.agent_id].db = db
  }

  return Object.values(map).sort(
    (a, b) => new Date(b.lastSeen || 0) - new Date(a.lastSeen || 0)
  )
}

// ── AgentCard ─────────────────────────────────────────────────────────────────

function AgentCard({ group, isSelected, onClick }) {
  const topType     = Object.entries(group.attackTypes).sort((a, b) => b[1] - a[1])[0]
  const statusColor = group.criticalCount > 0 ? '#ef4444'
                    : group.highCount     > 0 ? '#f97316'
                    : '#22c55e'
  const db = group.db

  return (
    <div
      className={`agent-card ${isSelected ? 'selected' : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick()}
    >
      <div className="agent-card-header">
        <span className="agent-status-dot" style={{ background: statusColor }} />
        <span className="agent-id">{group.agent_id}</span>
        <span className="agent-alert-count">{db?.total_alerts ?? group.alerts.length}</span>
      </div>
      {db && (
        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4, fontFamily: 'monospace' }}>
          {db.hostname && <span>{db.hostname}</span>}
          {db.role     && <span style={{ marginLeft: 6, opacity: 0.7 }}>{db.role}</span>}
        </div>
      )}
      <div className="agent-card-meta">
        <span className="agent-meta-item">🕐 {formatTime(group.lastSeen)}</span>
        {topType && (
          <span className="agent-meta-item">⚠ {ATTACK_LABELS[topType[0]] || topType[0]}</span>
        )}
      </div>
      <div className="agent-severity-bar">
        {group.criticalCount > 0 && (
          <span className="sev-pill sev-critical">{group.criticalCount} critical</span>
        )}
        {group.highCount > 0 && (
          <span className="sev-pill sev-high">{group.highCount} high</span>
        )}
      </div>
    </div>
  )
}

// ── AgentDetail ───────────────────────────────────────────────────────────────

function AgentDetail({ group }) {
  const [sevFilter, setSevFilter] = useState('all')
  const db = group.db

  const sorted = [...group.alerts]
    .sort((a, b) => {
      const sd = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
      return sd !== 0 ? sd : new Date(b.timestamp) - new Date(a.timestamp)
    })
    .filter(a => sevFilter === 'all' || a.severity === sevFilter)

  const topTypes = Object.entries(group.attackTypes).sort((a, b) => b[1] - a[1]).slice(0, 8)
  const maxCount = topTypes[0]?.[1] || 1

  return (
    <div className="agent-detail">
      {/* Header */}
      <div className="agent-detail-header">
        <div>
          <div className="agent-detail-title">{group.agent_id}</div>
          <div className="agent-detail-sub" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {db?.hostname   && <span>🖥 {db.hostname}</span>}
            {db?.ip_address && <span style={{ fontFamily: 'monospace' }}>📡 {db.ip_address}</span>}
            {db?.role       && <span>🏷 {db.role}</span>}
            <span>
              {db?.total_alerts ?? group.alerts.length} alerts ·
              last seen {formatDateTime(group.lastSeen || db?.last_seen)}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['all', 'critical', 'high', 'medium', 'low'].map(s => (
            <button
              key={s}
              className="btn"
              onClick={() => setSevFilter(s)}
              style={sevFilter === s ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : {}}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* DB stats row */}
      {db && (
        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { label: 'Total',    value: db.total_alerts,   color: 'var(--text)'     },
            { label: 'Critical', value: db.critical_count, color: 'var(--critical)' },
            { label: 'High',     value: db.high_count,     color: 'var(--high)'     },
            { label: 'Medium',   value: db.medium_count,   color: 'var(--medium)'   },
            { label: 'Low',      value: db.low_count,      color: 'var(--low)'      },
          ].map(({ label, value, color }) => (
            <div key={label} style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 8, padding: '10px 16px', textAlign: 'center', minWidth: 70,
            }}>
              <div style={{ fontSize: 20, fontWeight: 700, color }}>{value ?? 0}</div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="agent-detail-body">
        {/* Attack type breakdown */}
        {topTypes.length > 0 && (
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-title">Attack Breakdown</div>
            {topTypes.map(([type, count]) => (
              <div key={type} className="attack-type-bar">
                <div className="bar-label">{ATTACK_LABELS[type] || type}</div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${(count / maxCount) * 100}%` }} />
                </div>
                <div className="bar-count">{count}</div>
              </div>
            ))}
          </div>
        )}

        {/* Alert list */}
        <div className="card" style={{ padding: 0 }}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '90px 110px 1fr 110px',
            gap: 12, padding: '8px 14px',
            background: 'var(--surface2)',
            borderRadius: '10px 10px 0 0',
            fontSize: 11, fontWeight: 600,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
          }}>
            <span>Time</span>
            <span>Severity</span>
            <span>Description</span>
            <span>Source IP</span>
          </div>

          {sorted.length === 0 && (
            <div className="empty">
              {group.alerts.length === 0
                ? 'No live alerts — historical data in DB'
                : 'No alerts match this filter'}
            </div>
          )}

          <div style={{ maxHeight: 400, overflowY: 'auto' }}>
            {sorted.map(alert => (
              <div key={alert.id} style={{
                display: 'grid',
                gridTemplateColumns: '90px 110px 1fr 110px',
                gap: 12, padding: '9px 14px',
                borderBottom: '1px solid var(--border)',
                alignItems: 'center',
              }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                  {formatTime(alert.timestamp)}
                </span>
                <span className={`badge badge-${alert.severity}`}>{alert.severity}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={alert.description}>
                  {alert.description}
                </span>
                <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--accent)' }}>
                  {alert.ip_address || '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── AgentsView ────────────────────────────────────────────────────────────────

/**
 * Props:
 *   alerts  — live in-memory alerts from Socket.IO
 *   agents  — DB agent rows from GET /api/agents
 */
export default function AgentsView({ alerts, agents = [] }) {
  const [selectedAgent, setSelectedAgent] = useState(null)

  const groups = useMemo(() => buildGroups(alerts, agents), [alerts, agents])

  const activeGroup = groups.find(g => g.agent_id === selectedAgent) || groups[0] || null

  return (
    <div className="agents-layout">
      {/* Left panel */}
      <div className="agents-sidebar">
        <div className="card-title" style={{ padding: '0 4px 12px' }}>
          {groups.length} Agent{groups.length !== 1 ? 's' : ''}
        </div>
        {groups.length === 0 && (
          <div className="empty">No agents yet.<br />Start the simulation.</div>
        )}
        {groups.map(g => (
          <AgentCard
            key={g.agent_id}
            group={g}
            isSelected={g.agent_id === activeGroup?.agent_id}
            onClick={() => setSelectedAgent(g.agent_id)}
          />
        ))}
      </div>

      {/* Right panel */}
      <div className="agents-main">
        {activeGroup
          ? <AgentDetail group={activeGroup} />
          : <div className="empty" style={{ marginTop: 60 }}>Select an agent to view details</div>
        }
      </div>
    </div>
  )
}
