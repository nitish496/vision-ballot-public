const path = require('path');
const fs = require('fs');
const backend = path.resolve(__dirname, '..', 'backend');
try {
  const envFile = path.join(backend, '.env');
  if (!fs.existsSync(envFile)) throw new Error('Start the demo first so backend/.env and the database are created.');
  const dotenv = require(path.join(backend, 'node_modules', 'dotenv'));
  const config = dotenv.parse(fs.readFileSync(envFile));
  const dbValue = config.DATABASE_URL;
  if (!dbValue || !dbValue.startsWith('file:')) throw new Error('Check DATABASE_URL in backend/.env; this helper needs a local SQLite database.');
  const dbPath = path.resolve(backend, dbValue.slice(5));
  const Database = require(path.join(backend, 'node_modules', 'better-sqlite3'));
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const officer = db.prepare('SELECT booth_id FROM users WHERE username = ?').get('officer01');
    if (!officer?.booth_id) throw new Error('The demo officer01 has no booth in this database. Sign in with the assigned officer and check the ballot page instead.');
    console.log('\nBooth ID for demo officer01:\n' + officer.booth_id);
    console.log('\nUse this ID only with this local database. Reseeding can change it.');
  } finally { db.close(); }
} catch (error) {
  console.error('\nCould not find booth ID: ' + error.message);
  console.error('Run start-windows.bat first and ensure this folder contains the database used by the website.');
  process.exitCode = 1;
}
