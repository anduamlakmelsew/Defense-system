'use strict';

require('dotenv').config();

const http   = require('http');
const app    = require('./src/app');
const { initSocket }                    = require('./src/websocket/socketServer');
const { testConnection, runMigrations } = require('./src/config/db');
const { correlateHistorical }           = require('./src/services/correlation/campaignCorrelator');
const { loadThresholds }                = require('./src/services/response/incidentResponseEngine');
const { scoreAllActive }                = require('./src/services/ml/riskScorer');
const { hashPassword }                  = require('./src/middlewares/auth');
const db                                = require('./src/config/db');

const PORT = parseInt(process.env.PORT || '4000', 10);

const server = http.createServer(app);
initSocket(server);

async function seedDefaultUsers() {
  // Always upsert defaults so a hash mismatch from a previous broken seed gets fixed
  const adminHash = hashPassword('admin123');
  const analystHash = hashPassword('analyst123');
  
  console.log(`🔐 Seeding users with JWT_SECRET: ${process.env.JWT_SECRET || 'NOT SET'}`);
  console.log(`🔐 Admin hash: ${adminHash}`);
  console.log(`🔐 Analyst hash: ${analystHash}`);
  
  await db.query(`
    INSERT INTO users (username, password_hash, role) VALUES
      ('admin',   $1, 'admin'),
      ('analyst', $2, 'analyst')
    ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash
  `, [adminHash, analystHash]);

  console.log('👤 Default users ready: admin/admin123  analyst/analyst123');
}

async function start() {
  try {
    // Try to connect to database, but don't fail if it's not available
    try {
      await testConnection();
      console.log('✅ Database connected');
      await runMigrations();
      await seedDefaultUsers();
      await loadThresholds();
    } catch (dbErr) {
      console.warn('⚠️  Database unavailable, running in fallback mode:', dbErr.message);
      console.log('👤 Using hardcoded users: admin/admin123  analyst/analyst123');
    }

    server.listen(PORT, () => {
      console.log(`🚀 Backend  →  http://localhost:${PORT}`);
      console.log(`   API      →  http://localhost:${PORT}/api`);
      console.log(`   Health   →  http://localhost:${PORT}/health`);
    });

    // Only run these if database is available
    setTimeout(async () => {
      try {
        await correlateHistorical();
        await scoreAllActive();
      } catch (err) {
        console.warn('⚠️  Background tasks skipped (database unavailable)');
      }
    }, 1000);
  } catch (err) {
    console.error('❌ Startup failed:', err.message);
    process.exit(1);
  }
}

start();
