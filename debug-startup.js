#!/usr/bin/env node

require('dotenv').config({ path: './backend/.env' });

const { testConnection, runMigrations } = require('./backend/src/config/db');
const { hashPassword } = require('./backend/src/middlewares/auth');

async function debugStartup() {
  console.log('🔍 Debug Startup Check');
  console.log('='.repeat(50));
  
  // Check environment variables
  console.log('\n📋 Environment Variables:');
  console.log(`DB_HOST: ${process.env.DB_HOST || 'localhost'}`);
  console.log(`DB_PORT: ${process.env.DB_PORT || '5432'}`);
  console.log(`DB_NAME: ${process.env.DB_NAME || 'blueteam'}`);
  console.log(`DB_USER: ${process.env.DB_USER || 'blueteam'}`);
  console.log(`DB_PASS: ${process.env.DB_PASS ? '***' : 'NOT SET'}`);
  console.log(`JWT_SECRET: ${process.env.JWT_SECRET ? '***' : 'NOT SET (using default)'}`);
  
  // Test database connection
  console.log('\n🔌 Testing Database Connection:');
  try {
    await testConnection();
    console.log('✅ Database connection successful');
    
    // Run migrations
    console.log('\n📦 Running Migrations:');
    await runMigrations();
    console.log('✅ Migrations completed');
    
    // Test password hashing
    console.log('\n🔐 Testing Password Hashing:');
    const testPassword = 'admin123';
    const hash = hashPassword(testPassword);
    console.log(`Password: ${testPassword}`);
    console.log(`Hash: ${hash}`);
    
    // Test database user creation
    console.log('\n👤 Testing User Creation:');
    const db = require('./backend/src/config/db');
    
    const adminHash = hashPassword('admin123');
    const analystHash = hashPassword('analyst123');
    
    await db.query(`
      INSERT INTO users (username, password_hash, role) VALUES
        ('admin',   $1, 'admin'),
        ('analyst', $2, 'analyst')
      ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash
    `, [adminHash, analystHash]);
    
    console.log('✅ Users created/updated successfully');
    
    // Verify users exist
    const { rows } = await db.query('SELECT username, role FROM users ORDER BY username');
    console.log('📋 Users in database:', rows);
    
    console.log('\n🎉 All checks passed! The system should work correctly.');
    
  } catch (error) {
    console.error('\n❌ Error during startup check:');
    console.error(error.message);
    console.error('\n💡 Possible solutions:');
    console.error('1. Make sure PostgreSQL is running');
    console.error('2. Check database credentials in backend/.env');
    console.error('3. Ensure database and user exist');
    console.error('4. Run: createdb blueteam_siem');
    process.exit(1);
  }
}

debugStartup();