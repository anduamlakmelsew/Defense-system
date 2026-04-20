'use strict';

/**
 * simulationHelper.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Helper module to emit simulation events to the main backend's Socket.IO server
 * This uses Socket.IO CLIENT to connect to the main backend server
 * ─────────────────────────────────────────────────────────────────────────────
 */

const io = require('socket.io-client');

let clientSocket = null;
let isConnected = false;

/**
 * Initialize Socket.IO client connection to main backend
 * @param {string} backendUrl - URL of main backend (e.g., 'http://localhost:4000')
 */
function initSimulationSocket(backendUrl = 'http://localhost:4000') {
  return new Promise((resolve, reject) => {
    try {
      if (clientSocket && isConnected) {
        console.log('✅ Simulation Socket.IO already connected');
        return resolve(true);
      }

      console.log(`🔌 Connecting simulation to backend at ${backendUrl}...`);
      
      clientSocket = io(backendUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 5
      });

      clientSocket.on('connect', () => {
        isConnected = true;
        console.log('✅ Simulation Socket.IO connected:', clientSocket.id);
        resolve(true);
      });

      clientSocket.on('connect_error', (err) => {
        console.error('❌ Simulation Socket.IO connection error:', err.message);
        isConnected = false;
      });

      clientSocket.on('disconnect', () => {
        console.log('❌ Simulation Socket.IO disconnected');
        isConnected = false;
      });

      // Timeout if connection takes too long
      setTimeout(() => {
        if (!isConnected) {
          console.warn('⚠️  Socket.IO connection timeout');
          reject(new Error('Connection timeout'));
        }
      }, 5000);

    } catch (err) {
      console.error('❌ Error initializing simulation socket:', err.message);
      reject(err);
    }
  });
}

/**
 * Safely emit a simulation event
 * @param {string} event - Event name
 * @param {object} data - Event data
 * @returns {boolean} - True if emitted successfully
 */
function emitSimulationEvent(event, data) {
  try {
    if (!clientSocket || !isConnected) {
      console.warn(`⚠️  Cannot emit ${event}: Socket not connected`);
      return false;
    }
    
    console.log(`🔊 EMITTING ${event}:`, JSON.stringify(data).substring(0, 150));
    clientSocket.emit(event, data);
    return true;
  } catch (err) {
    console.error(`❌ Error emitting ${event}:`, err.message);
    return false;
  }
}

/**
 * Close the Socket.IO connection
 */
function closeSimulationSocket() {
  if (clientSocket) {
    clientSocket.close();
    clientSocket = null;
    isConnected = false;
    console.log('🔌 Simulation Socket.IO closed');
  }
}

module.exports = {
  initSimulationSocket,
  emitSimulationEvent,
  closeSimulationSocket,
};
