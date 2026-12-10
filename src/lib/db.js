import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL belum diatur di environment variables.');
}

if (process.env.NODE_ENV !== 'production') {
  try {
    const u = new URL(connectionString);
    console.log(`[db] host=${u.hostname} port=${u.port}`);
  } catch {
    console.log('[db] DATABASE_URL tidak valid, periksa format dan karakter khusus di password.');
  }
}

const globalForDb = globalThis;

const pool =
  globalForDb.__simklinikPool ||
  new Pool({
    connectionString,
    ssl: {
      rejectUnauthorized: false,
    },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__simklinikPool = pool;
}

export async function query(text, params = []) {
  return await pool.query(text, params);
}

export async function getClient() {
  return await pool.connect();
}

export default pool;