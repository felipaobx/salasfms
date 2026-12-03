const { Pool } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');
const context = new AsyncLocalStorage();
let pool;

function database() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada');
  if (!pool) {
    const connection = new URL(process.env.DATABASE_URL);
    // Preserve pg 8's current certificate verification explicitly across upgrades.
    if (!connection.searchParams.has('uselibpqcompat') && ['prefer', 'require', 'verify-ca'].includes(connection.searchParams.get('sslmode'))) connection.searchParams.set('sslmode', 'verify-full');
    pool = new Pool({ connectionString: connection.href, max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000 });
    pool.on('error', error => console.error('Idle database connection failed', { code: error.code || 'DATABASE_ERROR' }));
  }
  return pool;
}

async function readCollection(name, fallback) {
  const result = await (context.getStore() || database()).query('SELECT data FROM app_collections WHERE name = $1', [name]);
  if (!result.rowCount) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Coleção não migrada: ${name}`);
  }
  return result.rows[0].data;
}

async function writeCollection(name, data) {
  const client = context.getStore();
  if (!client) throw new Error('Gravação sem transação');
  const result = await client.query('UPDATE app_collections SET data = $2::jsonb, updated_at = now() WHERE name = $1', [name, JSON.stringify(data)]);
  if (result.rowCount !== 1) throw new Error(`Coleção não migrada: ${name}`);
  return true;
}

async function readCollectionWindow(name, from, through) {
  const result = await (context.getStore() || database()).query(`
    SELECT (SELECT coalesce(jsonb_agg(item ORDER BY position), '[]'::jsonb)
      FROM jsonb_array_elements(data) WITH ORDINALITY AS entries(item, position)
      WHERE item->>'date' >= $2 AND item->>'date' <= $3) AS data
    FROM app_collections WHERE name = $1`, [name, from, through]);
  if (!result.rowCount) throw new Error(`Coleção não migrada: ${name}`);
  return result.rows[0].data;
}

// Serialize mutations across functions and send success only after COMMIT.
function withDatabase(handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let client;
    let status = 200;
    let response;
    const buffered = {
      setHeader: (...args) => res.setHeader(...args),
      status(code) { status = code; return this; },
      json(body) { response = body; return this; },
      end() { return this; },
    };
    try {
      client = await database().connect();
      await client.query('BEGIN');
      if (!['GET', 'OPTIONS'].includes(req.method)) await client.query('SELECT pg_advisory_xact_lock(734821)');
      const { auditBefore, auditAfter } = require('./_audit');
      await context.run(client, async () => {
        const before = await auditBefore(req);
        await handler(req, buffered);
        if (status < 400) await auditAfter(req, before);
      });
      await client.query(status < 400 ? 'COMMIT' : 'ROLLBACK');
      return response === undefined ? res.status(status).end() : res.status(status).json(response);
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => {});
      console.error('Database operation failed', { code: error.code || 'DATABASE_ERROR', route: req.url });
      res.setHeader('Set-Cookie', []);
      return res.status(503).json({ ok: false, error: 'Não foi possível acessar o banco de dados. Tente novamente em instantes.' });
    } finally { client?.release(); }
  };
}

async function upsertCollection(name, data) {
  const client = context.getStore();
  if (!client) throw new Error('Gravação sem transação');
  await client.query('INSERT INTO app_collections(name,data) VALUES($1,$2::jsonb) ON CONFLICT(name) DO UPDATE SET data=EXCLUDED.data,updated_at=now()', [name, JSON.stringify(data)]);
}

module.exports = { database, readCollection, readCollectionWindow, writeCollection, upsertCollection, withDatabase };
