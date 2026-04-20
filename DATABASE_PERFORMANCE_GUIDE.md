# 🗄️ Database Performance Guide

Comprehensive guide for the enhanced PostgreSQL connection pool, performance optimization, and troubleshooting.

## Overview

The enhanced database system provides:
- **Singleton connection pool** with optimized configuration
- **Retry logic** for failed operations (up to 2 retries)
- **Connection monitoring** and health checks
- **Query debouncing** for high-frequency operations
- **Batch processing** for alert persistence
- **Performance metrics** and statistics tracking

## Connection Pool Configuration

### Optimized Settings

```javascript
const DB_CONFIG = {
  max: 10,                        // Maximum pool size
  idleTimeoutMillis: 30000,       // Close idle clients after 30s
  connectionTimeoutMillis: 2000,  // Fail fast if DB unreachable
  allowExitOnIdle: true,          // Allow process to exit when pool is idle
  maxUses: 7500,                  // Retire connections after 7500 uses
  statement_timeout: 30000,       // 30 second query timeout
  query_timeout: 30000,           // 30 second query timeout
  application_name: 'blueteam_soc'
};
```

### Pool Size Recommendations

| Environment | Max Connections | Reasoning |
|-------------|----------------|-----------|
| **Development** | 5-10 | Low concurrent load, fast iteration |
| **Testing** | 10-15 | Moderate load, parallel test execution |
| **Production** | 10-20 | High load, multiple concurrent users |
| **High Traffic** | 20-50 | Very high load, scale based on CPU cores |

### Timeout Configuration

| Setting | Value | Purpose |
|---------|-------|---------|
| `connectionTimeoutMillis` | 2000ms | Fast failure detection |
| `idleTimeoutMillis` | 30000ms | Resource cleanup |
| `statement_timeout` | 30000ms | Prevent runaway queries |
| `query_timeout` | 30000ms | Application-level timeout |

## Retry Logic

### Automatic Retry Configuration

```javascript
const RETRY_CONFIG = {
  maxRetries: 2,                  // Maximum retry attempts
  retryDelay: 1000,               // Base delay (1 second)
  retryMultiplier: 2              // Exponential backoff
};
```

### Retryable Error Conditions

The system automatically retries on these error types:
- **Connection errors**: `ECONNRESET`, `ECONNREFUSED`, `ETIMEDOUT`
- **DNS failures**: `ENOTFOUND`, `EAI_AGAIN`
- **PostgreSQL connection issues**: `53300`, `08000`, `08003`, `08006`
- **Server shutdowns**: `57P01`, `57P02`, `57P03`

### Retry Strategy

```
Attempt 1: Immediate execution
Attempt 2: Wait 1 second, retry
Attempt 3: Wait 2 seconds, retry
Final: Throw error if all attempts fail
```

## Performance Features

### 1. Query Debouncing

**Purpose**: Prevent database flooding from high-frequency operations

**Implementation**:
```javascript
// Debounce similar queries within 100ms window
await db.debouncedQuery('log-insert-agent1', sql, params, 100);
```

**Use Cases**:
- Log ingestion from busy agents
- Frequent alert updates
- Real-time statistics updates

### 2. Batch Processing

**Alert Persistence Batching**:
```javascript
const BATCH_SIZE = 10;          // Process 10 alerts at once
const BATCH_TIMEOUT = 1000;     // Or after 1 second
```

**Benefits**:
- Reduced database round trips
- Improved throughput for high-volume alerts
- Transaction safety for related operations

### 3. Connection Monitoring

**Real-time Statistics**:
```javascript
const stats = db.getPoolStats();
console.log({
  totalCount: stats.totalCount,     // Total connections
  idleCount: stats.idleCount,       // Available connections
  waitingCount: stats.waitingCount, // Queued requests
  successRate: stats.successRate,   // Query success percentage
  queriesPerSecond: stats.queriesPerSecond
});
```

## Health Monitoring

### Health Check Endpoints

| Endpoint | Purpose | Response |
|----------|---------|----------|
| `GET /api/health/db` | Basic connectivity test | Connection status, response time |
| `GET /api/health/db/stats` | Detailed statistics | Pool stats, table metrics |
| `POST /api/health/db/log-stats` | Force log statistics | Trigger manual logging |

