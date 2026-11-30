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

