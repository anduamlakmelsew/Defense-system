'use strict';

/**
 * File Integrity Monitoring (FIM)
 * Alerts on modifications or deletions of critical system files.
 */

const { emitAlert } = require('../../../utils/alertEmitter');

const WATCHED_PATHS = new Set([
  '/etc/passwd', '/etc/shadow', '/etc/sudoers', '/etc/hosts',
  '/etc/ssh/sshd_config', '/bin/bash', '/usr/bin/sudo',
  '/root/.bashrc', '/root/.ssh/authorized_keys',
]);

const baseline = new Map(); // path → last known hash

function seedBaseline(hashes) {
  for (const [p, h] of Object.entries(hashes)) baseline.set(p, h);
}

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'file_event') return null;

  const { path, hash, action } = parsedLog;
  if (!path) return null;

  const isWatched  = WATCHED_PATHS.has(path);
  const knownHash  = baseline.get(path);
  const hashChanged = knownHash && hash && knownHash !== hash;

  if (!isWatched && !hashChanged) return null;

  const severity = (path.includes('shadow') || path.includes('sudoers') || path.includes('authorized_keys'))
    ? 'critical' : 'high';

  const description = hashChanged
    ? `File integrity violation: ${path} hash changed`
    : `Critical file ${action}: ${path}`;

  if (hash) baseline.set(path, hash);

  return emitAlert({
    attack_type: 'file_integrity',
    severity,
    ip_address:  null,
    agent_id:    agentId,
    description,
    raw_log:     parsedLog.raw,
    ...agentMeta,
  });
}

module.exports = { detect, seedBaseline };
