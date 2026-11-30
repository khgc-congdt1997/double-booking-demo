# Double-booking race: reproduction and fix

Two simultaneous requests for the same truck and time slot both succeed. This
project reproduces that bug and shows the fix: a transaction that locks the
truck's row before checking for clashes.

Node.js 24, Express 5, PostgreSQL 16. Sanitized demo, no client code or data.

## Run it

```bash
npm install
npm run db:up      # Postgres 16 in Docker, port 5433
npm run db:init    # schema + two trucks

npm run race -- naive          # bug: both requests succeed, 2 rows
npm run race -- transaction    # a transaction alone: still 2 rows
npm run race -- locked         # fix: one 201, one 409, 1 row
npm run race -- locked 20      # 20 at once: still 1 row

npm test
```

## What is where

| File | What |
|---|---|
| `src/bookings.js` | The three booking strategies: naive, transaction only, transaction + row lock |
| `src/app.js` | `POST /bookings` and its answers: 201, 409 `SLOT_TAKEN`, 404, 503, 400 |
| `scripts/race.js` | Sends N identical requests at the same moment and prints what landed in the database |
| `scripts/serve.js` | `npm start`: runs the API on port 4000 for requests sent by hand |
| `scripts/book.js` | `npm run book`: sends one booking, prints status, Retry-After and timing, then the truck's rows |
| `test/bookings.test.js` | Reproduces the bug, proves the fix, and proves the lock is per truck |
| `db/backstop.sql` | Optional exclusion constraint: the database itself refuses overlapping ranges |

## The fix in one paragraph

`BEGIN` → `SELECT … FROM resources WHERE id = $1 FOR UPDATE` → check for an
overlapping booking → `INSERT` → `COMMIT`. The second request waits at the lock
until the first commits, then sees the committed booking and gets a 409. The
lock is per truck, so other trucks are not affected. Slow work, such as emails,
happens after `COMMIT`. `lock_timeout` turns a stuck wait into a retryable 503.
