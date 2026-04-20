/**
 * setupDb.js — creates the blueteam database if it doesn't exist.
 * Run once: node backend/scripts/setupDb.js
 */
'use strict';

const { Client } = require('pg');

async function setup() {
  const client = new Client({
    host:     '/var/run/postgresql',
    port:     5432,
    database: 'postgres',
    user:     process.env.DB_USER || process.env.USER || 'andu',
    password: '',
  });

  try {
    await client.connect();
    console.log('✅ Connected to PostgreSQL');

    const dbExists = await client.query(
      `SELECT 1 FROM pg_database WHERE datname = 'blueteam'`
    );
    if (dbExists.rows.length === 0) {
      await client.query(`CREATE DATABASE blueteam`);
      console.log('✅ Created database: blueteam');
    } else {
      console.log('✅ Database blueteam already exists');
    }

    console.log('\n🎉 Setup complete! Now run: node backend/server.js');
  } catch (err) {
    console.error('❌ Setup failed:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

setup();
