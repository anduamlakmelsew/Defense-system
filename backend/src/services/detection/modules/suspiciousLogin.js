'use strict';

/**
 * Suspicious Login Detection
 * Flags SSH logins for root/admin accounts.
 */

const { emitAlert } = require('../../../utils/alertEmitter');

const SUSPICIOUS_USERS = new Set(['root', 'admin', 'administrator', 'test', 'guest']);

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'ssh_accepted') return null;

  const { ip, user } = parsedLog;
  const lower = user?.toLowerCase();

  if (lower === 'root') {
    return emitAlert({
      attack_type: 'suspicious_login',
      severity:    'critical',
      ip_address:  ip,
      agent_id:    agentId,
      description: `Root login detected from ${ip}`,
      raw_log:     parsedLog.raw,
      ...agentMeta,
    });
  }

  if (SUSPICIOUS_USERS.has(lower)) {
    return emitAlert({
      attack_type: 'suspicious_login',
      severity:    'high',
      ip_address:  ip,
      agent_id:    agentId,
      description: `Suspicious login: privileged user "${user}" from ${ip}`,
      raw_log:     parsedLog.raw,
      ...agentMeta,
    });
  }

  return null;
}

module.exports = { detect };
