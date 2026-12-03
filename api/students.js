const { readCollection, upsertCollection, withDatabase } = require('./_database');
const { requireAdmin } = require('./_auth');
const { text } = require('./_validation');

module.exports = withDatabase(async (req, res) => {
  if (!['GET', 'POST', 'PUT'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  if (!await requireAdmin(req, res)) return;
  const students = await readCollection('students', []);
  if (req.method === 'GET') return res.status(200).json({ ok: true, data: students });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (req.method === 'PUT') {
    if (typeof body?.ra !== 'string' || !/^\d{9}$/.test(body.ra) || typeof body?.active !== 'boolean') return res.status(400).json({ ok: false, error: 'Informe um RA de 9 números e a situação do cadastro.' });
    if (!students.some(item => item.ra === body.ra)) return res.status(404).json({ ok: false, error: 'RA não encontrado.' });
    const updated = students.map(item => item.ra === body.ra ? { ...item, active: body.active, updatedAt: new Date().toISOString() } : item);
    await upsertCollection('students', updated);
    return res.status(200).json({ ok: true, data: updated });
  }
  if (!Array.isArray(body?.ras) || !body.ras.length || body.ras.length > 1000 || body.ras.some(ra => typeof ra !== 'string' || !/^\d{9}$/.test(ra))) return res.status(400).json({ ok: false, error: 'Informe de 1 a 1000 RAs, cada um com exatamente 9 números.' });
  if (body.name && !text(body.name, 120)) return res.status(400).json({ ok: false, error: 'O nome deve ter até 120 caracteres.' });
  const newRas = [...new Set(body.ras)].filter(ra => !students.some(item => item.ra === ra));
  const added = newRas.map(ra => ({ id: ra, ra, name: body.ras.length === 1 ? text(body.name, 120) : '', active: true, createdAt: new Date().toISOString() }));
  await upsertCollection('students', [...students, ...added]);
  return res.status(added.length ? 201 : 200).json({ ok: true, data: [...students, ...added], addedCount: added.length });
});
