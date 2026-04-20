const router = require('express').Router();
const db = require('../config/db');

/**
 * Database and system health check endpoint
 */
router.get('/db', async (req, res) => {
  try {
    const startTime = Date.now();
    
    // Test basic connectivity
    await db.query('SELECT 1 as test');
    
    const responseTime = Date.now() - startTime;
    const poolStats = db.getPoolStats();
    
    res.json({
      status: 'healthy',
      database: {
        connected: true,
        responseTime: `${responseTime}ms`,
        ...poolStats
      },
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      database: {
        connected: false,
        error: error.message,
        code: error.code
      },
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * Detailed database statistics
 */
router.get('/db/stats', async (req, res) => {
  try {
    const poolStats = db.getPoolStats();
    
    // Get additional database metrics
    const dbMetrics = await db.query(`
      SELECT 
        (SELECT count(*) FROM alerts) as total_alerts,
        (SELECT count(*) FROM agent_activity) as total_agents,
        (SELECT count(*) FROM logs) as total_logs,
        (SELECT count(*) FROM campaigns) as total_campaigns
    `);
    
    const tableStats = await db.query(`
      SELECT 
        schemaname,
        tablename,
        n_tup_ins as inserts,
        n_tup_upd as updates,
        n_tup_del as deletes,
        n_live_tup as live_tuples,
        n_dead_tup as dead_tuples
      FROM pg_stat_user_tables 
      ORDER BY n_tup_ins DESC
    `);
    
    res.json({
      pool: poolStats,
      database: dbMetrics.rows[0],
      tables: tableStats.rows,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    res.status(500).json({
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * Force log database statistics
 */
router.post('/db/log-stats', (req, res) => {
  try {
    db.logConnectionStats();
    res.json({ 
      message: 'Database statistics logged',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

module.exports = router;