import { useState, useMemo } from 'react'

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
  return new Date(ts).toLocaleString()
}

export default function AlertsFeed({ alerts, onAcknowledge }) {
  const [sevFilter,   setSevFilter]   = useState('all')
  const [agentFilter, setAgentFilter] = useState('all')
  const [search,      setSearch]      = useState('')

  // Derive unique agent IDs from current alerts
  const agentIds = useMemo(() => {
    const ids = [...new Set(alerts.map(a => a.agent_id).filter(Boolean))]
    return ids.sort()
  }, [alerts])

  const filtered = alerts.filter(a => {
    if (sevFilter   !== 'all' && a.severity  !== sevFilter)   return false
    if (agentFilter !== 'all' && a.agent_id  !== agentFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (
        !a.description?.toLowerCase().includes(q) &&
        !a.ip_address?.includes(q) &&
        !a.attack_type?.includes(q) &&
        !a.agent_id?.includes(q)
      ) return false
    }
    return true
  })

  return (
    <div>
      {/* ── Filter bar ── */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          placeholder="Search alerts, IPs, agents…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            color: 'var(--text)', padding: '6px 12px', borderRadius: 6,
            fontSize: 13, flex: 1, minWidth: 200,
          }}
        />

        {/* Severity filter */}
        <div style={{ display: 'flex', gap: 4 }}>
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

        {/* Agent filter */}
        {agentIds.length > 0 && (
          <select
            value={agentFilter}
            onChange={e => setAgentFilter(e.target.value)}
            style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              color: 'var(--text)', padding: '6px 10px', borderRadius: 6,
              fontSize: 12, cursor: 'pointer',
            }}
          >
            <option value="all">All Agents</option>
            {agentIds.map(id => (
              <option key={id} value={id}>{id}</option>
            ))}
          </select>
        )}
      </div>

      {/* ── Table ── */}
      <div className="card" style={{ padding: 0 }}>
        <div
          className="table-header"
          style={{
            display: 'grid',
            gridTemplateColumns: '100px 130px 150px 1fr 110px 70px',
            gap: 10, padding: '8px 14px',
            background: 'var(--surface2)',
            borderRadius: '10px 10px 0 0',
            fontSize: 11, fontWeight: 600,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
          }}
        >
          <span>Time</span>
          <span>Agent</span>
          <span>Type</span>
          <span>Description</span>
          <span>Source IP</span>
          <span>Action</span>
        </div>

        {filtered.length === 0 && <div className="empty">No alerts match your filter</div>}

        <div style={{ maxHeight: 600, overflowY: 'auto' }}>
          {filtered.map(alert => (
            <div
              key={alert.id}
              className={alert.acknowledged ? 'acknowledged' : ''}
              style={{
                display: 'grid',
                gridTemplateColumns: '100px 130px 150px 1fr 110px 70px',
                gap: 10, padding: '9px 14px',
                borderBottom: '1px solid var(--border)',
                alignItems: 'center',
                opacity: alert.acknowledged ? 0.5 : 1,
                transition: 'background 0.1s',
              }}
            >
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                {formatTime(alert.timestamp)}
              </span>

              <span style={{
                fontSize: 11, fontFamily: 'monospace',
                color: 'var(--text)', background: 'var(--surface2)',
                padding: '2px 6px', borderRadius: 4,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
                title={alert.agent_id}
              >
                {alert.agent_id || '—'}
              </span>

              <div>
                <span className={`badge badge-${alert.severity}`}>{alert.severity}</span>
                <div style={{ fontSize: 11, marginTop: 2, color: 'var(--text)' }}>
                  {ATTACK_LABELS[alert.attack_type] || alert.attack_type}
                </div>
              </div>

              <span
                style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                title={alert.description}
              >
                {alert.description}
              </span>

              <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--accent)' }}>
                {alert.ip_address || '—'}
              </span>

              {!alert.acknowledged ? (
                <button className="btn" onClick={() => onAcknowledge(alert.id)}>ACK</button>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>✓ ACK</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
