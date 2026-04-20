export default function Stats({ stats }) {
  if (!stats) return <div className="empty">Loading stats...</div>

  const cards = [
    { label: 'Total Alerts',     value: stats.total_alerts,     cls: 'stat-critical' },
    { label: 'Open Incidents',   value: stats.open_incidents,   cls: 'stat-high'     },
    { label: 'Active Campaigns', value: stats.active_campaigns, cls: 'stat-high'     },
    { label: 'Active Agents',    value: stats.active_agents,    cls: 'stat-accent'   },
    { label: 'Blocked IPs',      value: stats.blocked_ips,      cls: 'stat-success'  },
    { label: 'Alerts / Hour',    value: stats.alerts_last_hour, cls: ''              },
    { label: 'Logs Processed',   value: stats.total_logs,       cls: ''              },
  ]

  return (
    <div className="stats-grid">
      {cards.map(({ label, value, cls }) => (
        <div key={label} className={`stat-card ${cls}`}>
          <div className="stat-value">{value ?? '—'}</div>
          <div className="stat-label">{label}</div>
        </div>
      ))}
    </div>
  )
}
