/**
 * npm run hold -- [truckId]
 *
 * Opens a separate transaction that locks one truck's row and keeps it open,
 * standing in for a stuck request. Press Enter to roll back and release it.
 */
const readline = require('node:readline/promises');

const { createPool } = require('../src/harness');

const resourceId = Number(process.argv[2] ?? 1);

(async () => {
  const pool = createPool();
  const client = await pool.connect();
  try {
    console.log('\nBEGIN;');
    await client.query('BEGIN');
    console.log(`SELECT id, name FROM resources WHERE id = ${resourceId} FOR UPDATE;`);
    const { rows } = await client.query('SELECT id, name FROM resources WHERE id = $1 FOR UPDATE', [
      resourceId,
    ]);
    if (rows.length === 0) throw new Error(`no truck with id ${resourceId}`);

    console.log(`\n${rows[0].name} is LOCKED. The transaction stays open.`);
    console.log('Press Enter to roll back and release the lock.');
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    await prompt.question('');
    prompt.close();
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    console.log('ROLLBACK;  lock released\n');
    client.release();
    await pool.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
