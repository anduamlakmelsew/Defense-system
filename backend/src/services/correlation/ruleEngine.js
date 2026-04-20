'use strict';

/**
 * ruleEngine.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Rule-based correlation engine for advanced alert correlation.
 * 
 * Features:
 * - Configurable correlation rules stored in database
 * - Time-window based correlation
 * - Multi-condition rule matching
 * - Automatic incident creation and severity escalation
 * - Rule priority system
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db = require('../../config/db');
const { getIO } = require('../../websocket/socketServer');

// In-memory rule cache
let correlationRules = [];
let lastRuleLoad = 0;
const RULE_CACHE_TTL = 300000; // 5 minutes

/**
 * Load correlation rules from database
 */
async function loadRules() {
  try {
    const now = Date.now();
    if (now - lastRuleLoad < RULE_CACHE_TTL && correlationRules.length > 0) {
      return correlationRules;
    }

    const { rows } = await db.query(`
      SELECT id, name, description, conditions, actions, enabled, priority
      FROM correlation_rules 
      WHERE enabled = TRUE 
      ORDER BY priority DESC, id ASC
    `);

    correlationRules = rows.map(rule => ({
      ...rule,
      conditions: typeof rule.conditions === 'string' ? JSON.parse(rule.conditions) : rule.conditions,
      actions: typeof rule.actions === 'string' ? JSON.parse(rule.actions) : rule.actions
    }));

    lastRuleLoad = now;
    console.log(`🔧 Loaded ${correlationRules.length} correlation rules`);
    return correlationRules;

  } catch (error) {
    console.error('Failed to load correlation rules:', error.message);
    return [];
  }
}

/**
 * Evaluate all rules against a new alert
 */
async function evaluateRules(alert) {
  try {
    const rules = await loadRules();
    if (rules.length === 0) return;

    for (const rule of rules) {
      try {
        const matches = await evaluateRule(rule, alert);
        if (matches.length > 0) {
          await executeRuleActions(rule, alert, matches);
        }
      } catch (error) {
        console.error(`Rule evaluation error [${rule.name}]:`, error.message);
      }
    }
  } catch (error) {
    console.error('Rule engine error:', error.message);
  }
}

/**
 * Evaluate a single rule against an alert
 */
async function evaluateRule(rule, alert) {
  const conditions = rule.conditions;
  const timeWindow = conditions.time_window || 3600; // Default 1 hour
  const windowStart = new Date(Date.now() - (timeWindow * 1000));

  // Build query conditions
  const queryConditions = [];
  const params = [windowStart];

  // Attack type conditions
  if (conditions.attack_types && conditions.attack_types.length > 0) {
    params.push(conditions.attack_types);
    queryConditions.push(`attack_type = ANY($${params.length})`);
  }

  // IP address conditions
  if (conditions.same_ip && alert.ip_address) {
    params.push(alert.ip_address);
    queryConditions.push(`ip_address = $${params.length}`);
  }

  // Agent conditions
  if (conditions.same_agent && alert.agent_id) {
    params.push(alert.agent_id);
    queryConditions.push(`agent_id = $${params.length}`);
  }

  // Severity conditions
  if (conditions.min_severity) {
    const severityOrder = { low: 1, medium: 2, high: 3, critical: 4 };
    const minLevel = severityOrder[conditions.min_severity] || 1;
    const validSeverities = Object.keys(severityOrder).filter(s => severityOrder[s] >= minLevel);
    params.push(validSeverities);
    queryConditions.push(`severity = ANY($${params.length})`);
  }

  if (queryConditions.length === 0) {
    return [];
  }

  // Execute query
  const query = `
    SELECT id, attack_type, severity, ip_address, agent_id, timestamp, campaign_id
    FROM alerts 
    WHERE timestamp >= $1 AND ${queryConditions.join(' AND ')}
    ORDER BY timestamp DESC
  `;

  const { rows } = await db.query(query, params);

  // Apply additional rule logic
  return applyRuleLogic(rule, alert, rows);
}

/**
 * Apply rule-specific logic to filter matches
 */
function applyRuleLogic(rule, alert, candidates) {
  const conditions = rule.conditions;
  
  // Check minimum alert count
  if (conditions.min_alerts && candidates.length < conditions.min_alerts) {
    return [];
  }

  // Check minimum unique IPs
  if (conditions.min_ips) {
    const uniqueIps = new Set(candidates.map(a => a.ip_address).filter(Boolean));
    if (uniqueIps.size < conditions.min_ips) {
      return [];
    }
  }

  // Check minimum unique agents
  if (conditions.min_agents) {
    const uniqueAgents = new Set(candidates.map(a => a.agent_id));
    if (uniqueAgents.size < conditions.min_agents) {
      return [];
    }
  }

  // Check attack sequence (ordered attack types)
  if (conditions.attack_sequence && conditions.attack_sequence.length > 1) {
    const sequence = conditions.attack_sequence;
    const sortedAlerts = candidates.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    
    let sequenceIndex = 0;
    const matchedAlerts = [];
    
    for (const candidate of sortedAlerts) {
      if (candidate.attack_type === sequence[sequenceIndex]) {
        matchedAlerts.push(candidate);
        sequenceIndex++;
        
        if (sequenceIndex >= sequence.length) {
          return matchedAlerts;
        }
      }
    }
    
    return []; // Sequence not completed
  }

  return candidates;
}

