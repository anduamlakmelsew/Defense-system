import { useMemo } from 'react'

/**
 * TrendChart
 * Pure-SVG bar chart showing alert frequency over time.
 * No external charting library required.
 *
 * Props:
 *   timeline  — array of { bucket: ISO string, attack_type, severity, count }
 *   hours     — look-back window label (default 24)
 */

const SEVERITY_COLORS = {
  critical: '#ef4444',
  high:     '#f97316',
  medium:   '#eab308',
  low:      '#22c55e',
}

const CHART_H   = 120
const CHART_PAD = { top: 10, right: 10, bottom: 28, left: 36 }

export default function TrendChart({ timeline = [], hours = 24 }) {
  // Aggregate by bucket (hour) → total count
  const buckets = useMemo(() => {
    const map = {}
    for (const row of timeline) {
      const key = row.bucket
      if (!map[key]) map[key] = { bucket: key, total: 0, bySeverity: {} }
      map[key].total += parseInt(row.count)
      map[key].bySeverity[row.severity] =
        (map[key].bySeverity[row.severity] || 0) + parseInt(row.count)
    }
    return Object.values(map).sort((a, b) => new Date(a.bucket) - new Date(b.bucket))
  }, [timeline])

  if (buckets.length === 0) {
    return (
      <div className="card">
        <div className="card-title">Alert Trend — last {hours}h</div>
        <div className="empty">No timeline data yet</div>
      </div>
    )
  }

  const maxVal  = Math.max(...buckets.map(b => b.total), 1)
  const innerW  = Math.max(buckets.length * 28, 300)
  const innerH  = CHART_H - CHART_PAD.top - CHART_PAD.bottom
  const totalW  = innerW + CHART_PAD.left + CHART_PAD.right

  // Y-axis grid lines
  const gridLines = [0, 0.25, 0.5, 0.75, 1].map(f => ({
    y:     CHART_PAD.top + innerH * (1 - f),
    label: Math.round(maxVal * f),
  }))

  return (
    <div className="card">
      <div className="card-title" style={{ marginBottom: 12 }}>
        Alert Trend — last {hours}h
        <span style={{ marginLeft: 12, fontWeight: 400, fontSize: 11, color: 'var(--text-muted)' }}>
          {buckets.length} buckets · {timeline.reduce((n, r) => n + parseInt(r.count), 0)} total
        </span>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        {Object.entries(SEVERITY_COLORS).map(([sev, color]) => (
          <span key={sev} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: color, display: 'inline-block' }} />
            {sev}
          </span>
        ))}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <svg
          width={totalW}
          height={CHART_H}
          style={{ display: 'block' }}
          aria-label="Alert trend chart"
          role="img"
        >
          {/* Grid lines */}
          {gridLines.map(({ y, label }) => (
            <g key={label}>
              <line
                x1={CHART_PAD.left} y1={y}
                x2={totalW - CHART_PAD.right} y2={y}
                stroke="var(--border)" strokeWidth={1}
              />
              <text
                x={CHART_PAD.left - 4} y={y + 4}
                textAnchor="end" fontSize={9} fill="var(--text-muted)"
              >
                {label}
              </text>
            </g>
          ))}

          {/* Bars */}
          {buckets.map((b, i) => {
            const barW   = 20
            const gap    = 8
            const x      = CHART_PAD.left + i * (barW + gap)
            const label  = new Date(b.bucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

            // Stacked segments by severity
            let yOffset = CHART_PAD.top + innerH
            const segments = ['low', 'medium', 'high', 'critical']
              .filter(s => b.bySeverity[s])
              .map(s => {
                const segH = Math.max((b.bySeverity[s] / maxVal) * innerH, 1)
                yOffset -= segH
                return { sev: s, y: yOffset, h: segH }
              })

            return (
              <g key={b.bucket}>
                {segments.map(({ sev, y, h }) => (
                  <rect
                    key={sev}
                    x={x} y={y} width={barW} height={h}
                    fill={SEVERITY_COLORS[sev]}
                    opacity={0.85}
                    rx={2}
                  >
                    <title>{`${sev}: ${b.bySeverity[sev]} at ${label}`}</title>
                  </rect>
                ))}
                {/* X-axis label — every 4th bucket to avoid crowding */}
                {i % 4 === 0 && (
                  <text
                    x={x + barW / 2}
                    y={CHART_H - 4}
                    textAnchor="middle"
                    fontSize={8}
                    fill="var(--text-muted)"
                  >
                    {label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
