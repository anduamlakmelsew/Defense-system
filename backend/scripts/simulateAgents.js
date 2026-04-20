'use strict';

/**
 * simulateAgents.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Multi-agent concurrent attack simulator.
 *
 * Architecture:
 *   AgentSimulator
 *     └─ randomAttack()          ← agentRegistry.js  (generates log objects)
 *          └─ analyzeLog()       ← local wrapper      (calls detection engine)
 *               └─ emitAlert()   ← alertEmitter.js    (persists to DB + Socket.IO)
 *
 * Each agent runs its own independent setTimeout loop so agents never block
 * each other. The emitAlert() DB write is fire-and-forget (non-blocking) so
 * high alert frequency does not cause back-pressure.
 *
 * ── Quick start ──────────────────────────────────────────────────────────────
 *
 *   # Terminal 1 — start the main backend (DB + Socket.IO on port 4000)
 *   node backend/server.js
 *
 *   # Terminal 2 — start the simulation
 *   node backend/scripts/simulateAgents.js
 *
 *   # With overrides
 *   NUM_AGENTS=10 MIN_INTERVAL=2000 MAX_INTERVAL=6000 node backend/scripts/simulateAgents.js
 *
 * ── Environment variables ─────────────────────────────────────────────────────
 *
 *   NUM_AGENTS    concurrent agents              (default: 5)
 *   MIN_INTERVAL  min ms between attacks/agent   (default: 5000)
 *   MAX_INTERVAL  max ms between attacks/agent   (default: 10000)
 *   RUN_DURATION  total ms, 0 = run forever      (default: 0)
 *   SIM_PORT      HTTP port for this process     (default: 4001)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const { testConnection, runMigrations } = require('../src/config/db');
const { emitAlert }                     = require('../src/utils/alertEmitter');
const { analyze }                       = require('../src/services/detection/detectionEngine');
const { DEFAULT_AGENTS, randomAttack, randInt } = require('../src/utils/agentRegistry');
const { initSimulationSocket, emitSimulationEvent, closeSimulationSocket } = require('./simulationHelper');

// ── Configuration ─────────────────────────────────────────────────────────────

const CONFIG = {
  numAgents:   parseInt(process.env.NUM_AGENTS   || '5',     10),
  minInterval: parseInt(process.env.MIN_INTERVAL || '5000',  10),
  maxInterval: parseInt(process.env.MAX_INTERVAL || '10000', 10),
  runDuration: parseInt(process.env.RUN_DURATION || '0',     10),
};

// ── analyzeLog ────────────────────────────────────────────────────────────────
/**
 * Run a single parsed-log object through the detection engine.
 *
 * The detection engine calls emitAlert() internally for each triggered module.
 * We need agent metadata (hostname, ip, role) to reach emitAlert so it can
 * populate agent_activity correctly.
 *
 * Solution: pass metadata as extra fields on the parsedLog object.
 * Each detection module already passes the full `data` object to emitAlert,
 * so we merge metadata there without touching the engine or modules.
 *
 * @param {object} parsedLog  - output from agentRegistry attack generators
 * @param {object} agent      - { agent_id, hostname, ip_address, role }
 * @returns {object[]}        - array of emitted alert objects
 */
function analyzeLog(parsedLog, agent) {
  // Attach agent metadata directly to the parsedLog so detection modules
  // can forward it to emitAlert via the `data` spread.
  const enriched = {
    ...parsedLog,
    // These fields are picked up by emitAlert → buildAlert
    hostname: agent.hostname,
    agent_ip: agent.ip_address,
    role:     agent.role,
  };
  return analyze(enriched, agent.agent_id);
}

// ── AgentSimulator ────────────────────────────────────────────────────────────

class AgentSimulator {
  /**
   * @param {{ agent_id, ip_address, hostname, role }} agentDef
   * @param {{ minInterval, maxInterval }} config
   */
  constructor(agentDef, config) {
    this.agent    = agentDef;
    this.config   = config;
    this._timer   = null;
    this._running = false;
    this._count   = 0;   // total attack cycles fired
    this._alerts  = 0;   // total alerts generated
  }

