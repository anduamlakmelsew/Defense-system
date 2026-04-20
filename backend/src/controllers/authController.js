'use strict';

const db = require('../config/db');
const { hashPassword, createToken } = require('../middlewares/auth');

// ── POST /api/auth/login ──────────────────────────────────────────────────────
async function login(req, res) {
  try {
    console.log('🔐 Login endpoint hit');
    console.log('🔐 Request body:', req.body);
    
    const { username, password } = req.body;
    if (!username || !password) {
      console.log('❌ Missing username or password');
      return res.status(400).json({ error: 'Username and password required' });
    }

    console.log(`🔐 Login attempt for user: ${username}`);
    
    // Try database approach first
    try {
      console.log('🔍 Attempting database connection...');
      const { rows } = await db.query(
        `SELECT id, username, role, password_hash FROM users WHERE username = $1`,
        [username]
      );
      
      console.log(`🔍 Database query result: ${rows.length} rows`);
      
      if (rows.length > 0) {
        const dbUser = rows[0];
        const inputHash = hashPassword(password);
        
        console.log(`🔍 Database user found: ${username}`);
        console.log(`🔍 Stored hash: ${dbUser.password_hash}`);
        console.log(`🔍 Input hash:  ${inputHash}`);
        console.log(`🔍 Hash match:  ${dbUser.password_hash === inputHash}`);
        
        if (dbUser.password_hash === inputHash) {
          try {
            await db.query(`UPDATE users SET last_login = NOW() WHERE id = $1`, [dbUser.id]);
          } catch (updateErr) {
            console.log(`⚠️  Could not update last_login: ${updateErr.message}`);
          }
          
          const token = createToken(dbUser);
          console.log(`✅ Database login successful for user: ${username}`);
          return res.json({ token, role: dbUser.role, username: dbUser.username });
        } else {
          console.log(`❌ Password mismatch for database user: ${username}`);
          return res.status(401).json({ error: 'Invalid credentials' });
        }
      } else {
        console.log(`🔍 No database user found: ${username}, trying hardcoded fallback`);
      }
    } catch (dbErr) {
      console.log(`⚠️  Database error, using hardcoded auth: ${dbErr.message}`);
    }

    // Fallback to hardcoded users if database is unavailable or user not found
    console.log('🔍 Using hardcoded user fallback');
    const hardcodedUsers = {
      'admin': { id: 1, username: 'admin', role: 'admin', password: 'admin123' },
      'analyst': { id: 2, username: 'analyst', role: 'analyst', password: 'analyst123' }
    };
    
    const user = hardcodedUsers[username];
    console.log(`🔍 Hardcoded user found: ${!!user}`);
    
    if (!user) {
      console.log(`❌ User not found: ${username}`);
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    if (user.password !== password) {
      console.log(`❌ Password mismatch for hardcoded user: ${username}`);
      console.log(`🔍 Expected: ${user.password}, Got: ${password}`);
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    console.log(`✅ Hardcoded login successful for user: ${username}`);
    const token = createToken(user);
    console.log(`🔍 Generated token: ${token.substring(0, 50)}...`);
    
    const response = { token, role: user.role, username: user.username };
    console.log(`🔍 Sending response:`, response);
    
    res.json(response);
    
  } catch (err) {
    console.error('❌ Login error:', err.message);
    console.error('❌ Stack trace:', err.stack);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
function me(req, res) {
  res.json({ username: req.user.username, role: req.user.role });
}

// ── GET /api/auth/users  (admin only) ─────────────────────────────────────────
async function listUsers(req, res) {
  try {
    const { rows } = await db.query(
      `SELECT id, username, role, created_at, last_login FROM users ORDER BY id`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── POST /api/auth/users  (admin only) ────────────────────────────────────────
async function createUser(req, res) {
  try {
    const { username, password, role = 'analyst' } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'username and password required' });
    if (!['admin', 'analyst'].includes(role)) return res.status(400).json({ error: 'Invalid role' });

    const hash = hashPassword(password);
    const { rows } = await db.query(
      `INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3) RETURNING id, username, role`,
      [username, hash, role]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username already exists' });
    res.status(500).json({ error: err.message });
  }
}

// ── DELETE /api/auth/users/:id  (admin only) ──────────────────────────────────
async function deleteUser(req, res) {
  try {
    const { id } = req.params;
    if (parseInt(id) === req.user.sub) return res.status(400).json({ error: 'Cannot delete yourself' });
    await db.query(`DELETE FROM users WHERE id = $1`, [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/auth/health ─────────────────────────────────────────────────────
async function authHealth(req, res) {
  try {
    const dbStatus = { connected: false, users: 0 };
    
    try {
      const { rows } = await db.query('SELECT COUNT(*) FROM users');
      dbStatus.connected = true;
      dbStatus.users = parseInt(rows[0].count, 10);
    } catch (dbErr) {
      dbStatus.error = dbErr.message;
    }
    
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: dbStatus,
      hardcoded_users: ['admin', 'analyst'],
      jwt_secret_set: !!process.env.JWT_SECRET
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

module.exports = { login, me, listUsers, createUser, deleteUser, authHealth };
