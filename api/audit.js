const { readCollection, withDatabase } = require('./_database');
const { requireAdmin } = require('./_auth');
module.exports = withDatabase(async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  if (!await requireAdmin(req, res)) return;
  const entries = await readCollection('audit', []);
  return res.status(200).json({ ok: true, data: entries.slice(-200).reverse() });
});
