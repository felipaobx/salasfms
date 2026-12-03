// Select Atlas only after its environment is configured; otherwise preserve Postgres.
const backend = process.env.MONGODB_URI ? require('./_mongodb') : require('./_postgres');
module.exports = { ...backend, withDatabase(handler) {
  const wrapped = backend.withDatabase(handler);
  return (req, res) => {
    if (process.env.MIGRATION_READ_ONLY === '1' && !['GET', 'OPTIONS'].includes(req.method)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', '120');
      return res.status(503).json({ ok: false, error: 'Migração do banco em andamento. Aguarde alguns instantes e tente novamente.' });
    }
    return wrapped(req, res);
  };
} };
