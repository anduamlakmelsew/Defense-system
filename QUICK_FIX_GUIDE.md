# Quick Fix Guide - PostgreSQL Performance Issues

## 🚀 Apply Fixes in 3 Steps

### Step 1: Apply Database Migration
```bash
node backend/scripts/applyMigration.js
```

**What it does:**
- Adds missing `agent_id` column to incidents table
- Creates 12 performance indexes
- Validates schema integrity

**Expected output:**
```
✅ Database connection successful
✅ Incidents table schema updated
✅ Indexes created
✅ All required columns present
✅ Migration completed successfully!
```

### Step 2: Restart Backend
```bash
# If using Docker
docker-compose restart backend

# If running locally
cd backend
npm install
node server.js
```

### Step 3: Verify Performance
```bash
node test-db-performance.js
```

**Expected results:**
- Connection: < 100ms
- Simple queries: < 50ms
- Complex queries: < 200ms
- 10 concurrent queries: < 500ms
- Success rate: > 99%

---

## 🔍 What Was Fixed

### 1. Connection Pool (db.js)
- ✅ Singleton pool instance
- ✅ Max 10 connections
- ✅ 2s connection timeout
- ✅ 10s query timeout (reduced from 30s)
- ✅ Query concurrency limiter (max 5 parallel)

### 2. Campaign Updates (campaignCorrelator.js)
- ✅ Debounced persists (2s delay)
- ✅ Batched alert linking (20/batch)
- ✅ Reduced response engine calls (every 5th alert)
- ✅ Immediate persist only for new/closed campaigns

### 3. Alert Processing (alertEmitter.js)
- ✅ Batch inserts (10 alerts/batch)
- ✅ Transaction-based processing
- ✅ 1s batch timeout
- ✅ Graceful shutdown handling

### 4. Risk Scoring (riskScorer.js)
- ✅ Combined queries (1-2 instead of 5-10)
- ✅ Simplified anomaly detection
- ✅ Removed expensive lookups
- ✅ Optimized geo-risk calculation

### 5. Response Engine (incidentResponseEngine.js)
- ✅ Batch IP blocking
- ✅ Fixed incident creation schema
- ✅ Better error handling

### 6. Database Schema (init.sql)
- ✅ Added missing columns to incidents
- ✅ Created 12 new indexes
- ✅ Safe migration (idempotent)

---

## 📊 Performance Improvements

| Operation | Before | After |
|-----------|--------|-------|
| Campaign updates | Every alert | Every 2s |
| Alert persistence | Individual | Batched (10x) |
| Alert linking | Individual | Batched (20x) |
| Concurrent queries | Unlimited | Max 5 |
| Query timeout | 30s | 10s |
| Risk scoring queries | 5-10 | 1-2 |

---

## 🐛 Troubleshooting

### Still seeing timeout errors?
```bash
# Check PostgreSQL is running
docker-compose ps

# Check connection string
cat backend/.env | grep DB_

# View pool statistics
docker-compose logs backend | grep "Pool Statistics"
```

### Queries still slow?
```bash
# Run ANALYZE on tables
docker-compose exec postgres psql -U blueteam -d blueteam -c "ANALYZE alerts, campaigns, incidents;"

# Check for missing indexes
node backend/scripts/applyMigration.js
```

### Migration fails?
```bash
# Check PostgreSQL logs
docker-compose logs postgres

# Verify database is accessible
docker-compose exec postgres psql -U blueteam -d blueteam -c "SELECT version();"

# Check for existing connections
docker-compose exec postgres psql -U blueteam -d blueteam -c "SELECT count(*) FROM pg_stat_activity;"
```

---

## 📈 Monitoring

### Check Pool Statistics
Look for these in backend logs:
```
📊 Database Pool Statistics: {
  totalCount: 3,
  idleCount: 2,
  waitingCount: 0,    ← Should be 0
  activeQueries: 1,   ← Should be < 5
  successRate: "99.87%"  ← Should be > 99%
}
```

### Check Batch Processing
Look for these in backend logs:
```
✅ Persisted batch of 10 alerts
✅ Batched 20 alert links
```

### Check Slow Queries
Look for these warnings:
```
🐌 Slow query (1234ms): SELECT ...
```

---

## ✅ Success Indicators

After applying fixes, you should see:

1. ✅ No "timeout exceeded" errors
2. ✅ Query times < 1000ms (most < 500ms)
3. ✅ Pool `waitingCount` = 0
4. ✅ Success rate > 99%
5. ✅ Batch processing logs
6. ✅ No schema errors
7. ✅ Campaigns updating in real-time
8. ✅ Alerts processing without lag

---

## 🔧 Configuration Reference

### Environment Variables (.env)
```bash
DB_HOST=localhost
DB_PORT=5432
DB_NAME=blueteam
DB_USER=blueteam
DB_PASSWORD=blueteam123

# Optional tuning
CAMPAIGN_WINDOW_MIN=10      # Correlation window
CAMPAIGN_CLOSE_MIN=15       # Auto-close timeout
```

### Pool Configuration (db.js)
```javascript
max: 10                        // Max connections
idleTimeoutMillis: 30000       // 30s idle timeout
connectionTimeoutMillis: 2000  // 2s connection timeout
statement_timeout: 10000       // 10s query timeout
```

### Batch Configuration
```javascript
BATCH_SIZE: 10                 // Alert batch size
BATCH_TIMEOUT: 1000            // 1s batch timeout
PERSIST_DEBOUNCE_MS: 2000      // 2s campaign debounce
ALERT_LINK_BATCH_SIZE: 20      // Alert link batch
MAX_CONCURRENT_QUERIES: 5      // Max parallel queries
```

---

## 📞 Need Help?

1. Check logs: `docker-compose logs -f backend`
2. Run tests: `node test-db-performance.js`
3. Check pool stats: Look for "Database Pool Statistics" in logs
4. Verify schema: `node backend/scripts/applyMigration.js`
5. Review full documentation: `DATABASE_FIXES_SUMMARY.md`
