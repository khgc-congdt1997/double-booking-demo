const { Pool } = require('pg');

const { createApp } = require('./app');

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:demo@localhost:5433/booking';

function createPool() {
  return new Pool({ connectionString: DATABASE_URL, max: 25 });
}

