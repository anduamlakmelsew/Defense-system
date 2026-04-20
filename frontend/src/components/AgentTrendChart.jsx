import { useMemo } from 'react'

/**
 * AgentTrendChart
 * Pure-SVG line chart showing per-agent alert frequency over the last 2 hours,
 * bucketed into 5-minute intervals.
 *
 * Props:
 *   alerts — array of alert objects (in-memory, from Socket.IO + initial fetch)
 */

const AGENT_COLORS = [
  '#3b82f6', '#f97316', '#22c55e', '#a855f7',
  '#ef4444', '#eab308', '#06b6d4', '#ec4899',
]

const BUCKET_MS  = 5 * 60_000   // 5 minutes
const WINDOW_MS  = 2 * 60 * 60_000  // 2 hours
const CHART_H    = 130
const PAD        = { top: 10, right: 10, bottom: 28, left: 36 }

export default function AgentTrendChart({ alerts = [] }) {
  const { agentIds, bucketKeys, series, maxVal } = useMemo(() => {
    const now    = Date.now()
    const cutoff = now - WINDOW_MS

    // Build bucket keys (every 5 min for last 2h)
    const numBuckets = Math.ceil(WINDOW_MS / BUCKET_MS)
    const firstBucket = Math.floor(cutoff / BUCKET_MS) * BUCKET_MS
    const bucketKeys = Array.from({ length: numBuckets }, (_, i) => firstBucket + i * BUCKET_MS)

    // Count per agent per bucket
    const counts = {}  // agent_id → Map<bucketTs, count>
    for (const a of alerts) {
      const ts = new Date(a.timestamp).getTime()
      if (ts < cutoff) continue
      const bucket = Math.floor(ts / BUCKET_MS) * BUCKET_MS
      const id = a.agent_id || 'unknown'
      if (!counts[id]) counts[id] = new Map()
      counts[id].set(bucket, (counts[id].get(bucket) || 0) + 1)
    }

    const agentIds = Object.keys(counts)
    if (agentIds.length === 0) return { agentIds: [], bucketKeys, series: {}, maxVal: 1 }

    // Build series arrays aligned to bucketKeys
    const series = {}
    let maxVal = 1
    for (const id of agentIds) {
      series[id] = bucketKeys.map(b => counts[id].get(b) || 0)
      maxVal = Math.max(maxVal, ...series[id])
    }

    return { agentIds, bucketKeys, series, maxVal }
  }, [alerts])

  const innerW = Math.max(bucketKeys.length * 14, 300)
  const innerH = CHART_H - PAD.top - PAD.bottom
  const totalW = innerW + PAD.left + PAD.right

  const gridLines = [0, 0.5, 1].map(f => ({
    y:     PAD.top + innerH * (1 - f),
    label: Math.round(maxVal * f),
  }))

  function toPoints(vals) {
    return vals.map((v, i) => {
      const x = PAD.left + (i / Math.max(vals.length - 1, 1)) * innerW
      const y = PAD.top + innerH * (1 - v / maxVal)
      return `${x},${y}`
    }).join(' ')
  }

  if (agentIds.length === 0) {
    return (
      <div className="card">
        <div className="card-title">Per-Agent Alert Trend — last 2h</div>
        <div className="empty">No recent alert data</div>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="card-title" style={{ marginBottom: 10 }}>
        Per-Agent Alert Trend — last 2h (5-min buckets)
        <a
          href={`${import.meta.env.VITE_BACKEND_URL || ''}/api/export/agent-trends?hours=2`}
          download
          style={{ marginLeft: 12, fontSize: 11, color: 'var(--text-muted)', textDecoration: 'none', border: '1px solid var(--border)', padding: '2px 8px', borderRadius: 4 }}
        >
          ⬇ CSV
        </a>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, marginBottom: 8, flexWrap: 'wrap' }}>
        {agentIds.map((id, i) => (
          <span key={id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-muted)' }}>
            <span style={{ width: 20, height: 2, background: AGENT_COLORS[i % AGENT_COLORS.length], display: 'inline-block', borderRadius: 1 }} />
            {id}
          </span>
        ))}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <svg width={totalW} height={CHART_H} style={{ display: 'block' }} role="img" aria-label="Per-agent alert trend">
          {/* Grid */}
          {gridLines.map(({ y, label }) => (
            <g key={label}>
              <line x1={PAD.left} y1={y} x2={totalW - PAD.right} y2={y}
                    stroke="var(--border)" strokeWidth={1} />
              <text x={PAD.left - 4} y={y + 4} textAnchor="end" fontSize={9} fill="var(--text-muted)">
                {label}
              </text>
            </g>
          ))}

          {/* Lines per agent */}
          {agentIds.map((id, i) => (
            <polyline
              key={id}
              points={toPoints(series[id])}
              fill="none"
              stroke={AGENT_COLORS[i % AGENT_COLORS.length]}
              strokeWidth={1.5}
              opacity={0.85}
            />
          ))}

          {/* X-axis labels every 6 buckets (30 min) */}
          {bucketKeys.map((b, i) => i % 6 === 0 ? (
            <text
              key={b}
              x={PAD.left + (i / Math.max(bucketKeys.length - 1, 1)) * innerW}
              y={CHART_H - 4}
              textAnchor="middle" fontSize={8} fill="var(--text-muted)"
            >
              {new Date(b).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </text>
          ) : null)}
        </svg>
      </div>
    </div>
  )
}
