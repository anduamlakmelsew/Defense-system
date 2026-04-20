function formatTime(ts) {
  return new Date(ts).toLocaleString()
}

export default function BlockedIps({ ips, onUnblock }) {
  return (
    <div>
      <div className="card" style={{ padding: 0 }}>
        <div
          className="table-header"
          style={{
            display: 'grid',
            gridTemplateColumns: '140px 1fr 160px 80px',
            gap: 12, padding: '10px 14px',
            background: 'var(--surface2)',
            borderRadius: '10px 10px 0 0'
          }}
        >
          <span>IP Address</span>
          <span>Reason</span>
          <span>Blocked At</span>
          <span>Action</span>
        </div>

        {ips.length === 0 && <div className="empty">No blocked IPs</div>}

        {ips.map(ip => (
          <div
            key={ip.id}
            style={{
              display: 'grid',
              gridTemplateColumns: '140px 1fr 160px 80px',
              gap: 12, padding: '10px 14px',
              borderBottom: '1px solid var(--border)',
              alignItems: 'center'
            }}
          >
            <span style={{ fontFamily: 'monospace', color: 'var(--critical)', fontSize: 13 }}>
              {ip.ip_address}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ip.reason}</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(ip.blocked_at)}</span>
            <button className="btn btn-danger" onClick={() => onUnblock(ip.id)}>Unblock</button>
          </div>
        ))}
      </div>
    </div>
  )
}