/**
 * Execute actions defined in the rule
 */
async function executeRuleActions(rule, triggerAlert, matchedAlerts) {
  try {
    const actions = rule.actions;
    const alertIds = matchedAlerts.map(a => a.id);

    // Log the correlation
    await db.query(`
      INSERT INTO alert_correlations (rule_id, alert_ids, result)
      VALUES ($1, $2, $3)
    `, [
      rule.id,
      alertIds,
      JSON.stringify({
        trigger_alert: triggerAlert.id,
        matched_count: matchedAlerts.length,
        rule_name: rule.name
      })
    ]);

    // Create incident
    if (actions.create_incident) {
      await createIncidentFromRule(rule, triggerAlert, matchedAlerts, actions);
    }

    // Escalate severity
    if (actions.escalate_severity) {
      await escalateAlertSeverity(matchedAlerts, actions.escalate_severity);
    }

    // Block IP
    if (actions.block_ip && triggerAlert.ip_address) {
      await blockIPFromRule(triggerAlert.ip_address, rule.name);
    }

    // Send alert to SOC
    if (actions.alert_soc) {
      await sendSOCAlert(rule, triggerAlert, matchedAlerts);
    }

    console.log(`⚡ Rule triggered: [${rule.name}] → ${Object.keys(actions).join(', ')}`);

  } catch (error) {
    console.error(`Rule action execution error [${rule.name}]:`, error.message);
  }
}

/**
 * Create incident from rule match
 */
async function createIncidentFromRule(rule, triggerAlert, matchedAlerts, actions) {
  const severity = actions.severity || 'high';
  const title = `${rule.name} - ${matchedAlerts.length} correlated alerts`;
  const description = `Rule "${rule.name}" triggered by ${matchedAlerts.length} correlated alerts within time window.\n\nTrigger Alert: ${triggerAlert.attack_type} from ${triggerAlert.ip_address || 'unknown IP'}\n\nMatched Alerts: ${matchedAlerts.map(a => `${a.attack_type} (${a.severity})`).join(', ')}`;

  const result = await db.query(`
    INSERT INTO incidents (campaign_id, title, description, severity, status)
    VALUES ($1, $2, $3, $4, 'open')
    RETURNING *
  `, [triggerAlert.campaign_id, title, description, severity]);

  const incident = result.rows[0];

  // Emit real-time update
  getIO().emit('incident_created', {
    ...incident,
    source: 'correlation_rule',
    rule_name: rule.name
  });

  return incident;
}

/**
 * Escalate severity of matched alerts
 */
async function escalateAlertSeverity(alerts, newSeverity) {
  const alertIds = alerts.map(a => a.id);
  
  await db.query(`
    UPDATE alerts 
    SET severity = $1 
    WHERE id = ANY($2) AND severity != $1
  `, [newSeverity, alertIds]);

  // Emit updates for escalated alerts
  getIO().emit('alerts_escalated', {
    alert_ids: alertIds,
    new_severity: newSeverity
  });
}

/**
 * Block IP from rule action
 */
async function blockIPFromRule(ipAddress, ruleName) {
  await db.query(`
    INSERT INTO blocked_ips (ip_address, reason, blocked_by, active)
    VALUES ($1, $2, 'auto', TRUE)
    ON CONFLICT (ip_address) DO UPDATE SET
      block_count = blocked_ips.block_count + 1,
      reason = EXCLUDED.reason,
      blocked_at = NOW()
  `, [ipAddress, `Blocked by correlation rule: ${ruleName}`]);

  getIO().emit('ip_blocked', {
    ip_address: ipAddress,
    reason: `Correlation rule: ${ruleName}`,
    source: 'rule_engine'
  });
}

/**
 * Send high-priority alert to SOC
 */
async function sendSOCAlert(rule, triggerAlert, matchedAlerts) {
  getIO().emit('soc_alert', {
    type: 'correlation_match',
    rule_name: rule.name,
    priority: 'high',
    trigger_alert: triggerAlert,
    matched_count: matchedAlerts.length,
    timestamp: new Date().toISOString()
  });
}

/**
 * Reload rules from database (for admin interface)
 */
async function reloadRules() {
  correlationRules = [];
  lastRuleLoad = 0;
  return await loadRules();
}

/**
 * Get rule statistics
 */
async function getRuleStats() {
  try {
    const { rows } = await db.query(`
      SELECT 
        r.id, r.name, r.enabled, r.priority,
        COUNT(ac.id) as trigger_count,
        MAX(ac.triggered_at) as last_triggered
      FROM correlation_rules r
      LEFT JOIN alert_correlations ac ON r.id = ac.rule_id
      GROUP BY r.id, r.name, r.enabled, r.priority
      ORDER BY r.priority DESC, trigger_count DESC
    `);

    return rows;
  } catch (error) {
    console.error('Get rule stats error:', error.message);
    return [];
  }
}

module.exports = {
  evaluateRules,
  loadRules,
  reloadRules,
  getRuleStats
};