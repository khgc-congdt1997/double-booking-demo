const express = require('express');

const { STRATEGIES, ResourceNotFound, SlotTaken } = require('./bookings');

/**
 * POST /bookings { resourceId, startsAt, endsAt }
 *
 *   201  the booking
 *   409  SLOT_TAKEN       another booking overlaps (what the losing request gets)
 *   404  RESOURCE_NOT_FOUND
 *   503  BUSY_TRY_AGAIN   waited too long for the lock; safe to retry
 *   400  INVALID_BOOKING
 */
function createApp({ pool, mode = 'locked', delayMs = 0 }) {
  const book = STRATEGIES[mode];
  if (!book) throw new Error(`unknown mode "${mode}"; use ${Object.keys(STRATEGIES).join(', ')}`);

  const app = express();
  app.use(express.json());

  app.post('/bookings', async (req, res) => {
    const { resourceId, startsAt, endsAt } = req.body ?? {};
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (!Number.isInteger(resourceId) || isNaN(start) || isNaN(end) || start >= end) {
      return res.status(400).json({
        code: 'INVALID_BOOKING',
        message: 'resourceId, startsAt and endsAt are required, and startsAt must be before endsAt.',
      });
    }

    try {
      const booking = await book(pool, { resourceId, startsAt: start, endsAt: end }, delayMs);
      return res.status(201).json(booking);
    } catch (error) {
      // 23P01: the optional exclusion constraint (db/backstop.sql) caught an overlap.
      if (error instanceof SlotTaken || error.code === '23P01') {
        return res.status(409).json({
          code: 'SLOT_TAKEN',
          message: 'This resource is already booked for an overlapping time. Pick another slot.',
        });
      }
      // 23503: foreign key, for the strategies that do not look the resource up first.
      if (error instanceof ResourceNotFound || error.code === '23503') {
        return res.status(404).json({ code: 'RESOURCE_NOT_FOUND', message: 'No such resource.' });
      }
      // 55P03: lock_timeout expired. Nothing was written, so a retry is safe.
      if (error.code === '55P03') {
        res.set('Retry-After', '1');
        return res.status(503).json({ code: 'BUSY_TRY_AGAIN', message: 'Busy, please retry.' });
      }
      console.error(error);
      return res.status(500).json({ code: 'INTERNAL', message: 'Something went wrong.' });
    }
  });

  return app;
}

module.exports = { createApp };
