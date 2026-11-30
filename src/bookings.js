/**
 * Three ways to book a resource for a time slot. Only the last one is correct.
 *
 * `delayMs` sits between "check for a clash" and "insert". In production the
 * gap was a few milliseconds of normal work; the demo widens it so the race
 * reproduces every run instead of once in a while.
 */

class SlotTaken extends Error {}
class ResourceNotFound extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Two ranges overlap when each starts before the other ends. Back-to-back
// bookings (09:00-11:00 and 11:00-13:00) do not overlap.
const FIND_CLASH = `
  SELECT id FROM bookings
  WHERE resource_id = $1 AND starts_at < $3 AND ends_at > $2
  LIMIT 1`;

const INSERT_BOOKING = `
  INSERT INTO bookings (resource_id, starts_at, ends_at)
  VALUES ($1, $2, $3)
  RETURNING id, resource_id AS "resourceId", starts_at AS "startsAt", ends_at AS "endsAt"`;

async function checkThenInsert(db, booking, delayMs) {
  const params = [booking.resourceId, booking.startsAt, booking.endsAt];
  const clash = await db.query(FIND_CLASH, params);
  if (clash.rowCount > 0) throw new SlotTaken();
  await sleep(delayMs);
  const { rows } = await db.query(INSERT_BOOKING, params);
  return rows[0];
}

/** 1. The bug: both requests can pass the check before either inserts. */
async function bookNaive(pool, booking, delayMs) {
  return checkThenInsert(pool, booking, delayMs);
}

/**
 * 2. "Wrap it in a transaction." Still double-books: under Postgres' default
 * READ COMMITTED isolation, neither transaction can see the other's
 * uncommitted insert, so both checks find nothing.
 */
async function bookInTransaction(pool, booking, delayMs) {
  return withTransaction(pool, (db) => checkThenInsert(db, booking, delayMs));
}

/**
 * 3. The fix: lock the resource row first, inside the transaction.
 *
 * The second request waits at `FOR UPDATE` until the first commits, then runs
 * its check against committed data, finds the clash, and is refused. The lock
 * is held only for this one resource, so other trucks are booked in parallel.
 */
async function bookLocked(pool, booking, delayMs) {
  return withTransaction(pool, async (db) => {
    // A request never waits forever behind a stuck one; it gets a 503 instead.
    await db.query("SET LOCAL lock_timeout = '5s'");
    const resource = await db.query('SELECT id FROM resources WHERE id = $1 FOR UPDATE', [
      booking.resourceId,
    ]);
    if (resource.rowCount === 0) throw new ResourceNotFound();
    return checkThenInsert(db, booking, delayMs);
  });
}

/**
 * BEGIN ... COMMIT on one connection. Everything that must be atomic goes
 * inside; slow work that does not (emails, partner calls) goes after COMMIT,
 * so the lock is held for milliseconds.
 */
async function withTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

const STRATEGIES = {
  naive: bookNaive,
  transaction: bookInTransaction,
  locked: bookLocked,
};

module.exports = { STRATEGIES, SlotTaken, ResourceNotFound };
