const { readCollection, writeCollection, withDatabase } = require('./_database');
const { requireAdmin } = require('./_auth');
const { createHash } = require('node:crypto');
function revision(rooms) { return createHash('sha256').update(JSON.stringify(rooms)).digest('hex'); }


function normalizeRooms(input) {
  if (!Array.isArray(input)) return null;
  const rooms = input.map((room, index) => ({
    id: Number(room?.id) || index + 1,
    name: String(room?.name || '').trim(),
    capacity: Math.max(1, Math.min(500, Number(room?.capacity) || 1)),
    status: room?.status === 'blocked' ? 'blocked' : 'active',
  }));
  if (input.some(room => !Number.isSafeInteger(Number(room?.id)) || Number(room.id) < 1 || !Number.isSafeInteger(Number(room?.capacity)) || Number(room.capacity) < 1 || Number(room.capacity) > 500 || !['active', 'blocked'].includes(room?.status))) return null;
  if (rooms.some(room => !room.name)) return null;
  if (new Set(rooms.map(room => room.id)).size !== rooms.length) return null;
  if (new Set(rooms.map(room => room.name.toLocaleLowerCase('pt-BR'))).size !== rooms.length || rooms.some(room => room.name.length > 120)) return null;
  return rooms;
}

async function readRooms() { return { rooms: await readCollection('rooms'), configured: true }; }
async function writeRooms(rooms) { return writeCollection('rooms', rooms); }

module.exports = withDatabase(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const result = await readRooms();
    return res.status(200).json({ ok: true, data: result.rooms, configured: result.configured, revision: revision(result.rooms) });
  }
  if (req.method !== 'PUT') return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  if (!await requireAdmin(req, res)) return;
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const rooms = normalizeRooms(Array.isArray(body) ? body : body?.rooms);
  if (!rooms) return res.status(400).json({ ok: false, error: 'Lista de salas inválida.' });
  const current = await readCollection('rooms');
  if (body?.revision !== revision(current)) {
    return res.status(409).json({ ok: false, error: 'As salas foram atualizadas. Recarregue a página antes de salvar novamente.' });
  }
  const reservations = await readCollection('reservations');
  const institutional = await readCollection('institutional');
  const removedIds = new Set(current.filter(room => !rooms.some(item => item.id === room.id)).map(room => room.id));
  if (removedIds.size) {
    await writeCollection('reservations', reservations.filter(item => !removedIds.has(item.roomId)));
    await writeCollection('institutional', institutional.filter(item => !removedIds.has(item.roomId)));
  }
  if (!await writeRooms(rooms)) return res.status(500).json({ ok: false, error: 'Não foi possível salvar as salas no banco online.' });
  return res.status(200).json({ ok: true, data: rooms, configured: true, revision: revision(rooms) });
});
