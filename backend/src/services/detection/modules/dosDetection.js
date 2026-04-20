'use strict';

/**
 * Enhanced DoS/DDoS Detection Module
 * Detects high-frequency requests and traffic floods from real web logs
 * with sliding window logic and adaptive thresholds
 */

const { emitAlert } = require('../../../utils/alertEmitter');

// Configuration
const DOS_THRESHOLD = 100; // requests per window
const DOS_WINDOW = 10 * 1000; // 10 seconds
const BURST_THRESHOLD = 50; // requests per burst window
const BURST_WINDOW = 5 * 1000; // 5 seconds
const SLOW_DOS_THRESHOLD = 500; // requests per slow window
const SLOW_DOS_WINDOW = 60 * 1000; // 1 minute

// Sliding window storage
const requestCounts = new Map(); // ip → [timestamps]
const alertHistory = new Map(); // ip+type → timestamp

function detect(parsedLog, agentId, agentMeta = {}) {
  if (parsedLog.type !== 'web_request') return null;

  const alerts = [];
  const now = Date.now();
  const ip = parsedLog.ip;

  if (!ip) return null;

  // Clean old entries periodically
  cleanOldEntries(now);

  // Track request for this IP
  const requests = getOrCreateTimeWindow(requestCounts, ip, now, SLOW_DOS_WINDOW);
  requests.push(now);

  // Check different DoS patterns
  alerts.push(...detectHighFrequencyDoS(ip, requests, now, agentId, agentMeta, parsedLog));
  alerts.push(...detectBurstDoS(ip, requests, now, agentId, agentMeta, parsedLog));
  alerts.push(...detectSlowDoS(ip, requests, now, agentId, agentMeta, parsedLog));

  return alerts.length > 0 ? alerts : null;
}

function detectHighFrequencyDoS(ip, requests, now, agentId, agentMeta, parsedLog) {
  const alertKey = `${ip}-dos-high`;
  
  // Check if we already alerted recently
  if (shouldSkipAlert(alertKey, now, DOS_WINDOW)) {
    return [];
  }

  // Count requests in DoS window
  const recentRequests = requests.filter(t => now - t < DOS_WINDOW);
  
  if (recentRequests.length >= DOS_THRESHOLD) {
    // Reset counter to avoid alert storm
    requestCounts.set(ip, requests.filter(t => now - t >= DOS_WINDOW));
    alertHistory.set(alertKey, now);
    
    return [emitAlert({
      attack_type: 'dos_flood',
      severity: 'critical',
      ip_address: ip,
      agent_id: agentId,
      description: `DoS attack: ${recentRequests.length} requests from ${ip} in ${DOS_WINDOW/1000}s`,
      raw_log: parsedLog.raw,
      source_log_type: 'web_access.log',
      request_count: recentRequests.length,
      time_window: DOS_WINDOW,
      ...agentMeta,
    })];
  }

  return [];
}

function detectBurstDoS(ip, requests, now, agentId, agentMeta, parsedLog) {
  const alertKey = `${ip}-dos-burst`;
  
  // Check if we already alerted recently
  if (shouldSkipAlert(alertKey, now, BURST_WINDOW * 2)) {
    return [];
  }

  // Count requests in burst window
  const burstRequests = requests.filter(t => now - t < BURST_WINDOW);
  
  if (burstRequests.length >= BURST_THRESHOLD) {
    alertHistory.set(alertKey, now);
    
    return [emitAlert({
      attack_type: 'dos_burst',
      severity: 'high',
      ip_address: ip,
      agent_id: agentId,
      description: `DoS burst: ${burstRequests.length} requests from ${ip} in ${BURST_WINDOW/1000}s`,
      raw_log: parsedLog.raw,
      source_log_type: 'web_access.log',
      request_count: burstRequests.length,
      time_window: BURST_WINDOW,
      ...agentMeta,
    })];
  }

  return [];
}

function detectSlowDoS(ip, requests, now, agentId, agentMeta, parsedLog) {
  const alertKey = `${ip}-dos-slow`;
  
  // Check if we already alerted recently
  if (shouldSkipAlert(alertKey, now, SLOW_DOS_WINDOW)) {
    return [];
  }

  // Count requests in slow DoS window
  const slowRequests = requests.filter(t => now - t < SLOW_DOS_WINDOW);
  
  if (slowRequests.length >= SLOW_DOS_THRESHOLD) {
    alertHistory.set(alertKey, now);
    
    return [emitAlert({
      attack_type: 'dos_slow',
      severity: 'medium',
      ip_address: ip,
      agent_id: agentId,
      description: `Slow DoS: ${slowRequests.length} requests from ${ip} in ${SLOW_DOS_WINDOW/1000}s`,
      raw_log: parsedLog.raw,
      source_log_type: 'web_access.log',
      request_count: slowRequests.length,
      time_window: SLOW_DOS_WINDOW,
      ...agentMeta,
    })];
  }

  return [];
}

// Enhanced DoS detection with pattern analysis
function analyzeRequestPattern(requests, now) {
  if (requests.length < 10) return null;

  // Calculate request intervals
  const intervals = [];
  for (let i = 1; i < requests.length; i++) {
    intervals.push(requests[i] - requests[i-1]);
  }

  // Check for automated patterns
  const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const variance = intervals.reduce((sum, interval) => sum + Math.pow(interval - avgInterval, 2), 0) / intervals.length;
  const stdDev = Math.sqrt(variance);

  // Low variance indicates automated/scripted requests
  if (stdDev < avgInterval * 0.1 && avgInterval < 1000) { // Very consistent timing under 1s
    return {
      type: 'automated',
      confidence: 'high',
      avgInterval: Math.round(avgInterval),
      pattern: 'consistent_timing'
    };
  }

  // Very high frequency
  if (avgInterval < 100) { // Less than 100ms between requests
    return {
      type: 'rapid_fire',
      confidence: 'high',
      avgInterval: Math.round(avgInterval),
      pattern: 'rapid_requests'
    };
  }

  return null;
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
  // Clean every 2 minutes
  if (!cleanOldEntries.lastClean || now - cleanOldEntries.lastClean > 2 * 60 * 1000) {
    cleanOldEntries.lastClean = now;
    
    // Clean request counts older than slow DoS window
    for (const [ip, timestamps] of requestCounts.entries()) {
      const filtered = timestamps.filter(t => now - t < SLOW_DOS_WINDOW);
      if (filtered.length === 0) {
        requestCounts.delete(ip);
      } else {
        requestCounts.set(ip, filtered);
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
