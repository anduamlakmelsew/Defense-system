'use strict';

/**
 * Enhanced PostgreSQL Database Manager
 * ─────────────────────────────────────────────────────────────────────────────
 * Features:
 * - Singleton connection pool with optimized configuration
 * - Retry logic for failed operations
 * - Connection monitoring and logging
 * - Query debouncing for high-frequency operations
 * - Proper error handling and recovery
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// Singleton instance
let poolInstance = null;
let connectionStats = {
  totalQueries: 0,
  failedQueries: 0,
  retryAttempts: 0,
  connectionErrors: 0,
  lastError: null,
  startTime: Date.now()
};

// Configuration
const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'blueteam',
  user: process.env.DB_USER || 'blueteam',
  password: process.env.DB_PASS || process.env.DB_PASSWORD || 'blueteam123',
  
  // Optimized pool configuration
  max: 10,                        // Maximum pool size
  idleTimeoutMillis: 30000,       // Close idle clients after 30s
  connectionTimeoutMillis: 2000,  // Fail fast if DB unreachable
  
  // Additional optimizations
  allowExitOnIdle: true,          // Allow process to exit when pool is idle
  maxUses: 7500,                  // Retire connections after 7500 uses
  
  // Connection settings
  statement_timeout: 10000,       // 10 second query timeout (reduced from 30s)
  query_timeout: 10000,           // 10 second query timeout
  application_name: 'blueteam_soc'
};

// Retry configuration - REDUCED for faster failure
const RETRY_CONFIG = {
  maxRetries: 2,
  retryDelay: 500,                // 500ms base delay (reduced from 1s)
  retryMultiplier: 2              // Exponential backoff: 500ms → 1000ms
};

// Query concurrency limiter
const MAX_CONCURRENT_QUERIES = 5;
let activeQueries = 0;
const queryWaitQueue = [];

// Query debouncing for high-frequency operations
const queryQueue = new Map();
const DEBOUNCE_DELAY = 100; // 100ms debounce for similar queries

/**
 * Get or create the singleton pool instance
 */
function getPool() {
  if (!poolInstance) {
    poolInstance = new Pool(DB_CONFIG);
    
    // Enhanced error handling
    poolInstance.on('error', (err) => {
      connectionStats.connectionErrors++;
      connectionStats.lastError = {
        message: err.message,
        timestamp: new Date(),
        code: err.code
      };
      
      console.error('🔴 PostgreSQL pool error:', {
        message: err.message,
        code: err.code,
        timestamp: new Date().toISOString()
      });
      
      // Log connection stats on error
      logConnectionStats();
    });

    poolInstance.on('connect', (client) => {
      console.log('🟢 New PostgreSQL client connected');
    });

    poolInstance.on('acquire', (client) => {
      // Client acquired from pool - could log for debugging
    });

    poolInstance.on('remove', (client) => {
      console.log('🟡 PostgreSQL client removed from pool');
    });

    console.log('✅ PostgreSQL connection pool initialized');
  }
  
  return poolInstance;
}

/**
 * Enhanced query function with retry logic, monitoring, and concurrency limiting
 */
async function query(text, params = []) {
  // Wait if too many concurrent queries
  if (activeQueries >= MAX_CONCURRENT_QUERIES) {
    await new Promise(resolve => queryWaitQueue.push(resolve));
  }
  
  activeQueries++;
  const pool = getPool();
  const startTime = Date.now();
  
  connectionStats.totalQueries++;
  
  try {
    for (let attempt = 0; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
      try {
        const result = await pool.query(text, params);
        
        // Log slow queries
        const duration = Date.now() - startTime;
        if (duration > 1000) {
          const queryName = text.split(' ').slice(0, 3).join(' ');
          console.warn(`🐌 Slow query (${duration}ms): ${queryName}...`);
        }
        
        return result;
        
      } catch (error) {
        connectionStats.failedQueries++;
        
        // Don't retry schema errors
        if (error.code === '42703' || error.code === '42P01' || error.message?.includes('does not exist')) {
          console.error('❌ Schema error (no retry):', {
            error: error.message,
            code: error.code,
            query: text.substring(0, 100)
          });
          throw error;
        }
        
        const isLastAttempt = attempt === RETRY_CONFIG.maxRetries;
        const shouldRetry = isRetryableError(error) && !isLastAttempt;
        
        if (shouldRetry) {
          connectionStats.retryAttempts++;
          const delay = RETRY_CONFIG.retryDelay * Math.pow(RETRY_CONFIG.retryMultiplier, attempt);
          
          console.warn(`🔄 Retry ${attempt + 1}/${RETRY_CONFIG.maxRetries + 1} after ${delay}ms`);
          
          await sleep(delay);
          continue;
        }
        
        // Log final failure
        const queryName = text.split(' ').slice(0, 3).join(' ');
        console.error(`❌ Query failed: ${queryName}... (${error.message})`);
        
        throw error;
      }
    }
  } finally {
    activeQueries--;
    
    // Process next waiting query
    if (queryWaitQueue.length > 0) {
      const resolve = queryWaitQueue.shift();
      resolve();
    }
  }
}

/**
 * Get a client from the pool with proper error handling
 */
