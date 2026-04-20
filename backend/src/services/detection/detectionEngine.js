'use strict';

/**
 * Enhanced Detection Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * Coordinates all detection modules with improved real-world log support.
 *
 * Each module's detect(parsedLog, agentId, agentMeta) receives:
 *   parsedLog  — structured log object from enhanced logParser
 *   agentId    — string identifier of the originating agent
 *   agentMeta  — optional { hostname, agent_ip, role } forwarded to emitAlert
 *                so agent_activity is populated correctly
 *
 * Enhanced features:
 * - Multiple alerts per log entry support
 * - Sliding window logic for thresholds
 * - Alert deduplication and cooldowns
 * - Real-world log format support
 * - Performance optimizations
 * ─────────────────────────────────────────────────────────────────────────────
 */

const sshBruteForce       = require('./modules/sshBruteForce');
const suspiciousLogin     = require('./modules/suspiciousLogin');
const privilegeEscalation = require('./modules/privilegeEscalation');
const webAttack           = require('./modules/webAttack');
const dosDetection        = require('./modules/dosDetection');
const reverseShell        = require('./modules/reverseShell');
const portScanning        = require('./modules/portScanning');
const fileIntegrity       = require('./modules/fileIntegrity');

const modules = [
  sshBruteForce,
  suspiciousLogin,
  privilegeEscalation,
  webAttack,
  dosDetection,
  reverseShell,
  portScanning,
  fileIntegrity,
];

// Performance monitoring
let analysisStats = {
  totalLogs: 0,
  totalAlerts: 0,
  processingTime: 0,
  lastReset: Date.now()
};

/**
 * Run all detection modules against a parsed log entry.
 *
 * @param {object} parsedLog  - structured log (may contain hostname/agent_ip/role)
 * @param {string} agentId    - originating agent identifier
 * @param {object} [agentMeta] - optional { hostname, agent_ip, role }
 *                               Falls back to fields on parsedLog if not provided.
 * @returns {object[]} array of alert objects (may be empty)
 */
function analyze(parsedLog, agentId, agentMeta) {
  const startTime = Date.now();
  
  // Extract metadata from parsedLog if not explicitly provided
  const meta = agentMeta || {
    hostname: parsedLog.hostname || '',
    agent_ip: parsedLog.agent_ip || '',
    role:     parsedLog.role     || '',
  };

  const allAlerts = [];
  
  // Run each detection module
  for (const mod of modules) {
    try {
      const result = mod.detect(parsedLog, agentId, meta);
      
      if (result) {
        // Handle both single alerts and arrays of alerts
        if (Array.isArray(result)) {
          allAlerts.push(...result);
        } else {
          allAlerts.push(result);
        }
      }
    } catch (err) {
      console.error(`Detection module error [${mod.name || getModuleName(mod)}]:`, err.message);
      
      // Log additional context for debugging
      if (process.env.NODE_ENV === 'development') {
        console.error('  Parsed log:', JSON.stringify(parsedLog, null, 2));
        console.error('  Stack trace:', err.stack);
      }
    }
  }

  // Update performance stats
  updateStats(startTime, allAlerts.length);

  // Log analysis results in development
  if (process.env.NODE_ENV === 'development' && allAlerts.length > 0) {
    console.log(`🔍 Detection: ${allAlerts.length} alerts from ${parsedLog.source} log`);
    allAlerts.forEach(alert => {
      console.log(`  → ${alert.attack_type} (${alert.severity}): ${alert.description}`);
    });
  }

  return allAlerts;
}

/**
 * Get performance statistics for monitoring
 */
function getStats() {
  const now = Date.now();
  const timeSinceReset = now - analysisStats.lastReset;
  
  return {
    ...analysisStats,
    avgProcessingTime: analysisStats.totalLogs > 0 ? 
      analysisStats.processingTime / analysisStats.totalLogs : 0,
    alertRate: analysisStats.totalLogs > 0 ? 
      analysisStats.totalAlerts / analysisStats.totalLogs : 0,
    logsPerSecond: timeSinceReset > 0 ? 
      (analysisStats.totalLogs * 1000) / timeSinceReset : 0,
    uptime: timeSinceReset
  };
}

/**
 * Reset performance statistics
 */
function resetStats() {
  analysisStats = {
    totalLogs: 0,
    totalAlerts: 0,
    processingTime: 0,
    lastReset: Date.now()
  };
}

// Helper functions
function updateStats(startTime, alertCount) {
  const processingTime = Date.now() - startTime;
  
  analysisStats.totalLogs++;
  analysisStats.totalAlerts += alertCount;
  analysisStats.processingTime += processingTime;
  
  // Reset stats every hour to prevent overflow
  if (Date.now() - analysisStats.lastReset > 60 * 60 * 1000) {
    resetStats();
  }
}

function getModuleName(module) {
  // Try to extract module name from file path or function name
  if (module.detect && module.detect.name) {
    return module.detect.name;
  }
  return 'unknown';
}

/**
 * Validate log entry before analysis
 */
function validateLogEntry(parsedLog) {
  if (!parsedLog || typeof parsedLog !== 'object') {
    return false;
  }
  
  // Must have basic required fields
  if (!parsedLog.type || !parsedLog.raw) {
    return false;
  }
  
  return true;
}

/**
 * Enhanced analyze function with validation and error handling
 */
function analyzeWithValidation(parsedLog, agentId, agentMeta) {
  // Validate input
  if (!validateLogEntry(parsedLog)) {
    console.warn('Invalid log entry provided to detection engine:', parsedLog);
    return [];
  }
  
  if (!agentId || typeof agentId !== 'string') {
    console.warn('Invalid agentId provided to detection engine:', agentId);
    return [];
  }
  
  return analyze(parsedLog, agentId, agentMeta);
}

module.exports = { 
  analyze: analyzeWithValidation, 
  getStats, 
  resetStats 
};
