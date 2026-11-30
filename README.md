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

