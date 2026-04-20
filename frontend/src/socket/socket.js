/**
 * socket.js
 * Singleton Socket.IO client connection to the Blue Team backend.
 *
 * The backend URL is read from the Vite env variable VITE_BACKEND_URL.
 * If not set, it falls back to an empty string which lets the Vite dev-server
 * proxy handle /socket.io/* requests (see vite.config.js).
 *
 * React integration example:
 *
 *   import socket from '../socket/socket';
 *
 *   useEffect(() => {
 *     socket.on('new_alert', (alert) => {
 *       // alert: { id, attack_type, ip_address, severity, timestamp, description }
 *       setAlerts(prev => [alert, ...prev]);
 *     });
 *     socket.on('ip_blocked', ({ ip, reason }) => { ... });
 *     return () => {
 *       socket.off('new_alert');
 *       socket.off('ip_blocked');
 *     };
 *   }, []);
 */

import { io } from 'socket.io-client';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';

const socket = io(BACKEND_URL, {
  transports: ['websocket', 'polling'],
  autoConnect: true,
});

socket.on('connect',    () => console.log('🔌 Socket connected:', socket.id));
socket.on('disconnect', () => console.log('❌ Socket disconnected'));
socket.on('connect_error', (err) => console.warn('Socket error:', err.message));

export default socket;