  start() {
    if (this._running) return;
    this._running = true;
    console.log(
      `  ▶  [${this.agent.agent_id}]  ` +
      `${this.agent.hostname}  @  ${this.agent.ip_address}  (${this.agent.role})`
    );
    
    // Emit agent started event
    emitSimulationEvent('simulation_agent_started', {
      agent_id: this.agent.agent_id,
      hostname: this.agent.hostname,
      ip_address: this.agent.ip_address,
      role: this.agent.role,
      timestamp: new Date(),
    });
    
    this._scheduleNext();
  }

  stop() {
    this._running = false;
    clearTimeout(this._timer);
    this._timer = null;
    console.log(
      `  ■  [${this.agent.agent_id}]  stopped — ` +
      `${this._count} attacks, ${this._alerts} alerts`
    );
    
    // Emit agent stopped event
    emitSimulationEvent('simulation_agent_stopped', {
      agent_id: this.agent.agent_id,
      attacks: this._count,
      alerts: this._alerts,
      timestamp: new Date(),
    });
  }

  _scheduleNext() {
    if (!this._running) return;
    const delay = randInt(this.config.minInterval, this.config.maxInterval);
    this._timer = setTimeout(() => this._fireAttack(), delay);
  }

  _fireAttack() {
    if (!this._running) return;

    try {
      const { logs, attackType } = randomAttack(this.agent);
      let fired = 0;

      for (const log of logs) {
        const results = analyzeLog(log, this.agent);
        fired += results.length;
      }

      this._count++;
      this._alerts += fired;

      console.log(
        `  ⚡ [${this.agent.agent_id}]  #${this._count}  ` +
        `${attackType.padEnd(22)}  ${logs.length} log(s) → ${fired} alert(s)`
      );
      
      // Emit attack event to frontend
      emitSimulationEvent('attack_event', {
        agent_id: this.agent.agent_id,
        hostname: this.agent.hostname,
        attack_type: attackType,
        log_count: logs.length,
        alert_count: fired,
        attack_number: this._count,
        timestamp: new Date(),
      });
      
      // Emit agent stats update
      emitSimulationEvent('agent_stats_update', {
        agent_id: this.agent.agent_id,
        total_attacks: this._count,
        total_alerts: this._alerts,
        timestamp: new Date(),
      });
    } catch (err) {
      // Isolate — one agent error must never stop others
      console.error(`  ✗  [${this.agent.agent_id}]  error:`, err.message);
      
      // Emit error event
      emitSimulationEvent('simulation_error', {
        agent_id: this.agent.agent_id,
        error: err.message,
        timestamp: new Date(),
      });
    }

    this._scheduleNext();
  }

  get summary() {
    return {
      agent_id: this.agent.agent_id,
      hostname: this.agent.hostname,
      attacks:  this._count,
      alerts:   this._alerts,
      running:  this._running,
    };
  }
}

// ── SimulationController ──────────────────────────────────────────────────────

class SimulationController {
  constructor(agentDefs, config) {
    this._sims      = agentDefs.map(a => new AgentSimulator(a, config));
    this._config    = config;
    this._startedAt = null;
  }

  start() {
    this._startedAt = Date.now();
    console.log('\n🚀 Multi-agent simulation starting');
    console.log(`   Agents:    ${this._sims.length}`);
    console.log(`   Interval:  ${this._config.minInterval}–${this._config.maxInterval} ms per agent`);
    console.log(`   Duration:  ${this._config.runDuration ? this._config.runDuration + ' ms' : '∞  (Ctrl+C to stop)'}`);
    console.log('');
    
    // Emit simulation started event
    emitSimulationEvent('simulation_started', {
      num_agents: this._sims.length,
      min_interval: this._config.minInterval,
      max_interval: this._config.maxInterval,
      run_duration: this._config.runDuration,
      timestamp: new Date(),
    });
    
    this._sims.forEach(s => s.start());
  }

