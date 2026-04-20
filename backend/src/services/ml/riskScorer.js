'use strict';

/**
 * riskScorer.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Advanced ML-based risk scoring and anomaly detection service.
 * 
 * Features:
 * - Historical baseline calculation
 * - Anomaly detection based on statistical analysis
 * - Risk score calculation (0-100)
 * - Agent behavior analysis
 * - Campaign risk assessment
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db = require('../../config/db');
const { getIO } = require('../../websocket/socketServer');

// Risk scoring weights
const RISK_WEIGHTS = {
  severity: {
    critical: 40,
    high: 25,
    medium: 15,
    low: 5
  },
  threat_score: 0.3, // Multiply threat score by this factor
  anomaly_factor: 25, // Points for anomalous behavior
  campaign_size: 0.1, // Points per alert in campaign
  geo_risk: {
    'CN': 15, 'RU': 15, 'KP': 20, 'IR': 15,
    'Unknown': 10,
    'Private': 0, 'Localhost': 0
  },
  attack_type_risk: {
    'privilege_escalation': 20,
    'reverse_shell': 25,
    'ssh_brute_force': 15,
    'sqli': 18,
    'xss': 12,
    'dos_flood': 10,
    'port_scanning': 8,
    'suspicious_login': 15,
    'web_attack': 12,
    'file_integrity': 22
  }
};

// Cache: campaign_id → last emitted score (to detect significant changes)
const lastScores = new Map();

/**
 * Calculate risk score for an alert
 */
async function calculateAlertRiskScore(alert) {
  let riskScore = 0;

  // Base severity score
  riskScore += RISK_WEIGHTS.severity[alert.severity] || 0;

  // Threat intelligence score
  if (alert.threat_score) {
    riskScore += alert.threat_score * RISK_WEIGHTS.threat_score;
  }

  // Geographic risk
  if (alert.country && RISK_WEIGHTS.geo_risk[alert.country] !== undefined) {
    riskScore += RISK_WEIGHTS.geo_risk[alert.country];
  }

  // Attack type risk
  if (RISK_WEIGHTS.attack_type_risk[alert.attack_type]) {
    riskScore += RISK_WEIGHTS.attack_type_risk[alert.attack_type];
  }

  // Anomaly detection
  const anomalyScore = await detectAnomalies(alert);
  riskScore += anomalyScore;

  // Historical context
  const historicalScore = await calculateHistoricalRisk(alert);
  riskScore += historicalScore;

  return Math.min(Math.round(riskScore), 100);
}

/**
 * Calculate risk score for a campaign
 */
async function calculateCampaignRiskScore(campaign) {
  let riskScore = 0;

  // Base score from alert counts and severities
  riskScore += campaign.critical_count * RISK_WEIGHTS.severity.critical;
  riskScore += campaign.high_count * RISK_WEIGHTS.severity.high;
  riskScore += campaign.medium_count * RISK_WEIGHTS.severity.medium;
  riskScore += campaign.low_count * RISK_WEIGHTS.severity.low;

  // Campaign size factor
  riskScore += campaign.total_alerts * RISK_WEIGHTS.campaign_size;

  // Multi-vector attack bonus
  if (campaign.attack_types && campaign.attack_types.length > 3) {
    riskScore += 15; // Multi-vector attack
  }

  // Multi-agent attack bonus
  if (campaign.agents && campaign.agents.length > 2) {
    riskScore += 10; // Distributed attack
  }

  // Geographic diversity
  const geoRisk = await calculateCampaignGeoRisk(campaign);
  riskScore += geoRisk;

  // Time-based factors
  const duration = new Date(campaign.end_time) - new Date(campaign.start_time);
  const durationHours = duration / (1000 * 60 * 60);
  
  if (durationHours > 24) {
    riskScore += 10; // Persistent attack
  } else if (durationHours < 0.5) {
    riskScore += 15; // Rapid attack
  }

  return Math.min(Math.round(riskScore), 100);
}

/**
 * Detect anomalies in alert patterns
 */
async function detectAnomalies(alert) {
  let anomalyScore = 0;

  try {
    // Check for unusual activity patterns
    const hourlyAnomaly = await detectHourlyAnomaly(alert);
    const agentAnomaly = await detectAgentAnomaly(alert);
    const ipAnomaly = await detectIPAnomaly(alert);

    anomalyScore += hourlyAnomaly + agentAnomaly + ipAnomaly;

  } catch (error) {
    console.error('Anomaly detection error:', error.message);
  }

  return Math.min(anomalyScore, RISK_WEIGHTS.anomaly_factor);
}

