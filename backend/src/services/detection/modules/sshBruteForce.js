'use strict';

/**
 * Enhanced SSH Detection Module
 * Detects SSH brute force attacks, failed logins, and root login attempts
 * from real auth.log entries with sliding window logic
 */

const { emitAlert } = require('../../../utils/alertEmitter');

// Configuration
const BRUTE_FORCE_THRESHOLD = 5;
const BRUTE_FORCE_WINDOW = 60 * 1000; // 1 minute
const FAILED_LOGIN_THRESHOLD = 3;
const FAILED_LOGIN_WINDOW = 5 * 60 * 1000; // 5 minutes

// Sliding window storage
const failedAttempts = new Map(); // ip → [timestamps]
const rootLogins = new Map(); // ip → [timestamps]
const alertHistory = new Map(); // ip+type → timestamp (prevent duplicates)

function detect(parsedLog, agentId, agentMeta = {}) {
  const alerts = [];
  const now = Date.now();
  const ip = parsedLog.ip;

  if (!ip) return null;

  // Clean old entries periodically
  cleanOldEntries(now);

  // SSH Failed Login Detection
  if (parsedLog.type === 'ssh_failed' || parsedLog.type === 'ssh_invalid_user') {
    alerts.push(...detectFailedLogin(parsedLog, agentId, agentMeta, now));
    alerts.push(...detectBruteForce(parsedLog, agentId, agentMeta, now));
  }

  // SSH Root Login Detection
  if (parsedLog.type === 'ssh_accepted' && parsedLog.user === 'root') {
    alerts.push(...detectRootLogin(parsedLog, agentId, agentMeta, now));
  }

  // SSH Root Login Detection (specific pattern)
  if (parsedLog.type === 'ssh_root_login') {
    alerts.push(...detectRootLogin(parsedLog, agentId, agentMeta, now));
  }

  return alerts.length > 0 ? alerts : null;
}

function detectFailedLogin(parsedLog, agentId, agentMeta, now) {
  const ip = parsedLog.ip;
  const alertKey = `${ip}-failed-login`;

  // Check if we already alerted for this IP recently
  if (shouldSkipAlert(alertKey, now, 5 * 60 * 1000)) { // 5 minute cooldown
    return [];
  }

  // Track failed attempts
  const attempts = getOrCreateTimeWindow(failedAttempts, ip, now, FAILED_LOGIN_WINDOW);
  attempts.push(now);

  if (attempts.length >= FAILED_LOGIN_THRESHOLD) {
    alertHistory.set(alertKey, now);
    
    return [emitAlert({
      attack_type: 'ssh_failed_login',
      severity: parsedLog.user === 'root' ? 'critical' : 'high',
      ip_address: ip,
      agent_id: agentId,
      description: `SSH failed login: ${attempts.length} failed attempts for user '${parsedLog.user}' from ${ip}`,
      raw_log: parsedLog.raw,
      source_log_type: 'auth.log',
      ...agentMeta,
    })];
  }

  return [];
}

function detectBruteForce(parsedLog, agentId, agentMeta, now) {
  const ip = parsedLog.ip;
  const alertKey = `${ip}-brute-force`;

  // Check if we already alerted for this IP recently
  if (shouldSkipAlert(alertKey, now, BRUTE_FORCE_WINDOW)) {
    return [];
  }

  // Track brute force attempts (shorter window, higher threshold)
  const attempts = getOrCreateTimeWindow(failedAttempts, ip, now, BRUTE_FORCE_WINDOW);

  if (attempts.length >= BRUTE_FORCE_THRESHOLD) {
    // Reset to avoid alert storm
    failedAttempts.set(ip, []);
    alertHistory.set(alertKey, now);
    
    return [emitAlert({
      attack_type: 'ssh_brute_force',
      severity: 'critical',
      ip_address: ip,
      agent_id: agentId,
      description: `SSH brute force: ${attempts.length} failed attempts from ${ip} within 60s`,
      raw_log: parsedLog.raw,
      source_log_type: 'auth.log',
      ...agentMeta,
    })];
  }

  return [];
}

function detectRootLogin(parsedLog, agentId, agentMeta, now) {
  const ip = parsedLog.ip;
  const alertKey = `${ip}-root-login`;

  // Always alert for root logins, but with cooldown to prevent spam
  if (shouldSkipAlert(alertKey, now, 60 * 1000)) { // 1 minute cooldown
    return [];
  }

  alertHistory.set(alertKey, now);

  return [emitAlert({
    attack_type: 'ssh_root_login',
    severity: 'critical',
    ip_address: ip,
    agent_id: agentId,
    description: `Root SSH login from ${ip} - potential security breach`,
    raw_log: parsedLog.raw,
    source_log_type: 'auth.log',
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
    
    // Clean failed attempts older than 1 hour
    for (const [ip, timestamps] of failedAttempts.entries()) {
      const filtered = timestamps.filter(t => now - t < 60 * 60 * 1000);
      if (filtered.length === 0) {
        failedAttempts.delete(ip);
      } else {
        failedAttempts.set(ip, filtered);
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
