#!/usr/bin/env node

'use strict';

/**
 * Log Collector Agent
 * ─────────────────────────────────────────────────────────────────────────────
 * Monitors real system logs and sends them to the SOC backend for analysis.
 * 
 * Monitored logs:
 * - /var/log/auth.log (SSH, login attempts)
 * - /var/log/syslog (system events)
 * - /var/log/nginx/access.log (web server logs, if exists)
 * 
 * Usage: node logCollector.js [--config config.json]
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { Tail } = require('tail');
const os = require('os');

// Configuration
const DEFAULT_CONFIG = {
  backend_url: 'http://localhost:3001',
  agent_id: `log-collector-${os.hostname()}`,
  batch_size: 10,
  batch_timeout: 5000, // 5 seconds
  logs: [
    { path: '/var/log/auth.log', source: 'auth' },
    { path: '/var/log/syslog', source: 'syslog' },
    { path: '/var/log/nginx/access.log', source: 'nginx', optional: true }
  ]
};

class LogCollector {
  constructor(config = DEFAULT_CONFIG) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.logBatch = [];
    this.tails = [];
    this.batchTimer = null;
    
    console.log(`🔍 Log Collector Agent starting...`);
    console.log(`📡 Backend: ${this.config.backend_url}`);
    console.log(`🏷️  Agent ID: ${this.config.agent_id}`);
  }

  /**
   * Parse raw log line into structured format
   */
  parseLogLine(source, rawLine) {
    const timestamp = new Date().toISOString();
    const parsed = {
      timestamp,
      source,
      message: rawLine.trim(),
      ip_address: null,
      username: null
    };

    // Extract IP addresses and usernames based on source
    switch (source) {
      case 'auth':
        parsed.ip_address = this.extractIP(rawLine);
        parsed.username = this.extractUsername(rawLine);
        break;
      case 'nginx':
        parsed.ip_address = this.extractNginxIP(rawLine);
        break;
      case 'syslog':
        parsed.ip_address = this.extractIP(rawLine);
        break;
    }

    return parsed;
  }

  /**
   * Extract IP address from log line
   */
  extractIP(line) {
    const ipRegex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/;
    const match = line.match(ipRegex);
    return match ? match[0] : null;
  }

  /**
   * Extract username from auth logs
   */
  extractUsername(line) {
    // SSH login patterns
    const sshPatterns = [
      /(?:Failed|Accepted) password for (?:invalid user )?(\S+)/,
      /Invalid user (\S+)/,
      /sudo:\s+(\S+)\s*:/
    ];

    for (const pattern of sshPatterns) {
      const match = line.match(pattern);
      if (match) return match[1];
    }
    return null;
  }

  /**
   * Extract IP from nginx access log
   */
  extractNginxIP(line) {
    // Nginx log format: IP - - [timestamp] "request" status size
    const match = line.match(/^([\d.]+)/);
    return match ? match[1] : null;
  }

  /**
   * Add log to batch and schedule send if needed
   */
  addToBatch(logEntry) {
    this.logBatch.push({
      agent_id: this.config.agent_id,
      source: logEntry.source,
      raw_log: logEntry.message,
      timestamp: logEntry.timestamp,
      ip_address: logEntry.ip_address
    });

    // Send batch if it's full
    if (this.logBatch.length >= this.config.batch_size) {
      this.sendBatch();
    } else if (!this.batchTimer) {
      // Schedule batch send
      this.batchTimer = setTimeout(() => {
        this.sendBatch();
      }, this.config.batch_timeout);
    }
  }

  /**
   * Send accumulated logs to backend
   */
  async sendBatch() {
    if (this.logBatch.length === 0) return;

    const batch = [...this.logBatch];
    this.logBatch = [];
    
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    try {
      const response = await axios.post(
        `${this.config.backend_url}/api/logs/ingest`,
        { logs: batch },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 10000
        }
      );

      console.log(`📤 Sent ${batch.length} logs - ${response.data.alerts_generated} alerts generated`);
      
      if (response.data.errors && response.data.errors.length > 0) {
        console.warn(`⚠️  ${response.data.errors.length} errors in batch`);
      }

    } catch (error) {
      console.error(`❌ Failed to send batch:`, error.message);
      
      // Re-add logs to batch for retry (simple retry logic)
      this.logBatch.unshift(...batch);
      
      // Retry after delay
      setTimeout(() => {
        if (this.logBatch.length > 0) {
          console.log(`🔄 Retrying batch send...`);
          this.sendBatch();
        }
      }, 30000); // 30 second retry delay
    }
  }

  /**
   * Start monitoring log files
   */
  start() {
    console.log(`🚀 Starting log monitoring...`);

    for (const logConfig of this.config.logs) {
      try {
        // Check if log file exists
        if (!fs.existsSync(logConfig.path)) {
          if (logConfig.optional) {
            console.log(`⏭️  Optional log file not found: ${logConfig.path}`);
            continue;
          } else {
            console.error(`❌ Required log file not found: ${logConfig.path}`);
            process.exit(1);
          }
        }

        // Check if file is readable
        fs.accessSync(logConfig.path, fs.constants.R_OK);

        // Start tailing the file
        const tail = new Tail(logConfig.path, {
          separator: /[\r]{0,1}\n/,
          fromBeginning: false,
          fsWatchOptions: {},
          follow: true
        });

        tail.on('line', (line) => {
          if (line.trim()) {
            const parsed = this.parseLogLine(logConfig.source, line);
            this.addToBatch(parsed);
          }
        });

        tail.on('error', (error) => {
          console.error(`❌ Tail error for ${logConfig.path}:`, error.message);
        });

        this.tails.push(tail);
        console.log(`👀 Monitoring: ${logConfig.path} (${logConfig.source})`);

      } catch (error) {
        if (logConfig.optional) {
          console.log(`⏭️  Skipping optional log: ${logConfig.path} - ${error.message}`);
        } else {
          console.error(`❌ Cannot access ${logConfig.path}: ${error.message}`);
          console.error(`💡 Try running with sudo or check file permissions`);
          process.exit(1);
        }
      }
    }

    if (this.tails.length === 0) {
      console.error(`❌ No log files could be monitored`);
      process.exit(1);
    }

    console.log(`✅ Log collector started successfully`);
    console.log(`📊 Monitoring ${this.tails.length} log files`);
  }

  /**
   * Stop monitoring and cleanup
   */
  stop() {
    console.log(`🛑 Stopping log collector...`);

    // Send any remaining logs
    if (this.logBatch.length > 0) {
      this.sendBatch();
    }

    // Stop all tails
    this.tails.forEach(tail => {
      try {
        tail.unwatch();
      } catch (error) {
        console.error(`Error stopping tail:`, error.message);
      }
    });

    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }

    console.log(`✅ Log collector stopped`);
  }
}

// Handle command line arguments
function loadConfig() {
  const configIndex = process.argv.indexOf('--config');
  if (configIndex !== -1 && process.argv[configIndex + 1]) {
    const configPath = process.argv[configIndex + 1];
    try {
      const configData = fs.readFileSync(configPath, 'utf8');
      return JSON.parse(configData);
    } catch (error) {
      console.error(`❌ Failed to load config from ${configPath}:`, error.message);
      process.exit(1);
    }
  }
  return DEFAULT_CONFIG;
}

// Main execution
if (require.main === module) {
  const config = loadConfig();
  const collector = new LogCollector(config);

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log(`\n🔄 Received SIGINT, shutting down gracefully...`);
    collector.stop();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    console.log(`\n🔄 Received SIGTERM, shutting down gracefully...`);
    collector.stop();
    process.exit(0);
  });

  // Start the collector
  collector.start();
}

module.exports = LogCollector;