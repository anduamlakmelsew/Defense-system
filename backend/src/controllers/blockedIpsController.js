const db = require('../config/db');
const { blockIp } = require('../services/response/responseService');

async function getBlockedIps(req, res) {
  try {
    const result = await db.query(
      `SELECT * FROM blocked_ips WHERE active = TRUE ORDER BY blocked_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function addBlockedIp(req, res) {
  try {
    const { ip_address, reason } = req.body;
    if (!ip_address || !reason) return res.status(400).json({ error: 'ip_address and reason required' });
    await blockIp(ip_address, reason);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function unblockIp(req, res) {
  try {
    const { id } = req.params;
    await db.query(`UPDATE blocked_ips SET active = FALSE WHERE id = $1`, [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getBlockedIps, addBlockedIp, unblockIp };
