const { MongoClient } = require('mongodb');
const { AsyncLocalStorage } = require('node:async_hooks');
const { connectionUri } = require('./_mongodb-config');
const context = new AsyncLocalStorage();
let connection;

async function mongo() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI não configurada');
  if (!connection) {
    const client = new MongoClient(connectionUri(), {
      maxPoolSize: 3, minPoolSize: 0, maxIdleTimeMS: 10000,
      serverSelectionTimeoutMS: 10000, appName: 'salasfms', compressors: ['zlib'],
    });
    connection = client.connect().then(() => ({ client, db: client.db(process.env.MONGODB_DATABASE || 'salasfms') })).catch(async error => {
      connection = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  return connection;
}

async function readCollection(name, fallback) {
  const { db } = await mongo();
  const state = context.getStore();
  if (state?.cache.has(name)) return structuredClone(state.cache.get(name));
  const doc = await db.collection('app_collections').findOne({ _id: name }, {
    projection: { data: 1 }, ...(state ? { session: state.session } : {}),
  });
  if (!doc) {
    if (fallback !== undefined) return structuredClone(fallback);
    throw new Error(`Coleção não migrada: ${name}`);
  }
  state?.cache.set(name, doc.data);
  return structuredClone(doc.data);
}

async function saveCollection(name, data, upsert) {
  const state = context.getStore();
  if (!state?.writable) throw new Error('Gravação sem transação de escrita');
  if (!Array.isArray(data)) throw new Error('Dados da coleção inválidos');
  const { db } = await mongo();
  const result = await db.collection('app_collections').updateOne({ _id: name }, {
    $set: { data, updated_at: new Date() },
  }, { session: state.session, upsert });
  if (!upsert && result.matchedCount !== 1) throw new Error(`Coleção não migrada: ${name}`);
  state.cache.set(name, structuredClone(data));
  return true;
}

async function readCollectionWindow(name, from, through) {
  const { db } = await mongo();
  const state = context.getStore();
  const docs = await db.collection('app_collections').aggregate([
    { $match: { _id: name } },
    { $project: { data: { $filter: { input: '$data', as: 'item', cond: {
      $and: [{ $gte: ['$$item.date', from] }, { $lte: ['$$item.date', through] }],
    } } } } },
  ], state ? { session: state.session } : {}).toArray();
  if (!docs.length) throw new Error(`Coleção não migrada: ${name}`);
  return docs[0].data;
}

class RejectedResponse extends Error {
  constructor(result) { super('Request rejected'); this.result = result; }
}

function withDatabase(handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let session;
    let result;
    try {
      const { client, db } = await mongo();
      session = client.startSession();
      const writable = !['GET', 'OPTIONS'].includes(req.method);
      try {
        result = await session.withTransaction(async () => {
          // A shared write before reads serializes mutations across instances.
          // Write conflicts retry the entire handler against a fresh snapshot.
          if (writable) {
            const lock = await db.collection('app_locks').updateOne({ _id: 'mutations' }, { $inc: { version: 1 } }, { session });
            if (lock.matchedCount !== 1) throw new Error('Banco MongoDB não inicializado');
          }
          const attempt = { status: 200, headers: {}, response: undefined };
          const buffered = {
            setHeader(name, value) { attempt.headers[name] = value; },
            status(code) { attempt.status = code; return this; },
            json(body) { attempt.response = body; return this; },
            end() { return this; },
          };
          await context.run({ session, writable, cache: new Map() }, async () => {
            const { auditBefore, auditAfter } = require('./_audit');
            const before = await auditBefore(req);
            await handler(req, buffered);
            if (attempt.status >= 400) throw new RejectedResponse(attempt);
            await auditAfter(req, before);
          });
          return attempt;
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 10000 });
      } catch (error) {
        if (!(error instanceof RejectedResponse)) throw error;
        result = error.result;
      }
    } catch (error) {
      console.error('Database operation failed', { code: error.code || error.name || 'DATABASE_ERROR', route: req.url });
      res.setHeader('Set-Cookie', []);
      return res.status(503).json({ ok: false, error: 'Não foi possível acessar o banco de dados. Tente novamente em instantes.' });
    } finally {
      await session?.endSession();
    }
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
    return result.response === undefined ? res.status(result.status).end() : res.status(result.status).json(result.response);
  };
}

async function close() {
  if (!connection) return;
  const { client } = await connection;
  await client.close();
  connection = undefined;
}

module.exports = {
  mongo, close, readCollection, readCollectionWindow, withDatabase,
  writeCollection: (name, data) => saveCollection(name, data, false),
  upsertCollection: (name, data) => saveCollection(name, data, true),
};