### Example Health Response

```json
{
  "status": "healthy",
  "database": {
    "connected": true,
    "responseTime": "15ms",
    "totalCount": 3,
    "idleCount": 2,
    "waitingCount": 0,
    "totalQueries": 1247,
    "failedQueries": 2,
    "successRate": "99.84%",
    "queriesPerSecond": "12.45",
    "uptime": "3600s"
  },
  "timestamp": "2024-12-25T10:30:45.123Z"
}
```

## Usage Patterns

### 1. Simple Queries

```javascript
// Direct query execution with automatic retry
const result = await db.query('SELECT * FROM alerts WHERE id = $1', [alertId]);
```

### 2. Transactions

```javascript
// Transaction with automatic retry and rollback
const result = await db.transaction(async (client) => {
  await client.query('INSERT INTO alerts (...) VALUES (...)', params);
  await client.query('UPDATE agent_activity SET ...', params);
  return { success: true };
});
```

### 3. Client Management

```javascript
// Manual client management (ensure release!)
const client = await db.getClient();
try {
  await client.query('BEGIN');
  // ... multiple operations
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release(); // Always release!
}
```

### 4. High-Frequency Operations

```javascript
// Use debouncing for frequent operations
await db.debouncedQuery(
  `stats-update-${agentId}`,     // Unique key
  'UPDATE agent_activity SET last_seen = NOW() WHERE agent_id = $1',
  [agentId],
  500                            // 500ms debounce
);
```

## Performance Optimization

### 1. Query Optimization

**Use Prepared Statements**:
```javascript
// Good: Parameterized query
await db.query('SELECT * FROM alerts WHERE agent_id = $1', [agentId]);

// Bad: String concatenation
await db.query(`SELECT * FROM alerts WHERE agent_id = '${agentId}'`);
```

**Optimize WHERE Clauses**:
```javascript
// Good: Use indexes
WHERE timestamp >= $1 AND timestamp <= $2

// Bad: Function calls prevent index usage
WHERE DATE(timestamp) = $1
```

**Limit Result Sets**:
```javascript
// Always use LIMIT for large tables
SELECT * FROM logs ORDER BY timestamp DESC LIMIT 100
```

### 2. Connection Pool Tuning

**Monitor Pool Utilization**:
```javascript
const stats = db.getPoolStats();
if (stats.waitingCount > 0) {
  console.warn('Connection pool under pressure');
  // Consider increasing max connections
}
```

**Adjust Based on Load**:
```javascript
// High CPU environment
max: Math.min(20, os.cpus().length * 2)

// High I/O environment  
max: Math.min(50, os.cpus().length * 4)
```

### 3. Memory Management

**Monitor Memory Usage**:
```javascript
// Log memory stats periodically
setInterval(() => {
  const usage = process.memoryUsage();
  console.log('Memory:', {
    rss: Math.round(usage.rss / 1024 / 1024) + 'MB',
    heapUsed: Math.round(usage.heapUsed / 1024 / 1024) + 'MB'
  });
}, 60000);
```

## Troubleshooting

### 1. Connection Issues

**Symptoms**:
- `ECONNREFUSED` errors
- `connection timeout` errors
- High `waitingCount` in pool stats

**Solutions**:
```javascript
// Check database connectivity
await db.testConnection();

// Verify configuration
console.log('DB Config:', {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME
});

// Check pool status
const stats = db.getPoolStats();
console.log('Pool stats:', stats);
```

### 2. Performance Issues

**Symptoms**:
- Slow query response times
- High CPU usage
- Memory leaks

**Diagnostics**:
```javascript
// Enable query logging
process.env.NODE_ENV = 'development';

// Monitor slow queries
const startTime = Date.now();
const result = await db.query(sql, params);
const duration = Date.now() - startTime;
if (duration > 1000) {
  console.warn(`Slow query: ${duration}ms`);
}
```

**Solutions**:
- Add database indexes for frequent queries
- Optimize query structure
- Increase connection pool size
- Use query debouncing for high-frequency operations

