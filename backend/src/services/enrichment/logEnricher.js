'use strict';

/**
 * logEnricher.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Log normalization and enrichment service.
 * 
 * Features:
 * - Normalize logs into standard schema
 * - GeoIP lookup (country from IP)
 * - Threat intelligence tagging (mock malicious IP list)
 * - Extract structured fields from raw logs
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');

// Mock GeoIP database (in production, use MaxMind GeoIP2 or similar)
const GEOIP_DB = {
  '192.168.': 'Private',
  '10.': 'Private',
  '172.16.': 'Private',
  '127.': 'Localhost',
  '8.8.8.8': 'US',
  '1.1.1.1': 'US',
  '185.220.': 'DE', // Tor exit nodes
  '198.96.': 'CA',
  '203.0.113.': 'Reserved',
  '91.189.': 'GB',
  '151.101.': 'US',
  '104.16.': 'US'
};

// Mock threat intelligence feed (malicious IPs)
const THREAT_IPS = new Set([
  '185.220.100.240', // Known Tor exit
  '185.220.101.32',  // Known Tor exit
  '198.96.155.3',    // Suspicious scanner
  '203.0.113.42',    // Test malicious IP
  '91.189.88.152',   // Brute force source
  '151.101.193.140', // Suspicious activity
  '104.16.99.52'     // Malware C2
]);

// High-risk countries/regions
const HIGH_RISK_COUNTRIES = new Set(['CN', 'RU', 'KP', 'IR']);

/**
 * Enrich a log entry with additional metadata
 */
async function enrichLog(logEntry) {
  const enriched = { ...logEntry };

  // Extract IP if not already present
  if (!enriched.ip_address) {
    enriched.ip_address = extractIP(enriched.raw_log);
  }

  // GeoIP lookup
  if (enriched.ip_address) {
    enriched.country = lookupCountry(enriched.ip_address);
  }

  // Threat intelligence scoring
  enriched.threat_score = calculateThreatScore(enriched);

  // Extract structured fields
  const structured = extractStructuredFields(enriched.raw_log, enriched.source);
  Object.assign(enriched, structured);

  return enriched;
}

/**
 * Extract IP addresses from log content
 */
function extractIP(logContent) {
  const ipRegex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g;
  const matches = logContent.match(ipRegex);
  
  if (!matches) return null;
  
  // Return first non-private IP, or first IP if all are private
  for (const ip of matches) {
    if (!isPrivateIP(ip)) {
      return ip;
    }
  }
  
  return matches[0];
}

/**
 * Check if IP is private/local
 */
function isPrivateIP(ip) {
  return ip.startsWith('192.168.') || 
         ip.startsWith('10.') || 
         ip.startsWith('172.16.') || 
         ip.startsWith('127.');
}

/**
 * Mock GeoIP lookup
 */
function lookupCountry(ip) {
  // Check exact matches first
  if (GEOIP_DB[ip]) {
    return GEOIP_DB[ip];
  }
  
  // Check prefix matches
  for (const [prefix, country] of Object.entries(GEOIP_DB)) {
    if (ip.startsWith(prefix)) {
      return country;
    }
  }
  
  // Default for unknown IPs
  return 'Unknown';
}

/**
 * Calculate threat score (0-100)
 */
function calculateThreatScore(logEntry) {
  let score = 0;
  
  if (!logEntry.ip_address) return score;
  
  // Known malicious IP
  if (THREAT_IPS.has(logEntry.ip_address)) {
    score += 50;
  }
  
  // High-risk country
  if (HIGH_RISK_COUNTRIES.has(logEntry.country)) {
    score += 20;
  }
  
  // Tor exit node (IP starting with 185.220.)
  if (logEntry.ip_address.startsWith('185.220.')) {
    score += 30;
  }
  
  // Suspicious patterns in log content
  const suspiciousPatterns = [
    /failed.*password/i,
    /invalid.*user/i,
    /connection.*refused/i,
    /unauthorized/i,
    /exploit/i,
    /malware/i,
    /backdoor/i,
    /shell/i,
    /injection/i
  ];
  
  for (const pattern of suspiciousPatterns) {
    if (pattern.test(logEntry.raw_log)) {
      score += 10;
      break; // Only add once per log
    }
  }
  
  return Math.min(score, 100);
}