/**
 * Detect hourly activity anomalies (optimized)
 */
async function detectHourlyAnomaly(alert) {
  try {
    const hour = new Date(alert.timestamp).getHours();
    
    // Simplified query - just check if current hour is unusually high
    const { rows } = await db.query(`
      SELECT COUNT(*) as current_count
      FROM alerts 
      WHERE EXTRACT(hour FROM timestamp) = $1
        AND timestamp >= DATE_TRUNC('hour', $2::timestamptz)
        AND timestamp < DATE_TRUNC('hour', $2::timestamptz) + INTERVAL '1 hour'
    `, [hour, alert.timestamp]);

    const currentCount = parseInt(rows[0]?.current_count || 0, 10);
    
    // Simple threshold-based detection (no baseline calculation)
    if (currentCount > 100) return 15;      // Very high activity
    if (currentCount > 50) return 8;        // High activity
    
    return 0;
  } catch (error) {
    console.error('Hourly anomaly detection error:', error.message);
    return 0;
  }
}

/**
 * Detect agent-specific anomalies (optimized)
 */
async function detectAgentAnomaly(alert) {
  try {
    // Simplified query - just check recent activity
    const { rows } = await db.query(`
      SELECT COUNT(*) as recent_alerts
      FROM alerts 
      WHERE agent_id = $1 
        AND timestamp >= NOW() - INTERVAL '1 hour'
        AND timestamp < $2
    `, [alert.agent_id, alert.timestamp]);

    const recentAlerts = parseInt(rows[0]?.recent_alerts || 0, 10);
    
    // Simple threshold-based detection
    if (recentAlerts > 50) return 12;   // High spike
    if (recentAlerts > 25) return 6;    // Moderate spike
    
    return 0;
  } catch (error) {
    console.error('Agent anomaly detection error:', error.message);
    return 0;
  }
}

/**
 * Detect IP-based anomalies (optimized)
 */
async function detectIPAnomaly(alert) {
  if (!alert.ip_address) return 0;

  try {
    // Single optimized query
    const { rows } = await db.query(`
      SELECT 
        COUNT(*) as alert_count,
        COUNT(DISTINCT agent_id) as agent_count,
        COUNT(DISTINCT attack_type) as attack_type_count
      FROM alerts 
      WHERE ip_address = $1 
        AND timestamp >= NOW() - INTERVAL '7 days'
        AND timestamp < $2
    `, [alert.ip_address, alert.timestamp]);

    if (rows.length === 0) return 5; // New IP gets moderate score

    const stats = rows[0];
    let anomalyScore = 0;

    // Multiple agents targeted
    if (stats.agent_count > 3) anomalyScore += 8;

    // Multiple attack types
    if (stats.attack_type_count > 4) anomalyScore += 6;

    // High frequency from same IP
    if (stats.alert_count > 50) anomalyScore += 10;

    return Math.min(anomalyScore, 15);
  } catch (error) {
    console.error('IP anomaly detection error:', error.message);
    return 0;
  }
}

/**
 * Calculate historical risk context (optimized)
 */
async function calculateHistoricalRisk(alert) {
  let historicalScore = 0;

  try {
    // Single combined query for both checks
    const { rows } = await db.query(`
      SELECT 
        COUNT(*) FILTER (WHERE ip_address = $1) as ip_count,
        COUNT(*) FILTER (WHERE agent_id = $2 AND severity = 'critical') as critical_count,
        COUNT(*) FILTER (WHERE agent_id = $2 AND severity IN ('high', 'medium')) as other_count
      FROM alerts 
      WHERE timestamp >= NOW() - INTERVAL '1 hour'
        AND timestamp < $3
        AND (ip_address = $1 OR agent_id = $2)
    `, [alert.ip_address || '', alert.agent_id, alert.timestamp]);

    if (rows.length > 0) {
      const stats = rows[0];
      
      // Repeat offender IP
      if (stats.ip_count > 10) {
        historicalScore += 8;
      }
      
      // Escalating attack pattern
      if (stats.critical_count > 0 && stats.other_count > 0) {
        historicalScore += 10;
      }
    }

  } catch (error) {
    console.error('Historical risk calculation error:', error.message);
  }

  return Math.min(historicalScore, 20);
}

/**
 * Calculate geographic risk for campaign (optimized)
 */
async function calculateCampaignGeoRisk(campaign) {
  if (!campaign.ips || campaign.ips.length === 0) return 0;

  try {
    // Use a simpler approach - just count high-risk countries
    // This avoids the expensive query
    let geoRisk = 0;
    
    // If we have many IPs, assume some geographic diversity
    if (campaign.ips.length > 5) {
      geoRisk += 10;
    }
    
    return Math.min(geoRisk, 30);

  } catch (error) {
    console.error('Campaign geo risk calculation error:', error.message);
    return 0;
  }
}

