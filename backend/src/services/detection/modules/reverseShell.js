'use strict';

/**
 * Reverse Shell Detection
 */

const { emitAlert } = require('../../../utils/alertEmitter');

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'reverse_shell') return null;

  return emitAlert({
    attack_type: 'reverse_shell',
    severity:    'critical',
    ip_address:  null,
    agent_id:    agentId,
    description: 'Reverse shell attempt detected in system logs',
    raw_log:     parsedLog.raw,
    ...agentMeta,
  });
}

module.exports = { detect };
