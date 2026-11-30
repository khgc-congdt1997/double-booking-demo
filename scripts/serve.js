/**
 * npm start -- [naive|transaction|locked]
 *
 * Runs the booking API on port 4000 (or $PORT) until you stop it, so requests
 * can be sent by hand from another terminal. Defaults to the fixed mode.
 */
const { createPool } = require('../src/harness');
const { createApp } = require('../src/app');

const mode = process.argv[2] ?? 'locked';
const port = Number(process.env.PORT ?? 4000);

const app = createApp({ pool: createPool(), mode });
app.listen(port, () => console.log(`booking API (${mode}) on http://localhost:${port}`));
