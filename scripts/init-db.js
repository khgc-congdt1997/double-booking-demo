const fs = require('node:fs');
const path = require('node:path');

const { createPool } = require('../src/harness');

(async () => {
  const pool = createPool();
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
  console.log('schema created: resources (Truck 1, Truck 2) and an empty bookings table');
  await pool.end();
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
