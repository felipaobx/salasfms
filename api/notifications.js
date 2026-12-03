const { readCollection, upsertCollection, withDatabase } = require('./_database');
const { requireAuth } = require('./_auth');

module.exports = withDatabase(async (req, res) => {
  if (!['GET', 'PUT'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  const user = await requireAuth(req, res);
  if (!user) return;
  const reservations = [...await readCollection('reservations'), ...await readCollection('institutional')].filter(item => Number.isFinite(Date.parse(item.createdAt)));
  const rooms = await readCollection('rooms');
  const records = await readCollection('notification_reads', []);
  let read = records.find(item => item.userId === user.id) || { userId: user.id, readBefore: '', readIds: [] };
  if (req.method === 'PUT') {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const ids = body?.ids;
    const through = body?.through;
    if (ids !== undefined && (!Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string'))) return res.status(400).json({ ok: false, error: 'Lista de notificações inválida.' });
    if (!Array.isArray(ids) && !through) return res.status(400).json({ ok: false, error: 'Informe as notificações a marcar como lidas.' });
    if (through && (typeof through !== 'string' || !Number.isFinite(Date.parse(through)) || Date.parse(through) > Date.now())) return res.status(400).json({ ok: false, error: 'Data de leitura inválida.' });
    const validIds = new Set(reservations.map(item => String(item.id)));
    const readBefore = Date.parse(through) > (Date.parse(read.readBefore) || 0) ? new Date(through).toISOString() : read.readBefore;
    read = { ...read, readBefore, readIds: [...new Set([...read.readIds, ...(ids || [])])].filter(id => validIds.has(id)) };
    const index = records.findIndex(item => item.userId === user.id);
    if (index < 0) records.push(read); else records[index] = read;
    await upsertCollection('notification_reads', records);
  }
  const seen = new Set(read.readIds);
  const isUnread = item => !seen.has(String(item.id)) && Date.parse(item.createdAt) > (Date.parse(read.readBefore) || 0);
  const sorted = reservations.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const data = sorted.slice(0, 50).map(item => ({
    id: String(item.id), name: item.name, origin: item.origin, roomId: item.roomId,
    roomName: rooms.find(room => room.id === item.roomId)?.name || 'Sala removida',
    date: item.date, start: item.start, end: item.end, createdAt: item.createdAt, unread: isUnread(item),
  }));
  return res.status(200).json({ ok: true, data, unreadCount: reservations.filter(isUnread).length, latestCreatedAt: sorted[0]?.createdAt || null });
});
