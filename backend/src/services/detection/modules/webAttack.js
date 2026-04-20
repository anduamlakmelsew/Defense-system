'use strict';

/**
 * Enhanced Web Attack Detection Module
 * Detects SQL Injection, XSS, Path Traversal, and Command Injection
 * from real nginx/apache log entries with advanced pattern matching
 */

const { emitAlert } = require('../../../utils/alertEmitter');

// Attack type configuration
const ATTACK_CONFIG = {
  sqli: {
    label: 'SQL Injection',
    severity: 'critical',
    cooldown: 30 * 1000 // 30 seconds
  },
  xss: {
    label: 'Cross-Site Scripting (XSS)',
    severity: 'high',
    cooldown: 30 * 1000
  },
  path_traversal: {
    label: 'Path Traversal',
    severity: 'high',
    cooldown: 30 * 1000
  },
  command_injection: {
    label: 'Command Injection',
    severity: 'critical',
    cooldown: 30 * 1000
  }
};

// Alert deduplication
const alertHistory = new Map(); // ip+attack_type → timestamp

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'web_request') return null;

  const alerts = [];
  const now = Date.now();
  const ip = parsedLog.ip;

  if (!ip) return null;

  // Clean old alert history
  cleanOldAlerts(now);

  // Check each detected attack type
  if (parsedLog.attackTypes && parsedLog.attackTypes.length > 0) {
    for (const attackType of parsedLog.attackTypes) {
      const alert = createWebAttackAlert(parsedLog, attackType, agentId, agentMeta, now);
      if (alert) {
        alerts.push(alert);
      }
    }
  }

  // Check for suspicious patterns even without specific attack types
  const suspiciousAlert = detectSuspiciousActivity(parsedLog, agentId, agentMeta, now);
  if (suspiciousAlert) {
    alerts.push(suspiciousAlert);
  }

  return alerts.length > 0 ? alerts : null;
}

function createWebAttackAlert(parsedLog, attackType, agentId, agentMeta, now) {
  const config = ATTACK_CONFIG[attackType];
  if (!config) return null;

  const ip = parsedLog.ip;
  const alertKey = `${ip}-${attackType}`;

  // Check cooldown to prevent alert spam
  const lastAlert = alertHistory.get(alertKey);
  if (lastAlert && (now - lastAlert) < config.cooldown) {
    return null;
  }

  // Record this alert
  alertHistory.set(alertKey, now);

  // Extract relevant parts of the request for description
  const requestSample = truncateRequest(parsedLog.request);
  const pathSample = truncateRequest(parsedLog.path);

  return emitAlert({
    attack_type: attackType,
    severity: config.severity,
    ip_address: ip,
    agent_id: agentId,
    description: `${config.label} detected from ${ip}: ${pathSample || requestSample}`,
    raw_log: parsedLog.raw,
    source_log_type: 'web_access.log',
    request_method: parsedLog.method,
    request_path: parsedLog.path,
    response_status: parsedLog.status,
    user_agent: truncateRequest(parsedLog.userAgent),
    ...agentMeta,
  });
}

function detectSuspiciousActivity(parsedLog, agentId, agentMeta, now) {
  const ip = parsedLog.ip;
  const alertKey = `${ip}-suspicious`;

  // Check cooldown
  const lastAlert = alertHistory.get(alertKey);
  if (lastAlert && (now - lastAlert) < 60 * 1000) { // 1 minute cooldown
    return null;
  }

  let suspicious = false;
  let reason = '';

  // Check for suspicious status codes
  if (parsedLog.status === 403 || parsedLog.status === 401) {
    suspicious = true;
    reason = `Unauthorized access attempt (${parsedLog.status})`;
  }

  // Check for suspicious user agents
  if (isSuspiciousUserAgent(parsedLog.userAgent)) {
    suspicious = true;
    reason = 'Suspicious user agent detected';
  }

  // Check for admin/sensitive path access
  if (isSensitivePath(parsedLog.path)) {
    suspicious = true;
    reason = 'Access to sensitive path';
  }

  // Check for unusual request methods
  if (parsedLog.method && !['GET', 'POST', 'HEAD', 'OPTIONS'].includes(parsedLog.method)) {
    suspicious = true;
    reason = `Unusual HTTP method: ${parsedLog.method}`;
  }

  if (suspicious) {
    alertHistory.set(alertKey, now);
    
    return emitAlert({
      attack_type: 'web_suspicious',
      severity: 'medium',
      ip_address: ip,
      agent_id: agentId,
      description: `Suspicious web activity from ${ip}: ${reason}`,
      raw_log: parsedLog.raw,
      source_log_type: 'web_access.log',
      request_method: parsedLog.method,
      request_path: parsedLog.path,
      response_status: parsedLog.status,
      ...agentMeta,
    });
  }

  return null;
}

function isSuspiciousUserAgent(userAgent) {
  if (!userAgent) return false;
  
  const suspiciousAgents = [
    'sqlmap', 'nikto', 'nmap', 'masscan', 'zap',
    'burp', 'w3af', 'skipfish', 'wpscan',
    'dirb', 'dirbuster', 'gobuster', 'ffuf',
    'python-requests', 'curl', 'wget',
    'scanner', 'bot', 'crawler'
  ];

  const lowerAgent = userAgent.toLowerCase();
  return suspiciousAgents.some(agent => lowerAgent.includes(agent));
}

function isSensitivePath(path) {
  if (!path) return false;
  
  const sensitivePaths = [
    '/admin', '/administrator', '/wp-admin', '/phpmyadmin',
    '/config', '/backup', '/database', '/db',
    '/.env', '/.git', '/.svn', '/web.config',
    '/server-status', '/server-info', '/phpinfo',
    '/cgi-bin', '/scripts', '/includes'
  ];

  const lowerPath = path.toLowerCase();
  return sensitivePaths.some(sensitive => lowerPath.includes(sensitive));
}

function truncateRequest(text, maxLength = 200) {
  if (!text) return '';
  return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
}

function cleanOldAlerts(now) {
  // Clean every 5 minutes
  if (!cleanOldAlerts.lastClean || now - cleanOldAlerts.lastClean > 5 * 60 * 1000) {
    cleanOldAlerts.lastClean = now;
    
    // Remove alerts older than 1 hour
    for (const [key, timestamp] of alertHistory.entries()) {
      if (now - timestamp > 60 * 60 * 1000) {
        alertHistory.delete(key);
      }
    }
  }
}

module.exports = { detect };