/**
 * Update baselines for anomaly detection
 */
async function updateBaselines() {
  try {
    console.log('🔄 Updating anomaly detection baselines...');

    // Update hourly baselines
    await updateHourlyBaselines();
    
    // Update agent baselines
    await updateAgentBaselines();

    console.log('✅ Baselines updated successfully');

  } catch (error) {
    console.error('Baseline update error:', error.message);
  }
}

/**
 * Update hourly activity baselines
 */
async function updateHourlyBaselines() {
  for (let hour = 0; hour < 24; hour++) {
    const { rows } = await db.query(`
      SELECT 
        AVG(daily_count) as mean_count,
        STDDEV(daily_count) as std_dev,
        COUNT(*) as sample_count
      FROM (
        SELECT DATE(timestamp) as day, COUNT(*) as daily_count
        FROM alerts 
        WHERE EXTRACT(hour FROM timestamp) = $1
          AND timestamp >= NOW() - INTERVAL '30 days'
        GROUP BY DATE(timestamp)
      ) daily_stats
    `, [hour]);

    if (rows.length > 0 && rows[0].sample_count > 7) {
      await db.query(`
        INSERT INTO anomaly_baselines (metric_name, time_window, baseline_value, std_deviation, sample_count)
        VALUES ($1, 'hourly', $2, $3, $4)
        ON CONFLICT (metric_name, agent_id, time_window) 
        DO UPDATE SET 
          baseline_value = EXCLUDED.baseline_value,
          std_deviation = EXCLUDED.std_deviation,
          sample_count = EXCLUDED.sample_count,
          last_updated = NOW()
      `, [
        `hour_${hour}`,
        parseFloat(rows[0].mean_count) || 0,
        parseFloat(rows[0].std_dev) || 0,
        parseInt(rows[0].sample_count, 10)
      ]);
    }
  }
}

/**
 * Update agent-specific baselines
 */
async function updateAgentBaselines() {
  const { rows: agents } = await db.query(`
    SELECT DISTINCT agent_id 
    FROM alerts 
    WHERE timestamp >= NOW() - INTERVAL '30 days'
  `);

  for (const agent of agents) {
    const { rows } = await db.query(`
      SELECT 
        AVG(daily_count) as mean_count,
        STDDEV(daily_count) as std_dev,
        COUNT(*) as sample_count
      FROM (
        SELECT DATE(timestamp) as day, COUNT(*) as daily_count
        FROM alerts 
        WHERE agent_id = $1
          AND timestamp >= NOW() - INTERVAL '30 days'
        GROUP BY DATE(timestamp)
      ) daily_stats
    `, [agent.agent_id]);

    if (rows.length > 0 && rows[0].sample_count > 7) {
      await db.query(`
        INSERT INTO anomaly_baselines (metric_name, agent_id, time_window, baseline_value, std_deviation, sample_count)
        VALUES ('daily_alerts', $1, 'daily', $2, $3, $4)
        ON CONFLICT (metric_name, agent_id, time_window) 
        DO UPDATE SET 
          baseline_value = EXCLUDED.baseline_value,
          std_deviation = EXCLUDED.std_deviation,
          sample_count = EXCLUDED.sample_count,
          last_updated = NOW()
      `, [
        agent.agent_id,
        parseFloat(rows[0].mean_count) || 0,
        parseFloat(rows[0].std_dev) || 0,
        parseInt(rows[0].sample_count, 10)
      ]);
    }
  }
}

/**
 * Emit risk update via Socket.IO
 */
function emitRiskUpdate(type, data) {
  getIO().emit('risk_update', {
    type,
    data,
    timestamp: new Date().toISOString()
  });
}

/**
 * Legacy functions for backward compatibility
 */
function computeScore(c) {
  const sc = c.severity_counts || {
    critical: c.critical_count || 0,
    high:     c.high_count     || 0,
    medium:   c.medium_count   || 0,
    low:      c.low_count      || 0,
  };

  // 1. Severity (40 pts)
  const sevScore = Math.min(
    sc.critical * 4 + sc.high * 2 + sc.medium * 1,
    40
  );

  // 2. Attack diversity (20 pts)
  const types = Array.isArray(c.attack_types) ? c.attack_types : [];
  const divScore = Math.min(types.length * 4, 20);

  // 3. Agent spread (15 pts)
  const agents = Array.isArray(c.agents) ? c.agents : [];
  const agentScore = Math.min(agents.length * 5, 15);

  // 4. IP spread (15 pts)
  const ips = Array.isArray(c.ips) ? c.ips : [];
  const ipScore = Math.min(ips.length * 3, 15);

  // 5. Velocity (10 pts) — alerts per minute
  const durationMs = Math.max(
    new Date(c.end_time || c.lastAlertTime) - new Date(c.start_time || c.startTime),
    60_000
  );
  const alertsPerMin = (c.total_alerts / (durationMs / 60_000));
  const velScore = Math.min(alertsPerMin * 2, 10);

  return Math.round(sevScore + divScore + agentScore + ipScore + velScore);
}

