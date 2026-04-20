'use strict';

/**
 * Port Scanning Detection
 * Triggers when a single IP probes >= UNIQUE_PORT_THRESHOLD distinct ports
 * within TIME_WINDOW milliseconds.
 */

const { emitAlert } = require('../../../utils/alertEmitter');

const UNIQUE_PORT_THRESHOLD = 15;
const TIME_WINDOW           = 30 * 1000; // 30 seconds

const portActivity = new Map(); // ip → [{ port, ts }]

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'port_probe') return null;

  const { ip, port } = parsedLog;
  if (!ip) return null;

  const now     = Date.now();
  const entries = (portActivity.get(ip) || []).filter(e => now - e.ts < TIME_WINDOW);
  entries.push({ port, ts: now });
  portActivity.set(ip, entries);

  const uniquePorts = new Set(entries.map(e => e.port));

  if (uniquePorts.size >= UNIQUE_PORT_THRESHOLD) {
    portActivity.set(ip, []); // reset to avoid alert storm
    return emitAlert({
      attack_type: 'port_scan',
      severity:    'high',
      ip_address:  ip,
      agent_id:    agentId,
      description: `Port scan: ${uniquePorts.size} unique ports probed from ${ip} in 30s`,
      raw_log:     parsedLog.raw,
      ...agentMeta,
    });
  }

  return null;
}

module.exports = { detect };
