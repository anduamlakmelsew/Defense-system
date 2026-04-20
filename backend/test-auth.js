#!/usr/bin/env node

'use strict';

require('dotenv').config();

const { hashPassword } = require('./src/middlewares/auth');

console.log('Testing authentication setup...');
console.log('JWT_SECRET:', process.env.JWT_SECRET || 'NOT SET');
console.log('DB_HOST:', process.env.DB_HOST);
console.log('DB_USER:', process.env.DB_USER);
console.log('DB_NAME:', process.env.DB_NAME);

// Test password hashing
const testPassword = 'admin123';
const hash = hashPassword(testPassword);
console.log('\nPassword hash for "admin123":', hash);

// Test if hash matches
const testHash = hashPassword('admin123');
console.log('Hash matches:', hash === testHash);