/**
 * Extract structured fields from raw logs based on source type
 */
function extractStructuredFields(rawLog, source) {
  const fields = {};
  
  switch (source) {
    case 'auth.log':
      return extractAuthLogFields(rawLog);
    case 'syslog':
      return extractSyslogFields(rawLog);
    case 'access.log':
    case 'nginx':
    case 'apache':
      return extractWebLogFields(rawLog);
    default:
      return extractGenericFields(rawLog);
  }
}

/**
 * Extract fields from auth.log entries
 */
function extractAuthLogFields(rawLog) {
  const fields = {};
  
  // SSH authentication attempts
  const sshMatch = rawLog.match(/sshd.*?:\s*(.*)/i);
  if (sshMatch) {
    fields.service = 'ssh';
    fields.message = sshMatch[1];
    
    // Extract username
    const userMatch = rawLog.match(/user\s+(\w+)/i);
    if (userMatch) {
      fields.username = userMatch[1];
    }
    
    // Extract authentication result
    if (rawLog.includes('Failed password')) {
      fields.auth_result = 'failed';
      fields.auth_method = 'password';
    } else if (rawLog.includes('Accepted password')) {
      fields.auth_result = 'success';
      fields.auth_method = 'password';
    } else if (rawLog.includes('Accepted publickey')) {
      fields.auth_result = 'success';
      fields.auth_method = 'publickey';
    }
  }
  
  // Sudo attempts
  const sudoMatch = rawLog.match(/sudo.*?:\s*(.*)/i);
  if (sudoMatch) {
    fields.service = 'sudo';
    fields.message = sudoMatch[1];
    
    const userMatch = rawLog.match(/(\w+)\s*:\s*TTY/);
    if (userMatch) {
      fields.username = userMatch[1];
    }
  }
  
  return fields;
}

/**
 * Extract fields from syslog entries
 */
function extractSyslogFields(rawLog) {
  const fields = {};
  
  // Extract timestamp, hostname, service
  const syslogMatch = rawLog.match(/^(\w+\s+\d+\s+\d+:\d+:\d+)\s+(\S+)\s+(\S+?)(?:\[\d+\])?:\s*(.*)/);
  if (syslogMatch) {
    fields.log_timestamp = syslogMatch[1];
    fields.hostname = syslogMatch[2];
    fields.service = syslogMatch[3];
    fields.message = syslogMatch[4];
  }
  
  return fields;
}

/**
 * Extract fields from web server logs (nginx/apache)
 */
function extractWebLogFields(rawLog) {
  const fields = {};
  
  // Common Log Format or Combined Log Format
  const webMatch = rawLog.match(/^(\S+)\s+\S+\s+\S+\s+\[(.*?)\]\s+"(\S+)\s+(\S+)\s+(\S+)"\s+(\d+)\s+(\d+)/);
  if (webMatch) {
    fields.client_ip = webMatch[1];
    fields.timestamp = webMatch[2];
    fields.method = webMatch[3];
    fields.url = webMatch[4];
    fields.protocol = webMatch[5];
    fields.status_code = parseInt(webMatch[6], 10);
    fields.response_size = parseInt(webMatch[7], 10);
  }
  
  // Extract User-Agent if present
  const uaMatch = rawLog.match(/"([^"]*?)"\s*$/);
  if (uaMatch) {
    fields.user_agent = uaMatch[1];
  }
  
  return fields;
}

/**
 * Extract generic fields from unknown log formats
 */
function extractGenericFields(rawLog) {
  const fields = {};
  
  // Extract any quoted strings
  const quotes = rawLog.match(/"([^"]*)"/g);
  if (quotes && quotes.length > 0) {
    fields.quoted_strings = quotes.map(q => q.slice(1, -1));
  }
  
  // Extract any numbers that might be ports, PIDs, etc.
  const numbers = rawLog.match(/\b\d{2,}\b/g);
  if (numbers) {
    fields.numbers = numbers.map(n => parseInt(n, 10));
  }
  
  return fields;
}

module.exports = {
  enrichLog,
  extractIP,
  lookupCountry,
  calculateThreatScore
};