async function getClient() {
  const pool = getPool();
  
  for (let attempt = 0; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
    try {
      const client = await pool.connect();
      
      // Wrap release to ensure it's always called
      const originalRelease = client.release;
      client.release = (err) => {
        try {
          originalRelease.call(client, err);
        } catch (releaseError) {
          console.error('⚠️  Error releasing client:', releaseError.message);
        }
      };
      
      return client;
      
    } catch (error) {
      const isLastAttempt = attempt === RETRY_CONFIG.maxRetries;
      const shouldRetry = isRetryableError(error) && !isLastAttempt;
      
      if (shouldRetry) {
        const delay = RETRY_CONFIG.retryDelay * Math.pow(RETRY_CONFIG.retryMultiplier, attempt);
        console.warn(`🔄 Retrying client connection (attempt ${attempt + 1}) after ${delay}ms`);
        await sleep(delay);
        continue;
      }
      
      throw error;
    }
  }
}

/**
 * Debounced query execution for high-frequency operations
 */
async function debouncedQuery(key, text, params = [], delay = DEBOUNCE_DELAY) {
  return new Promise((resolve, reject) => {
    // Clear existing timeout for this key
    if (queryQueue.has(key)) {
      clearTimeout(queryQueue.get(key).timeout);
    }
    
    // Set new timeout
    const timeout = setTimeout(async () => {
      queryQueue.delete(key);
      try {
        const result = await query(text, params);
        resolve(result);
      } catch (error) {
        reject(error);
      }
    }, delay);
    
    queryQueue.set(key, { timeout, resolve, reject });
  });
}

/**
 * Transaction wrapper with retry logic
 */
async function transaction(callback) {
  for (let attempt = 0; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
    const client = await getClient();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      client.release();
      return result;
      
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('⚠️  Rollback error:', rollbackError.message);
      }
      
      client.release();
      
      const isLastAttempt = attempt === RETRY_CONFIG.maxRetries;
      const shouldRetry = isRetryableError(error) && !isLastAttempt;
      
      if (shouldRetry) {
        const delay = RETRY_CONFIG.retryDelay * Math.pow(RETRY_CONFIG.retryMultiplier, attempt);
        console.warn(`🔄 Retrying transaction (attempt ${attempt + 1}) after ${delay}ms`);
        await sleep(delay);
        continue;
      }
      
      throw error;
    }
  }
}

/**
 * Check if error is retryable
 */
function isRetryableError(error) {
  const retryableCodes = [
    'ECONNRESET',     // Connection reset
    'ECONNREFUSED',   // Connection refused
    'ETIMEDOUT',      // Connection timeout
    'ENOTFOUND',      // DNS lookup failed
    'EAI_AGAIN',      // DNS temporary failure
    '53300',          // PostgreSQL connection failure
    '08000',          // Connection exception
    '08003',          // Connection does not exist
    '08006',          // Connection failure
    '57P01',          // Admin shutdown
    '57P02',          // Crash shutdown
    '57P03'           // Cannot connect now
  ];
  
  return retryableCodes.includes(error.code) || 
         error.message?.includes('connection') ||
         error.message?.includes('timeout');
}

/**
 * Test database connectivity
 */
async function testConnection() {
  try {
    const result = await query('SELECT NOW() as current_time, version() as pg_version');
    console.log('✅ Database connection test successful:', {
      time: result.rows[0].current_time,
      version: result.rows[0].pg_version.split(' ')[0]
    });
    return true;
  } catch (error) {
    console.error('❌ Database connection test failed:', error.message);
    throw error;
  }
}

/**
 * Run database migrations
 */
async function runMigrations() {
  const sqlPath = path.resolve(__dirname, '../../../database/init.sql');
  
  if (!fs.existsSync(sqlPath)) {
    console.warn('⚠️  Migration file not found at:', sqlPath);
    return;
  }
  
  try {
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await query(sql);
    console.log('✅ Database migrations applied successfully');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    throw error;
  }
}

/**
 * Get connection pool statistics
 */
function getPoolStats() {
  const pool = getPool();
  const uptime = Date.now() - connectionStats.startTime;
  
  return {
    // Pool stats
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
    activeQueries,
    queuedQueries: queryWaitQueue.length,
    
    // Query stats
    totalQueries: connectionStats.totalQueries,
    failedQueries: connectionStats.failedQueries,
    retryAttempts: connectionStats.retryAttempts,
    connectionErrors: connectionStats.connectionErrors,
    
    // Performance stats
    successRate: connectionStats.totalQueries > 0 ? 
      ((connectionStats.totalQueries - connectionStats.failedQueries) / connectionStats.totalQueries * 100).toFixed(2) + '%' : '100%',
    queriesPerSecond: uptime > 0 ? (connectionStats.totalQueries / (uptime / 1000)).toFixed(2) : '0',
    uptime: Math.floor(uptime / 1000) + 's',
    
    // Last error
    lastError: connectionStats.lastError
  };
}

/**
 * Log connection statistics
 */
function logConnectionStats() {
  const stats = getPoolStats();
  console.log('📊 Database Pool Statistics:', stats);
}

/**
 * Graceful shutdown
 */
async function shutdown() {
  if (poolInstance) {
    console.log('🔄 Shutting down database pool...');
    
    // Clear any pending debounced queries
    for (const [key, { timeout, reject }] of queryQueue.entries()) {
      clearTimeout(timeout);
      reject(new Error('Database shutting down'));
    }
    queryQueue.clear();
    
    try {
      await poolInstance.end();
      console.log('✅ Database pool closed gracefully');
    } catch (error) {
      console.error('⚠️  Error closing database pool:', error.message);
    }
    
    poolInstance = null;
  }
}

/**
 * Utility function for delays
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Export the enhanced database interface
module.exports = {
  query,
  getClient,
  debouncedQuery,
  transaction,
  testConnection,
  runMigrations,
  getPoolStats,
  logConnectionStats,
  shutdown
};

// Graceful shutdown handling
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('beforeExit', shutdown);