  stop() {
    console.log('\n⏹  Stopping all agents…');
    this._sims.forEach(s => s.stop());
    this._printSummary();
  }

  _printSummary() {
    const elapsed     = ((Date.now() - this._startedAt) / 1000).toFixed(1);
    const totalAttacks = this._sims.reduce((n, s) => n + s._count,  0);
    const totalAlerts  = this._sims.reduce((n, s) => n + s._alerts, 0);

    console.log('\n── Simulation Summary ──────────────────────────────────────');
    console.log(`   Elapsed:        ${elapsed}s`);
    console.log(`   Total attacks:  ${totalAttacks}`);
    console.log(`   Total alerts:   ${totalAlerts}`);
    
    const perAgentStats = this._sims.map(s => {
      const { agent_id, attacks, alerts } = s.summary;
      console.log(`   ${agent_id.padEnd(26)} ${attacks} attacks  /  ${alerts} alerts`);
      return { agent_id, attacks, alerts };
    });
    
    console.log('────────────────────────────────────────────────────────────\n');
    
    // Emit simulation summary to frontend
    emitSimulationEvent('simulation_summary', {
      duration: parseFloat(elapsed),
      total_attacks: totalAttacks,
      total_alerts: totalAlerts,
      per_agent_stats: perAgentStats,
      timestamp: new Date(),
    });
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function main() {
  // ── Build agent list ──────────────────────────────────────────────────────
  const agentDefs = DEFAULT_AGENTS.slice(0, CONFIG.numAgents);

  // Generate extras if NUM_AGENTS > registry size
  for (let i = DEFAULT_AGENTS.length; i < CONFIG.numAgents; i++) {
    const n = String(i + 1).padStart(2, '0');
    agentDefs.push({
      agent_id:   `agent-extra-${n}`,
      ip_address: `10.0.2.${i + 1}`,
      hostname:   `extra-host-${n}`,
      role:       'Generic Host',
    });
  }

  // ── Connect to main backend Socket.IO server ──────────────────────────────
  // The simulation connects to the MAIN backend on port 4000 to emit events
  // This ensures all events go through the same Socket.IO instance that
  // the React dashboard is connected to.
  const backendPort = process.env.PORT || '4000';
  const backendUrl = `http://localhost:${backendPort}`;
  
  console.log(`\n🔌 Simulation will emit events to main backend at ${backendUrl}`);
  console.log('   React dashboard should connect to the same backend server.');
  console.log('   Both processes share the same PostgreSQL database.\n');

  // ── Verify DB + apply migrations ──────────────────────────────────────────
  await testConnection();
  console.log('✅ Database connected');
  await runMigrations();

  // Initialize Socket.IO connection for simulation events
  try {
    await initSimulationSocket(backendUrl);
    console.log('✅ Simulation Socket.IO ready');
  } catch (err) {
    console.error('❌ Failed to connect to backend Socket.IO:', err.message);
    console.error('   Make sure the backend server is running on', backendUrl);
    process.exit(1);
  }

  // Give Socket.IO a moment to stabilize
  await new Promise(r => setTimeout(r, 500));

  // ── Run simulation ────────────────────────────────────────────────────────
  const sim = new SimulationController(agentDefs, CONFIG);
  sim.start();

  // ── Graceful shutdown ─────────────────────────────────────────────────────
  const shutdown = () => {
    sim.stop();
    closeSimulationSocket();
    process.exit(0);
  };

  process.on('SIGINT',  shutdown);
  process.on('SIGTERM', shutdown);

  if (CONFIG.runDuration > 0) {
    setTimeout(() => {
      console.log(`\n⏰ Run duration (${CONFIG.runDuration} ms) reached.`);
      shutdown();
    }, CONFIG.runDuration);
  }
}

main().catch(err => {
  console.error('Fatal simulation error:', err);
  process.exit(1);
});
