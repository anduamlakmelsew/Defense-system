import { useState, useEffect, useMemo } from 'react'
import axios from 'axios'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''

const SEV_COLOR = {
  critical: '#ef4444',
  high:     '#f97316',
  medium:   '#eab308',
  low:      '#22c55e',
}

const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }

function fmt(ts) { return ts ? new Date(ts).toLocaleString() : '—' }
function fmtShort(ts) { return ts ? new Date(ts).toLocaleTimeString() : '—' }

function duration(start, end) {
  const ms = new Date(end) - new Date(start)
  if (ms < 60_000)  return `${Math.round(ms / 1000)}s`
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`
  return `${(ms / 3_600_000).toFixed(1)}h`
}

// ── Severity bar ──────────────────────────────────────────────────────────────
function SevBar({ counts }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1
  return (
    <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', width: 80 }}>
      {['critical', 'high', 'medium', 'low'].map(s =>
        counts[s] > 0 ? (
          <div
            key={s}
            style={{ width: `${(counts[s] / total) * 100}%`, background: SEV_COLOR[s] }}
            title={`${s}: ${counts[s]}`}
          />
        ) : null
      )}
    </div>
  )
}

// ── Mini SVG trend line ───────────────────────────────────────────────────────
function SparkLine({ alerts }) {
  const W = 80, H = 28, PAD = 2
  if (!alerts || alerts.length < 2) return <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>—</span>

  // Bucket by 5-minute intervals
  const buckets = {}
  for (const a of alerts) {
    const t = Math.floor(new Date(a.timestamp) / 300_000) * 300_000
    buckets[t] = (buckets[t] || 0) + 1
  }
  const vals = Object.values(buckets)
  const max  = Math.max(...vals, 1)
  const pts  = vals.map((v, i) => {
    const x = PAD + (i / (vals.length - 1)) * (W - PAD * 2)
    const y = H - PAD - ((v / max) * (H - PAD * 2))
    return `${x},${y}`
  }).join(' ')

  return (
    <svg width={W} height={H} style={{ display: 'block' }}>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
    </svg>
  )
}

// ── Campaign detail panel ─────────────────────────────────────────────────────
function CampaignDetail({ campaign, onClose }) {
  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    axios.get(`${BACKEND}/api/campaigns/${campaign.campaign_id}`)
      .then(r => { setAlerts(r.data.alerts || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [campaign.campaign_id])

  const sc = campaign.severity_counts || {}

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 200, padding: 24,
    }}>
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 12, width: '100%', maxWidth: 860,
        maxHeight: '90vh', display: 'flex', flexDirection: 'column',
      }}>
        {/* Header */}
        <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: 13, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4 }}>
              {campaign.campaign_id}
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted)' }}>
              <span>🕐 {fmt(campaign.start_time)} → {fmt(campaign.end_time)}</span>
              <span>⏱ {duration(campaign.start_time, campaign.end_time)}</span>
              <span className={`badge badge-${campaign.top_severity}`}>{campaign.top_severity}</span>
              <span className={`badge ${campaign.status === 'active' ? 'badge-high' : ''}`}
                    style={campaign.status !== 'active' ? { background: 'var(--surface2)', color: 'var(--text-muted)' } : {}}>
                {campaign.status}
              </span>
            </div>
          </div>
          <button className="btn" onClick={onClose} style={{ fontSize: 16, padding: '4px 12px' }}>✕</button>
        </div>

        {/* Stats row */}
        <div style={{ display: 'flex', gap: 12, padding: '16px 24px', flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
          {[
            { label: 'Total Alerts', value: campaign.total_alerts, color: 'var(--text)' },
            { label: 'Critical',     value: sc.critical || 0,      color: SEV_COLOR.critical },
            { label: 'High',         value: sc.high     || 0,      color: SEV_COLOR.high     },
            { label: 'Medium',       value: sc.medium   || 0,      color: SEV_COLOR.medium   },
            { label: 'Low',          value: sc.low      || 0,      color: SEV_COLOR.low      },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: 'var(--surface2)', borderRadius: 8, padding: '10px 16px', minWidth: 80, textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color }}>{value}</div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{label}</div>
            </div>
          ))}
          <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: '10px 16px', minWidth: 120 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Agents</div>
            <div style={{ fontSize: 11, fontFamily: 'monospace' }}>{(campaign.agents || []).join(', ') || '—'}</div>
          </div>
          <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: '10px 16px', minWidth: 120 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Attacker IPs</div>
            <div style={{ fontSize: 11, fontFamily: 'monospace' }}>{(campaign.ips || []).join(', ') || '—'}</div>
          </div>
        </div>

        {/* Alert list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 24px 24px' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', padding: '14px 0 8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Alerts ({alerts.length})
          </div>
          {loading && <div className="empty">Loading…</div>}
          {!loading && alerts.length === 0 && <div className="empty">No alerts found</div>}
          {alerts.map(a => (
            <div key={a.id} style={{
              display: 'grid', gridTemplateColumns: '90px 110px 1fr 110px',
              gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border)',
              alignItems: 'center',
            }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{fmtShort(a.timestamp)}</span>
              <span className={`badge badge-${a.severity}`}>{a.severity}</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.description}>{a.description}</span>
              <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--accent)' }}>{a.ip_address || '—'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Main CampaignsView ────────────────────────────────────────────────────────

export default function CampaignsView({ liveCampaigns = [], isAdmin = false }) {
  const [campaigns, setCampaigns]   = useState([])
  const [total, setTotal]           = useState(0)
  const [loading, setLoading]       = useState(true)
  const [selected, setSelected]     = useState(null)
  const [statusFilter, setStatus]   = useState('all')
  const [sevFilter, setSev]         = useState('all')
  const [search, setSearch]         = useState('')
  const [page, setPage]             = useState(0)
  const PAGE_SIZE = 20

  // Merge live Socket.IO campaigns into the list
  const merged = useMemo(() => {
    const map = {}
    for (const c of campaigns)    map[c.campaign_id] = c
    for (const c of liveCampaigns) map[c.campaign_id] = c  // live overrides DB
    return Object.values(map).sort((a, b) => new Date(b.start_time) - new Date(a.start_time))
  }, [campaigns, liveCampaigns])

  const filtered = useMemo(() => merged.filter(c => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false
    if (sevFilter    !== 'all' && c.top_severity !== sevFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!c.campaign_id.includes(q) &&
          !(c.agents || []).some(a => a.includes(q)) &&
          !(c.ips    || []).some(ip => ip.includes(q))) return false
    }
    return true
  }), [merged, statusFilter, sevFilter, search])

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ limit: 200, offset: 0 })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (sevFilter    !== 'all') params.set('severity', sevFilter)
      const { data: res } = await axios.get(`${BACKEND}/api/campaigns?${params}`)
      setCampaigns(res.data || [])
      setTotal(res.total || 0)
    } catch (e) { console.error('load campaigns:', e.message) }
    setLoading(false)
  }

  useEffect(() => { load() }, [statusFilter, sevFilter])

  const cols = isAdmin
    ? '180px 140px 140px 70px 80px 80px 1fr 60px 80px'
    : '180px 140px 140px 70px 80px 80px 1fr 60px'

  return (
    <div>
      {/* Filter bar */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          placeholder="Search campaign ID, agent, IP…"
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(0) }}
          style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            color: 'var(--text)', padding: '6px 12px', borderRadius: 6,
            fontSize: 13, flex: 1, minWidth: 200,
          }}
        />
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'active', 'closed'].map(s => (
            <button key={s} className="btn"
              onClick={() => { setStatus(s); setPage(0) }}
              style={statusFilter === s ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : {}}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'critical', 'high', 'medium', 'low'].map(s => (
            <button key={s} className="btn"
              onClick={() => { setSev(s); setPage(0) }}
              style={sevFilter === s ? { borderColor: SEV_COLOR[s] || 'var(--accent)', color: SEV_COLOR[s] || 'var(--accent)' } : {}}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
          {filtered.length} campaign{filtered.length !== 1 ? 's' : ''}
        </span>
        <a
          href={`${BACKEND}/api/export/campaigns?${statusFilter !== 'all' ? `status=${statusFilter}&` : ''}${sevFilter !== 'all' ? `severity=${sevFilter}` : ''}`}
          download
          style={{
            background: 'none', border: '1px solid var(--border)', color: 'var(--text-muted)',
            padding: '4px 10px', borderRadius: 4, fontSize: 11, textDecoration: 'none',
            cursor: 'pointer',
          }}
        >
          ⬇ CSV
        </a>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0 }}>
        <div style={{
          display: 'grid', gridTemplateColumns: cols,
          gap: 10, padding: '8px 14px',
          background: 'var(--surface2)', borderRadius: '10px 10px 0 0',
          fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase',
        }}>
          <span>Campaign ID</span>
          <span>Start</span>
          <span>End</span>
          <span>Alerts</span>
          <span>Severity</span>
          <span>Status</span>
          <span>Agents / IPs</span>
          <span>Detail</span>
          {isAdmin && <span>Action</span>}
        </div>

        {loading && <div className="empty">Loading…</div>}
        {!loading && paged.length === 0 && <div className="empty">No campaigns match your filter</div>}

        {paged.map(c => (
          <div key={c.campaign_id} style={{
            display: 'grid', gridTemplateColumns: cols,
            gap: 10, padding: '10px 14px',
            borderBottom: '1px solid var(--border)',
            alignItems: 'center',
          }}>
            <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={c.campaign_id}>
              {c.campaign_id}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmt(c.start_time)}</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmt(c.end_time)}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{c.total_alerts}</span>
            <div>
              <span className={`badge badge-${c.top_severity}`}>{c.top_severity}</span>
              <div style={{ marginTop: 4 }}>
                <SevBar counts={c.severity_counts || {}} />
              </div>
            </div>
            <span style={{
              fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
              background: c.status === 'active' ? 'rgba(249,115,22,0.15)' : 'var(--surface2)',
              color: c.status === 'active' ? 'var(--high)' : 'var(--text-muted)',
            }}>
              {c.status.toUpperCase()}
            </span>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden' }}>
              <div style={{ fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {(c.agents || []).slice(0, 2).join(', ')}{(c.agents || []).length > 2 ? ` +${c.agents.length - 2}` : ''}
              </div>
              <div style={{ fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.7 }}>
                {(c.ips || []).slice(0, 2).join(', ')}{(c.ips || []).length > 2 ? ` +${c.ips.length - 2}` : ''}
              </div>
            </div>
            <button className="btn" onClick={() => setSelected(c)}>View</button>
            {isAdmin && (
              <button className="btn btn-danger"
                onClick={async () => {
                  try {
                    await axios.post(`${BACKEND}/api/response/trigger`, { campaign_id: c.campaign_id, action: 'block_ips' })
                  } catch (e) { alert(e.response?.data?.error || 'Error') }
                }}
                style={{ fontSize: 10 }}
                title="Block all IPs in this campaign"
              >
                🚫 Block
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Pagination */}
      {filtered.length > PAGE_SIZE && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
          <button className="btn" disabled={page === 0} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>
            {page + 1} / {Math.ceil(filtered.length / PAGE_SIZE)}
          </span>
          <button className="btn" disabled={(page + 1) * PAGE_SIZE >= filtered.length} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}

      {/* Detail modal */}
      {selected && <CampaignDetail campaign={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
