const { Server } = require('socket.io');

let io;

function initSocket(server) {
  io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    console.log(`⚡ Client connected: ${socket.id}`);

    // Relay simulation events from simulation client to all dashboard clients
    socket.on('simulation_started', (data) => {
      console.log('📡 Relaying simulation_started to all clients');
      io.emit('simulation_started', data);
    });

    socket.on('simulation_agent_started', (data) => {
      console.log('📡 Relaying simulation_agent_started to all clients');
      io.emit('simulation_agent_started', data);
    });

    socket.on('attack_event', (data) => {
      console.log('📡 Relaying attack_event to all clients');
      io.emit('attack_event', data);
    });

    socket.on('agent_stats_update', (data) => {
      console.log('📡 Relaying agent_stats_update to all clients');
      io.emit('agent_stats_update', data);
    });

    socket.on('simulation_agent_stopped', (data) => {
      console.log('📡 Relaying simulation_agent_stopped to all clients');
      io.emit('simulation_agent_stopped', data);
    });

    socket.on('simulation_summary', (data) => {
      console.log('📡 Relaying simulation_summary to all clients');
      io.emit('simulation_summary', data);
    });

    socket.on('simulation_error', (data) => {
      console.log('📡 Relaying simulation_error to all clients');
      io.emit('simulation_error', data);
    });

    socket.on('disconnect', () => {
      console.log(`❌ Client disconnected: ${socket.id}`);
    });
  });

  console.log('🔌 Socket.IO initialized');
}

function getIO() {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
}

// Helper to safely emit events (won't throw if Socket.IO not ready)
function safeEmit(event, data) {
  try {
    if (io) {
      io.emit(event, data);
      return true;
    }
  } catch (err) {
    console.error(`⚠️  Socket.IO emit error (${event}):`, err.message);
  }
  return false;
}

module.exports = { initSocket, getIO, safeEmit };