### 3. Memory Leaks

**Common Causes**:
- Unreleased database clients
- Growing query queues
- Unbounded retry attempts

**Prevention**:
```javascript
// Always use try/finally for client release
const client = await db.getClient();
try {
  // ... operations
} finally {
  client.release();
}

// Monitor queue sizes
if (queryQueue.size > 1000) {
  console.warn('Query queue growing large');
}
```

### 4. Error Handling

**Proper Error Handling**:
```javascript
try {
  const result = await db.query(sql, params);
  return result.rows;
} catch (error) {
  // Log error with context
  console.error('Database error:', {
    message: error.message,
    code: error.code,
    query: sql.substring(0, 100),
    stack: error.stack
  });
  
  // Re-throw for upstream handling
  throw error;
}
```

## Monitoring and Alerting

### 1. Key Metrics to Monitor

| Metric | Threshold | Action |
|--------|-----------|--------|
| **Success Rate** | < 95% | Investigate connection issues |
| **Response Time** | > 1000ms | Check query performance |
| **Pool Utilization** | > 80% | Consider scaling |
| **Waiting Connections** | > 5 | Increase pool size |
| **Failed Queries** | > 10/min | Check error logs |

### 2. Automated Monitoring

```javascript
// Health check monitoring
setInterval(async () => {
  try {
    const stats = db.getPoolStats();
    
    if (parseFloat(stats.successRate) < 95) {
      console.error('🚨 Database success rate below 95%');
    }
    
    if (stats.waitingCount > 5) {
      console.warn('⚠️  High connection wait queue');
    }
    
  } catch (error) {
    console.error('❌ Health check failed:', error.message);
  }
}, 30000); // Every 30 seconds
```

### 3. Logging Configuration

```javascript
// Production logging
if (process.env.NODE_ENV === 'production') {
  // Log only errors and warnings
  console.log = () => {};
} else {
  // Development: log all database operations
  db.logConnectionStats();
}
```

## Best Practices

### 1. Connection Management

- **Always use the singleton pool** - don't create multiple Pool instances
- **Release clients promptly** - use try/finally blocks
- **Monitor pool statistics** - watch for resource leaks
- **Use transactions appropriately** - for related operations only

### 2. Query Optimization

- **Use parameterized queries** - prevent SQL injection and improve performance
- **Implement proper indexing** - for frequently queried columns
- **Limit result sets** - use LIMIT and OFFSET for pagination
- **Avoid N+1 queries** - use JOINs or batch operations

### 3. Error Handling

- **Implement retry logic** - for transient failures
- **Log errors with context** - include query and parameters
- **Use appropriate timeouts** - prevent hanging operations
- **Handle connection failures gracefully** - degrade functionality if needed

### 4. Performance Monitoring

- **Track key metrics** - success rate, response time, throughput
- **Set up alerting** - for performance degradation
- **Regular performance reviews** - optimize based on usage patterns
- **Load testing** - validate performance under expected load

## Testing

### 1. Connection Testing

```bash
# Run database connection tests
node test-db-connection.js

# Test health endpoints
curl http://localhost:4000/api/health/db
curl http://localhost:4000/api/health/db/stats
```

### 2. Load Testing

```javascript
// Concurrent query test
const promises = [];
for (let i = 0; i < 100; i++) {
  promises.push(db.query('SELECT $1::int as id', [i]));
}
const results = await Promise.all(promises);
```

### 3. Failure Testing

```javascript
// Test retry logic by temporarily stopping database
// Verify graceful degradation and recovery
```

---

## Support and Maintenance

### Regular Tasks

1. **Monitor pool statistics** daily
2. **Review slow query logs** weekly  
3. **Check connection health** continuously
4. **Update connection limits** based on load
5. **Optimize queries** based on performance data

### Scaling Considerations

- **Vertical scaling**: Increase CPU/memory for database server
- **Connection tuning**: Adjust pool size based on concurrent load
- **Query optimization**: Add indexes, optimize slow queries
- **Read replicas**: For read-heavy workloads
- **Connection pooling**: Use external poolers like PgBouncer for very high load