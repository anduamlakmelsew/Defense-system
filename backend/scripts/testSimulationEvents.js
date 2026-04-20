#!/usr/bin/env node
'use strict';

/**
 * Test script to verify simulation events are working
 * Run this AFTER starting the main backend server
 */

const { initSimulationSocket, emitSimulationEvent, closeSimulationSocket } = require('./simulationHelper');

async function test() {
  console.log('🧪 Testing simulation event emission...\n');

  try {
    // Connect to backend
    console.log('1️⃣  Connecting to backend Socket.IO...');
    await initSimulationSocket('http://localhost:4000');
    console.log('✅ Connected!\n');

    // Wait a moment
    await new Promise(r => setTimeout(r, 1000));

    // Test simulation_started event
    console.log('2️⃣  Emitting simulation_started event...');
    const started = emitSimulationEvent('simulation_started', {
      num_agents: 3,
      min_interval: 5000,
      max_interval: 10000,
      run_duration: 0,
      timestamp: new Date(),
    });
    console.log(started ? '✅ Emitted!' : '❌ Failed!');
    console.log('');

    await new Promise(r => setTimeout(r, 500));

    // Test attack_event
    console.log('3️⃣  Emitting attack_event...');
    const attack = emitSimulationEvent('attack_event', {
      agent_id: 'test-agent-01',
      hostname: 'test-host',
      attack_type: 'ssh_brute_force',
      log_count: 8,
      alert_count: 1,
      attack_number: 1,
      timestamp: new Date(),
    });
    console.log(attack ? '✅ Emitted!' : '❌ Failed!');
    console.log('');

    await new Promise(r => setTimeout(r, 500));

    // Test agent_stats_update
    console.log('4️⃣  Emitting agent_stats_update...');
    const stats = emitSimulationEvent('agent_stats_update', {
      agent_id: 'test-agent-01',
      total_attacks: 1,
      total_alerts: 1,
      timestamp: new Date(),
    });
    console.log(stats ? '✅ Emitted!' : '❌ Failed!');
    console.log('');

    await new Promise(r => setTimeout(r, 1000));

    console.log('✅ All test events emitted successfully!');
    console.log('📺 Check your dashboard at http://localhost:3000');
    console.log('   Go to the "⚡ Live Simulation" tab');
    console.log('   You should see the test events appear\n');

  } catch (err) {
    console.error('❌ Test failed:', err.message);
    console.error('\n💡 Make sure:');
    console.error('   1. Backend server is running: node backend/server.js');
    console.error('   2. Backend is on port 4000');
    console.error('   3. Socket.IO is initialized\n');
  } finally {
    closeSimulationSocket();
    setTimeout(() => process.exit(0), 1000);
  }
}

test();
