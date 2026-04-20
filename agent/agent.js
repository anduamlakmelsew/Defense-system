require('dotenv').config();
const fs = require('fs');
const readline = require('readline');
const axios = require('axios');

const BACKEND_URL = process.env.BACKEND_URL || 'http://backend:4000';
const AGENT_ID = process.env.AGENT_ID || `agent-${require('os').hostname()}`;
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || '5000');

// Log sources to monitor
const LOG_SOURCES = [
  { path: process.env.AUTH_LOG || '/var/log/auth.log', source: 'auth' },
  { path: process.env.WEB_LOG || '/var/log/nginx/access.log', source: 'web' },
  { path: process.env.SYS_LOG || '/var/log/syslog', source: 'system' },
];

// Track file positions to only read new lines
const filePositions = {};

async function sendLogs(source, logs) {
  if (!logs.length) return;
  try {
    await axios.post(`${BACKEND_URL}/api/logs/batch`, {
      agent_id: AGENT_ID,
      source,
      logs,
    }, { timeout: 10000 });
    console.log(`[${AGENT_ID}] Sent ${logs.length} ${source} logs`);
  } catch (err) {
    console.error(`[${AGENT_ID}] Failed to send logs:`, err.message);
  }
}

async function readNewLines(filePath, source) {
  if (!fs.existsSync(filePath)) return;

  const stat = fs.statSync(filePath);
  const lastPos = filePositions[filePath] || 0;

  // File was rotated
  if (stat.size < lastPos) {
    filePositions[filePath] = 0;
  }

  if (stat.size === lastPos) return;

  const stream = fs.createReadStream(filePath, {
    start: filePositions[filePath] || 0,
    encoding: 'utf8',
  });

  const rl = readline.createInterface({ input: stream });
  const lines = [];

  await new Promise((resolve) => {
    rl.on('line', (line) => {
      if (line.trim()) lines.push(line);
    });
    rl.on('close', resolve);
  });

  filePositions[filePath] = stat.size;

  if (lines.length > 0) {
    await sendLogs(source, lines);
  }
}

async function poll() {
  for (const { path, source } of LOG_SOURCES) {
    await readNewLines(path, source);
  }
}

async function waitForBackend() {
  console.log(`[${AGENT_ID}] Waiting for backend at ${BACKEND_URL}...`);
  while (true) {
    try {
      await axios.get(`${BACKEND_URL}/health`, { timeout: 3000 });
      console.log(`[${AGENT_ID}] Backend is ready`);
      return;
    } catch {
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

async function main() {
  console.log(`🤖 Agent starting: ${AGENT_ID}`);
  await waitForBackend();

  // Initialize file positions
  for (const { path } of LOG_SOURCES) {
    if (fs.existsSync(path)) {
      filePositions[path] = fs.statSync(path).size;
    }
  }

  console.log(`[${AGENT_ID}] Monitoring logs every ${POLL_INTERVAL}ms`);
  setInterval(poll, POLL_INTERVAL);
}

main().catch(console.error);
