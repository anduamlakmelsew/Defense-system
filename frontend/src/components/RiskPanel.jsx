import { useState, useEffect } from 'react'
import axios from 'axios'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''

const SEV_COLOR = {
  critical: '#ef4444', high: '#f97316', medium: '#eab308', low: '#22c55e',
}

function RiskBar({ score }) {
  const color = score >= 80 ? '#ef4444' : score >= 60 ? '#f97316' : score >= 40 ? '#eab308' : '#22c55e'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 6, background: 'var(--surface2)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${score}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.5s' }} />
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, color, minWidth: 28, textAlign: 'right' }}>{score}</span>
    </div>
  )
}

export default function RiskPanel({ liveRiskUpdates = [] }) {
  const [scores, setScores] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    try {
      const { data } = await axios.get(`${BACKEND}/api/ml/risk`)
      setScores(data)
    } catch (e) { console.error('RiskPanel:', e.message) }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  // Merge live Socket.IO risk updates
  useEffect(() => {
    if (!liveRiskUpdates.length) return
    setScores(prev => {
      const map = {}
      for (const s of prev) map[s.campaign_id] = s
      for (const u of liveRiskUpdates) {
        map[u.campaign_id] = { ...map[u.campaign_id], ...u }
      }
      return Object.values(map).sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))
    })
  }, [liveRiskUpdates])

  if (loading) return <div className="card"><div className="empty">Loading risk scores…</div></div>
  if (!scores.length) return <div className="card"><div className="card-title">ML Risk Scores</div><div className="empty">No campaigns yet</div></div>

  return (
    <div className="card">
      <div className="card-title" style={{ marginBottom: 14 }}>
        ML Risk Scores
        <span style={{ marginLeft: 10, fontWeight: 400, fontSize: 11, color: 'var(--text-muted)' }}>
          statistical heuristic · top {scores.length}
        </span>
      </div>

      {scores.slice(0, 8).map(s => (
        <div key={s.campaign_id} style={{
          padding: '10px 0', borderBottom: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}
                  title={s.campaign_id}>
              {s.campaign_id}
            </span>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <span className={`badge badge-${s.top_severity || 'low'}`}>{s.top_severity || 'low'}</span>
              {s.status === 'active' && (
                <span style={{ fontSize: 10, background: 'rgba(249,115,22,0.15)', color: 'var(--high)', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                  ACTIVE
                </span>
              )}
            </div>
          </div>

          <RiskBar score={Math.round(s.risk_score || 0)} />

          {s.predicted_score !== undefined && s.predicted_score > (s.risk_score || 0) + 5 && (
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4, display: 'flex', gap: 8 }}>
              <span>📈 Predicted: <span style={{ color: SEV_COLOR[s.predicted_severity] || 'var(--text)' }}>
                {Math.round(s.predicted_score)} ({s.predicted_severity})
              </span></span>
              <span style={{ opacity: 0.6 }}>in 10 min</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
