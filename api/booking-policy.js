const { readCollection, upsertCollection, withDatabase } = require('./_database');
const { requireAdmin } = require('./_auth');
const { validDate, text } = require('./_validation');
const { dateWindow } = require('../booking-policy');

module.exports = withDatabase(async (req, res) => {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  const privateView = req.query?.admin === '1';
  if ((privateView || req.method !== 'GET') && !await requireAdmin(req, res)) return;
  const blockedDates = await readCollection('blockedDates', []);
  if (req.method === 'GET') return res.status(200).json({ ok: true, ...dateWindow(), blockedDates: privateView ? blockedDates : blockedDates.map(({ date }) => ({ date })) });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const date = body?.date;
  if (!validDate(date)) return res.status(400).json({ ok: false, error: 'Escolha uma data válida.' });
  if (req.method === 'POST' && date < dateWindow().today) return res.status(400).json({ ok: false, error: 'Escolha hoje ou uma data futura para bloquear.' });
  if (body?.reason && !text(body.reason, 200)) return res.status(400).json({ ok: false, error: 'O motivo deve ter até 200 caracteres.' });
  const updated = blockedDates.filter(item => item.date !== date);
  if (req.method === 'POST') updated.push({ id: date, date, reason: text(body.reason, 200), createdAt: new Date().toISOString() });
  updated.sort((a, b) => a.date.localeCompare(b.date));
  await upsertCollection('blockedDates', updated);
  return res.status(200).json({ ok: true, ...dateWindow(), blockedDates: updated });
});
