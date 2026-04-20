'use strict';

/**
 * Enhanced Privilege Escalation Detection
 * Detects sudo abuse, dangerous commands, and privilege escalation attempts
 * from real auth.log entries
 */

const { emitAlert } = require('../../../utils/alertEmitter');

// Configuration
const SUDO_FAIL_THRESHOLD = 3;
const SUDO_FAIL_WINDOW = 5 * 60 * 1000; // 5 minutes

// Dangerous commands that should trigger alerts
const DANGEROUS_COMMANDS = [
  // System modification
  'rm -rf', 'dd if=', 'mkfs', 'fdisk', 'parted',
  // Network and firewall
  'iptables', 'ufw', 'firewall-cmd', 'netfilter',
  // Service management
  'systemctl', 'service', 'init', '/etc/init.d/',
  // Scheduled tasks
  'crontab', 'at ', 'batch', '/etc/cron',
  // Network tools
  'nc ', 'netcat', 'telnet', 'ssh', 'scp', 'rsync',
  // File transfer and download
  'curl', 'wget', 'ftp', 'sftp',
  // Interpreters and compilers
  'python', 'perl', 'ruby', 'php', 'bash', 'sh',
  'gcc', 'make', 'cmake', 'g++',
  // System information
  '/etc/passwd', '/etc/shadow', '/etc/hosts', '/etc/sudoers',
  // Process and system control
  'kill -9', 'killall', 'pkill', 'reboot', 'shutdown', 'halt',
  // Package management
  'apt install', 'yum install', 'dnf install', 'pacman -S',
  'pip install', 'npm install -g'
];

// Critical commands that always trigger alerts
const CRITICAL_COMMANDS = [
  '/etc/shadow', '/etc/sudoers', 'passwd root',
  'usermod -a -G sudo', 'usermod -a -G wheel',
  'chmod 777', 'chmod +s', 'chown root',
  'rm -rf /', 'dd if=/dev/zero', 'mkfs.',
  '> /etc/passwd', '>> /etc/passwd'
];

// Sliding window storage
const sudoFailures = new Map(); // user → [timestamps]
const alertHistory = new Map(); // user+type → timestamp

function detect(parsedLog, agentId, agentMeta = {}) {
  const alerts = [];
  const now = Date.now();

  // Clean old entries
  cleanOldEntries(now);

  // Sudo command detection
  if (parsedLog.type === 'sudo_command') {
    alerts.push(...detectSudoCommand(parsedLog, agentId, agentMeta, now));
  }

  // Sudo failure detection
  if (parsedLog.type === 'sudo_fail') {
    alerts.push(...detectSudoFailures(parsedLog, agentId, agentMeta, now));
  }

  // SU failure detection
  if (parsedLog.type === 'su_failed') {
    alerts.push(...detectSuFailure(parsedLog, agentId, agentMeta, now));
  }

  return alerts.length > 0 ? alerts : null;
}

function detectSudoCommand(parsedLog, agentId, agentMeta, now) {
  const user = parsedLog.user;
  const command = parsedLog.command || '';
  const alertKey = `${user}-sudo-command`;

  // Check for critical commands (always alert)
  const isCritical = CRITICAL_COMMANDS.some(cmd => 
    command.toLowerCase().includes(cmd.toLowerCase())
  );

  // Check for dangerous commands
  const isDangerous = DANGEROUS_COMMANDS.some(cmd => 
    command.toLowerCase().includes(cmd.toLowerCase())
  );

  if (isCritical) {
    return [emitAlert({
      attack_type: 'privilege_escalation_critical',
      severity: 'critical',
      ip_address: parsedLog.ip || null,
      agent_id: agentId,
      description: `Critical sudo command by ${user}: ${command}`,
      raw_log: parsedLog.raw,
      source_log_type: 'auth.log',
      user: user,
      command: command,
      ...agentMeta,
    })];
  }

  if (isDangerous) {
    // Use cooldown for dangerous commands to prevent spam
    if (shouldSkipAlert(alertKey, now, 60 * 1000)) { // 1 minute cooldown
      return [];
    }

    alertHistory.set(alertKey, now);

    return [emitAlert({
      attack_type: 'privilege_escalation',
      severity: 'high',
      ip_address: parsedLog.ip || null,
      agent_id: agentId,
      description: `Dangerous sudo command by ${user}: ${command}`,
      raw_log: parsedLog.raw,
      source_log_type: 'auth.log',
      user: user,
      command: command,
      ...agentMeta,
    })];
  }

  return [];
}

function detectSudoFailures(parsedLog, agentId, agentMeta, now) {
  const user = parsedLog.user;
  const alertKey = `${user}-sudo-fail`;

  // Track sudo failures
  const failures = getOrCreateTimeWindow(sudoFailures, user, now, SUDO_FAIL_WINDOW);
  failures.push(now);

  if (failures.length >= SUDO_FAIL_THRESHOLD) {
    // Check cooldown
    if (shouldSkipAlert(alertKey, now, SUDO_FAIL_WINDOW)) {
      return [];
    }

    alertHistory.set(alertKey, now);

    return [emitAlert({
      attack_type: 'sudo_brute_force',
      severity: 'high',
      ip_address: parsedLog.ip || null,
      agent_id: agentId,
      description: `Multiple sudo failures: ${failures.length} failed attempts by ${user} in 5 minutes`,
      raw_log: parsedLog.raw,
      source_log_type: 'auth.log',
      user: user,
      failure_count: failures.length,
      ...agentMeta,
    })];
  }

  return [];
}

function detectSuFailure(parsedLog, agentId, agentMeta, now) {
  const user = parsedLog.user;
  const targetUser = parsedLog.target_user;
  const alertKey = `${user}-su-fail`;

  // Always alert for SU failures, especially to root
  if (shouldSkipAlert(alertKey, now, 30 * 1000)) { // 30 second cooldown
    return [];
  }

  alertHistory.set(alertKey, now);

  const severity = targetUser === 'root' ? 'critical' : 'high';

  return [emitAlert({
    attack_type: 'su_failure',
    severity: severity,
    ip_address: parsedLog.ip || null,
    agent_id: agentId,
    description: `Failed SU attempt: ${user} tried to switch to ${targetUser}`,
    raw_log: parsedLog.raw,
    source_log_type: 'auth.log',
    user: user,
    target_user: targetUser,
    ...agentMeta,
  })];
}

// Utility Functions
function getOrCreateTimeWindow(storage, key, now, windowSize) {
  const existing = storage.get(key) || [];
  const filtered = existing.filter(timestamp => now - timestamp < windowSize);
  storage.set(key, filtered);
  return filtered;
}

function shouldSkipAlert(alertKey, now, cooldownMs) {
  const lastAlert = alertHistory.get(alertKey);
  return lastAlert && (now - lastAlert) < cooldownMs;
}

function cleanOldEntries(now) {
  // Clean every 5 minutes
  if (!cleanOldEntries.lastClean || now - cleanOldEntries.lastClean > 5 * 60 * 1000) {
    cleanOldEntries.lastClean = now;
    
    // Clean sudo failures older than window
    for (const [user, timestamps] of sudoFailures.entries()) {
      const filtered = timestamps.filter(t => now - t < SUDO_FAIL_WINDOW);
      if (filtered.length === 0) {
        sudoFailures.delete(user);
      } else {
        sudoFailures.set(user, filtered);
      }
    }
    
    // Clean alert history older than 1 hour
    for (const [key, timestamp] of alertHistory.entries()) {
      if (now - timestamp > 60 * 60 * 1000) {
        alertHistory.delete(key);
      }
    }
  }
}

module.exports = { detect };
