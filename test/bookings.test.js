const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, before, beforeEach, describe, test } = require('node:test');

const { clearBookings, createPool, sendTogether, startApp } = require('../src/harness');

const SLOT = { resourceId: 1, startsAt: '2026-12-01T09:00:00Z', endsAt: '2026-12-01T11:00:00Z' };
const DELAY_MS = 100;

let pool;

before(async () => {
  pool = createPool();
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
});
beforeEach(() => clearBookings(pool));
after(() => pool.end());

async function race(mode, body, count) {
  const api = await startApp({ pool, mode, delayMs: DELAY_MS });
  try {
    const answers = await sendTogether(api.url, body, count);
    const { rows } = await pool.query('SELECT * FROM bookings WHERE resource_id = $1', [
      body.resourceId,
    ]);
    return { statuses: answers.map((a) => a.status).sort(), answers, rows };
  } finally {
    await api.close();
  }
}

describe('the bug, reproduced', () => {
  test('check-then-insert: two simultaneous requests both succeed', async () => {
    const { statuses, rows } = await race('naive', SLOT, 2);
    assert.deepEqual(statuses, [201, 201]);
    assert.equal(rows.length, 2, 'the same truck is booked twice for the same slot');
  });

  test('a transaction on its own does not fix it (READ COMMITTED)', async () => {
    const { statuses, rows } = await race('transaction', SLOT, 2);
    assert.deepEqual(statuses, [201, 201]);
    assert.equal(rows.length, 2);
  });
});

describe('the fix: transaction + row lock on the resource', () => {
  test('two simultaneous requests: exactly one succeeds, the other gets 409', async () => {
    const { statuses, answers, rows } = await race('locked', SLOT, 2);
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(answers.find((a) => a.status === 409).body.code, 'SLOT_TAKEN');
    assert.equal(rows.length, 1);
  });

  test('twenty simultaneous requests: still exactly one booking', async () => {
    const { statuses, rows } = await race('locked', SLOT, 20);
    assert.equal(statuses.filter((s) => s === 201).length, 1);
    assert.equal(statuses.filter((s) => s === 409).length, 19);
    assert.equal(rows.length, 1);
  });

  test('back-to-back slots on the same truck are both allowed', async () => {
    const api = await startApp({ pool, mode: 'locked', delayMs: DELAY_MS });
    try {
      const [first, second] = await Promise.all([
        sendTogether(api.url, SLOT, 1),
        sendTogether(api.url, { ...SLOT, startsAt: SLOT.endsAt, endsAt: '2026-12-01T13:00:00Z' }, 1),
      ]);
      assert.equal(first[0].status, 201);
      assert.equal(second[0].status, 201);
    } finally {
      await api.close();
    }
  });

  test('the lock is per truck: Truck 1 held open does not block Truck 2', async () => {
    const api = await startApp({ pool, mode: 'locked', delayMs: 0 });
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM resources WHERE id = 1 FOR UPDATE');
      // If the lock covered more than Truck 1, this would wait out lock_timeout and get a 503.
      const [truck2] = await sendTogether(api.url, { ...SLOT, resourceId: 2 }, 1);
      assert.equal(truck2.status, 201);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
      await api.close();
    }
  });

  test('a lock held too long: 503, nothing written, and the retry books', async () => {
    const api = await startApp({ pool, mode: 'locked', delayMs: 0 });
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM resources WHERE id = 1 FOR UPDATE');

      const [blocked] = await sendTogether(api.url, SLOT, 1);
      assert.equal(blocked.status, 503);
      assert.equal(blocked.body.code, 'BUSY_TRY_AGAIN');
      const { rows: during } = await pool.query('SELECT id FROM bookings');
      assert.equal(during.length, 0, 'a timed-out request must not leave a booking behind');

      await holder.query('ROLLBACK');
      const [retry] = await sendTogether(api.url, SLOT, 1);
      assert.equal(retry.status, 201);
    } finally {
      await holder.query('ROLLBACK').catch(() => {});
      holder.release();
      await api.close();
    }
  });

  test('an unknown truck is a 404, not a booking', async () => {
    const { statuses, rows } = await race('locked', { ...SLOT, resourceId: 99 }, 1);
    assert.deepEqual(statuses, [404]);
    assert.equal(rows.length, 0);
  });
});

describe('optional backstop: an exclusion constraint in the database', () => {
  before(() =>
    pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'backstop.sql'), 'utf8')),
  );
  after(() => pool.query('ALTER TABLE bookings DROP CONSTRAINT bookings_no_overlap'));

  test('even the buggy code path cannot double-book once the constraint exists', async () => {
    const { statuses, rows } = await race('naive', SLOT, 2);
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(rows.length, 1);
  });
});
