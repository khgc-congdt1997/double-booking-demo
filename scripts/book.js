/**
 * npm run book -- [truckId]
 *
 * Sends one booking request for 09:00-11:00 to the API started by `npm start`,
 * prints the answer and how long it took, then what is in the bookings table
 * for that truck.
 */
const { createPool } = require('../src/harness');

const resourceId = Number(process.argv[2] ?? 1);
const url = `http://localhost:${process.env.PORT ?? 4000}/bookings`;
const slot = { resourceId, startsAt: '2026-12-01T09:00:00Z', endsAt: '2026-12-01T11:00:00Z' };

(async () => {
  console.log(`\nbooking Truck ${resourceId}, 09:00-11:00 ...`);
  const started = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(slot),
  });
  const body = await res.json();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  console.log(`  HTTP ${res.status} after ${seconds}s`);
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter) console.log(`  Retry-After: ${retryAfter}`);
  console.log(`  ${JSON.stringify(body)}`);

  const pool = createPool();
  const { rows } = await pool.query(
    `SELECT id, resource_id, to_char(starts_at AT TIME ZONE 'UTC', 'HH24:MI') AS starts,
            to_char(ends_at AT TIME ZONE 'UTC', 'HH24:MI') AS ends
       FROM bookings WHERE resource_id = $1 ORDER BY id`,
    [resourceId],
  );
  console.log(`\nbookings for Truck ${resourceId}: ${rows.length}`);
  if (rows.length > 0) console.table(rows);
  await pool.end();
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
