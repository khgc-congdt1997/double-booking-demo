/**
 * npm run race -- <naive|transaction|locked> [requests]
 *
 * Starts the API in the given mode, sends identical booking requests for the
 * same truck and slot at the same moment, then prints every answer and what
 * actually landed in the database.
 */
const { clearBookings, createPool, sendTogether, startApp } = require('../src/harness');

const mode = process.argv[2] ?? 'naive';
const count = Number(process.argv[3] ?? 2);
const slot = { resourceId: 1, startsAt: '2026-12-01T09:00:00Z', endsAt: '2026-12-01T11:00:00Z' };

(async () => {
  const pool = createPool();
  await clearBookings(pool);
  const api = await startApp({ pool, mode, delayMs: 200 });

  console.log(`\nmode: ${mode}`);
  console.log(`sending ${count} requests for Truck 1, 09:00-11:00, at the same moment\n`);

  const answers = await sendTogether(api.url, slot, count);
  answers.forEach((answer, i) => {
    const detail = answer.status === 201 ? `booking #${answer.body.id}` : answer.body.code;
    console.log(`  request ${i + 1}: HTTP ${answer.status}  ${detail}`);
  });

  const { rows } = await pool.query(
    `SELECT id, resource_id, to_char(starts_at AT TIME ZONE 'UTC', 'HH24:MI') AS starts,
            to_char(ends_at AT TIME ZONE 'UTC', 'HH24:MI') AS ends
       FROM bookings ORDER BY id`,
  );
  console.log('\nrows in the bookings table:');
  console.table(rows);
  console.log(
    rows.length === 1
      ? 'OK: exactly one booking. Everyone else was told the slot is taken.\n'
      : `DOUBLE-BOOKED: ${rows.length} bookings for the same truck and time.\n`,
  );

  await api.close();
  await pool.end();
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
