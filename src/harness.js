const { Pool } = require('pg');

const { createApp } = require('./app');

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:demo@localhost:5433/booking';

function createPool() {
  return new Pool({ connectionString: DATABASE_URL, max: 25 });
}

/** Starts the API on a free port. */
async function startApp(options) {
  const app = createApp(options);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function clearBookings(pool) {
  await pool.query('TRUNCATE bookings RESTART IDENTITY');
}

