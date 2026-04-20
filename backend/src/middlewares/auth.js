'use strict';

/**
 * auth.js — RBAC middleware using HMAC-signed tokens (no external JWT library)
 *
 * Token format:  base64(header).base64(payload).HMAC-SHA256-hex
 * Roles:         'admin' | 'analyst'
 */

const crypto = require('crypto');

const SECRET = process.env.JWT_SECRET || 'blueteam-secret-change-in-production';
const TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

// ── Base64 helpers (compatible with all Node 14+) ─────────────────────────────

function b64Encode(str) {
  return Buffer.from(str).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64Decode(str) {
  // Restore standard base64 padding
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4;
  const padded2 = pad ? padded + '='.repeat(4 - pad) : padded;
  return Buffer.from(padded2, 'base64').toString('utf8');
}

// ── Token helpers ─────────────────────────────────────────────────────────────

function sign(payload) {
  const header = b64Encode(JSON.stringify({ alg: 'HS256' }));
  const body   = b64Encode(JSON.stringify(payload));
  const sig    = crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest('hex');
  return `${header}.${body}.${sig}`;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, sig] = parts;

  // Recompute expected signature
  const expected = crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest('hex');

  // Safe constant-time comparison — buffers must be same length
  try {
    const sigBuf = Buffer.from(sig,      'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  } catch {
    return null;
  }

  // Decode payload
  try {
    const payload = JSON.parse(b64Decode(body));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function hashPassword(password) {
  return crypto.createHmac('sha256', SECRET).update(password).digest('hex');
}

function createToken(user) {
  return sign({
    sub:      user.id,
    username: user.username,
    role:     user.role,
    exp:      Date.now() + TTL_MS,
  });
}

// ── Express middleware ────────────────────────────────────────────────────────

function requireAuth(req, res, next) {
  const header  = req.headers.authorization || '';
  const token   = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = verify(token);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });
  req.user = payload;
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// ── Data redaction for analyst role ──────────────────────────────────────────

function redactForRole(data, role) {
  if (role === 'admin') return data;
  if (Array.isArray(data)) return data.map(redactRow);
  return redactRow(data);
}

function redactRow(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  delete out.raw_log;
  if (out.ip_address) out.ip_address = maskIp(out.ip_address);
  if (out.ips)        out.ips        = (out.ips || []).map(maskIp);
  return out;
}

function maskIp(ip) {
  if (!ip) return ip;
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  return ip.replace(/:[^:]+$/, ':****');
}

module.exports = { requireAuth, requireAdmin, redactForRole, hashPassword, createToken, verify };