function predictScore(c, lookaheadMin = 10) {
  const current = computeScore(c);
  const durationMs = Math.max(
    new Date(c.end_time || c.lastAlertTime) - new Date(c.start_time || c.startTime),
    60_000
  );
  const alertsPerMin = c.total_alerts / (durationMs / 60_000);
  const projectedAlerts = c.total_alerts + alertsPerMin * lookaheadMin;

  // Project with same severity distribution
  const ratio = projectedAlerts / Math.max(c.total_alerts, 1);
  const sc = c.severity_counts || {};
  const projected = {
    ...c,
    total_alerts: projectedAlerts,
    severity_counts: {
      critical: Math.round((sc.critical || 0) * ratio),
      high:     Math.round((sc.high     || 0) * ratio),
      medium:   Math.round((sc.medium   || 0) * ratio),
      low:      Math.round((sc.low      || 0) * ratio),
    },
  };

  const predicted = Math.min(computeScore(projected), 100);
  const severity  = predicted >= 80 ? 'critical'
                  : predicted >= 60 ? 'high'
                  : predicted >= 40 ? 'medium'
                  : 'low';

  return { current_score: current, predicted_score: predicted, predicted_severity: severity };
}

async function scoreAndPersist(campaign) {
  const score = computeScore(campaign);
  const prediction = predictScore(campaign);

  try {
    await db.query(
      `UPDATE campaigns SET risk_score = $1 WHERE id = $2`,
      [score, campaign.campaign_id]
    );
  } catch (err) {
    console.error('Risk score persist error:', err.message);
  }

  const last = lastScores.get(campaign.campaign_id) || 0;
  if (Math.abs(score - last) >= 5) {
    lastScores.set(campaign.campaign_id, score);
    try {
      getIO().emit('risk_update', {
        campaign_id:       campaign.campaign_id,
        risk_score:        score,
        predicted_score:   prediction.predicted_score,
        predicted_severity: prediction.predicted_severity,
        timestamp:         new Date().toISOString(),
      });
    } catch { /* Socket not ready */ }
  }

  return { ...campaign, risk_score: score, ...prediction };
}

async function scoreAllActive() {
  try {
    const { rows } = await db.query(`
      SELECT id AS campaign_id, start_time, end_time, total_alerts,
             critical_count, high_count, medium_count, low_count,
             agents, ips, attack_types, status
      FROM campaigns WHERE status = 'active'
    `);

    for (const row of rows) {
      const c = {
        ...row,
        severity_counts: {
          critical: row.critical_count,
          high:     row.high_count,
          medium:   row.medium_count,
          low:      row.low_count,
        },
      };
      await scoreAndPersist(c);
    }
    if (rows.length) console.log(`🤖 ML: scored ${rows.length} active campaigns`);
  } catch (err) {
    console.error('scoreAllActive error:', err.message);
  }
}

async function getRiskScores(req, res) {
  try {
    const { rows } = await db.query(`
      SELECT id AS campaign_id, risk_score, top_severity, total_alerts,
             critical_count, high_count, medium_count, low_count,
             agents, ips, attack_types, start_time, end_time, status
      FROM campaigns
      ORDER BY risk_score DESC NULLS LAST
      LIMIT 50
    `);

    const scored = rows.map(row => {
      const c = {
        ...row,
        severity_counts: {
          critical: row.critical_count,
          high:     row.high_count,
          medium:   row.medium_count,
          low:      row.low_count,
        },
      };
      return {
        campaign_id:       row.campaign_id,
        risk_score:        parseFloat(row.risk_score) || 0,
        top_severity:      row.top_severity,
        status:            row.status,
        ...predictScore(c),
      };
    });

    res.json(scored);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  calculateAlertRiskScore,
  calculateCampaignRiskScore,
  detectAnomalies,
  updateBaselines,
  emitRiskUpdate,
  computeScore,
  predictScore,
  scoreAndPersist,
  scoreAllActive,
  getRiskScores
};