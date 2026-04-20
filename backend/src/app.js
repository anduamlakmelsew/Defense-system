'use strict';

const express = require('express');
const cors    = require('cors');

const logsRouter       = require('./routes/logs');
const alertsRouter     = require('./routes/alerts');
const incidentsRouter  = require('./routes/incidents');
const blockedIpsRouter = require('./routes/blockedIps');
const statsRouter      = require('./routes/stats');
const agentsRouter     = require('./routes/agents');
const campaignsRouter  = require('./routes/campaigns');
const authRouter       = require('./routes/auth');
const responseRouter   = require('./routes/response');
const mlRouter         = require('./routes/ml');
const exportRouter     = require('./routes/export');
const healthRouter     = require('./routes/health');

const app = express();

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '5mb' }));

app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

app.use('/api/auth',        authRouter);
app.use('/api/logs',        logsRouter);
app.use('/api/alerts',      alertsRouter);
app.use('/api/incidents',   incidentsRouter);
app.use('/api/blocked-ips', blockedIpsRouter);
app.use('/api/stats',       statsRouter);
app.use('/api/agents',      agentsRouter);
app.use('/api/campaigns',   campaignsRouter);
app.use('/api/response',    responseRouter);
app.use('/api/ml',          mlRouter);
app.use('/api/export',      exportRouter);
app.use('/api/health',      healthRouter);

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ error: err.message });
});

module.exports = app;
