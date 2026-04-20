#!/usr/bin/env node
'use strict';

/**
 * Log Ingestion Agent
 * ─────────────────────────────────────────────────────────────────────────────
 * Lightweight agent that reads system logs and sends them to the SIEM backend.
 * 
 * Features:
 * - Monitors multiple log files (auth.log, syslog, nginx/apache logs)
 * - Sends logs via HTTP POST to backend
 * - Handles connection failures with retry logic
 * - Configurable via environment variables
 * - Real-time file watching with tail-like behavior
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { Tail } = require('tail');

// Configuration
const CONFIG = {
  agentId: process.env.AGENT_ID || `agent-${require('os').hostname()}-${Date.now()}`,
  backendUrl: process.env.BACKEND_URL || 'http://localhost:4000',
  logPaths: (process.env.LOG_PATHS || '/var/log/auth.log,/var/log/syslog,/var/log/nginx/access.log').split(','),
  batchSize: parseInt(process.env.BATCH_SIZE || '10', 10),
  batchTimeout: parseInt(process.env.BATCH_TIMEOUT || '5000', 10),
  retryDelay: parseInt(process.env.RETRY_DELAY || '30000', 10),
  maxRetries: parseInt(process.env.MAX_RETRIES || '5', 10),
};

console.log(`🚀 Starting Log Agent: ${CONFIG.agentId}`);
console.log(`📡 Backend: ${CONFIG.backendUrl}`);
console.log(`📁 Monitoring: ${CONFIG.logPaths.join(', ')}`);

class LogAgent {
  constructor() {
    this.logBuffer = [];
    this.tails = [];
    this.batchTimer = null;
    this.retryCount = 0;
  }

  async start() {
    // Test backend connectivity
    await this.testConnection();
    
    // Start monitoring log files
    for (const logPath of CONFIG.logPaths) {
      this.monitorLogFile(logPath);
    }

    // Start batch timer
    this.scheduleBatch();
    
    console.log(`✅ Agent started successfully`);
  }

  async testConnection() {
    try {
      await axios.get(`${CONFIG.backendUrl}/api/health`);
      console.log(`✅ Backend connection successful`);
      this.retryCount = 0;
    } catch (error) {
      console.error(`❌ Backend connection failed: ${error.message}`);
      if (this.retryCount < CONFIG.maxRetries) {
        this.retryCount++;
        console.log(`🔄 Retrying in ${CONFIG.retryDelay}ms (attempt ${this.retryCount}/${CONFIG.maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, CONFIG.retryDelay));
        return this.testConnection();
      } else {
        throw new Error(`Failed to connect to backend after ${CONFIG.maxRetries} attempts`);
      }
    }
  }

  monitorLogFile(logPath) {
    if (!fs.existsSync(logPath)) {
      console.warn(`⚠️  Log file not found: ${logPath}`);
      return;
    }

    try {
      const tail = new Tail(logPath, {
        separator: /[\r]{0,1}\n/,
        fromBeginning: false,
        fsWatchOptions: {},
        follow: true
      });

      tail.on('line', (line) => {
        this.processLogLine(line, logPath);
      });

      tail.on('error', (error) => {
        console.error(`❌ Error monitoring ${logPath}:`, error.message);
      });

      this.tails.push(tail);
      console.log(`👁️  Monitoring: ${logPath}`);
    } catch (error) {
      console.error(`❌ Failed to monitor ${logPath}:`, error.message);
    }
  }

  processLogLine(line, source) {
    if (!line.trim()) return;

    const logEntry = {
      agent_id: CONFIG.agentId,
      source: path.basename(source),
      raw_log: line,
      timestamp: new Date().toISOString(),
      ip_address: this.extractIP(line),
    };

    this.logBuffer.push(logEntry);

    // Send batch if buffer is full
    if (this.logBuffer.length >= CONFIG.batchSize) {
      this.sendBatch();
    }
  }

  extractIP(logLine) {
    // Extract IP addresses from common log formats
    const ipRegex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g;
    const matches = logLine.match(ipRegex);
    return matches ? matches[0] : null;
  }

  scheduleBatch() {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }
    
    this.batchTimer = setTimeout(() => {
      if (this.logBuffer.length > 0) {
        this.sendBatch();
      }
      this.scheduleBatch();
    }, CONFIG.batchTimeout);
  }

  async sendBatch() {
    if (this.logBuffer.length === 0) return;

    const batch = [...this.logBuffer];
    this.logBuffer = [];

    try {
      await axios.post(`${CONFIG.backendUrl}/api/logs/ingest`, {
        logs: batch
      }, {
        timeout: 10000,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': `LogAgent/${CONFIG.agentId}`
        }
      });

      console.log(`📤 Sent batch: ${batch.length} logs`);
      this.retryCount = 0;
    } catch (error) {
      console.error(`❌ Failed to send batch:`, error.message);
      
      // Re-add logs to buffer for retry
      this.logBuffer.unshift(...batch);
      
      if (this.retryCount < CONFIG.maxRetries) {
        this.retryCount++;
        console.log(`🔄 Will retry batch in ${CONFIG.retryDelay}ms`);
        setTimeout(() => this.sendBatch(), CONFIG.retryDelay);
      } else {
        console.error(`💀 Dropping batch after ${CONFIG.maxRetries} failed attempts`);
        this.retryCount = 0;
      }
    }
  }

  stop() {
    console.log(`🛑 Stopping Log Agent...`);
    
    // Stop file monitoring
    this.tails.forEach(tail => tail.unwatch());
    
    // Clear batch timer
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }
    
    // Send remaining logs
    if (this.logBuffer.length > 0) {
      this.sendBatch();
    }
    
    console.log(`✅ Agent stopped`);
  }
}

// Start the agent
const agent = new LogAgent();

// Graceful shutdown
process.on('SIGINT', () => {
  agent.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  agent.stop();
  process.exit(0);
});

// Start the agent
agent.start().catch(error => {
  console.error(`💀 Agent startup failed:`, error.message);
  process.exit(1);
});