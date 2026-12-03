const { readCollection, writeCollection, withDatabase } = require('./_database');
const { dateWindow } = require('../booking-policy');
const { requireAuth } = require('./_auth');
const { randomUUID } = require('node:crypto');
const { timeInMinutes, reservationError, text } = require('./_validation');
const { createAccess } = require('./_reservation-access');

function overlaps(a, b) {
  return timeInMinutes(a.start) < timeInMinutes(b.end) && timeInMinutes(a.end) > timeInMinutes(b.start);
}
function publicReservation({ id, roomId, date, start, end, origin }) {
  return { id, roomId, date, start, end, origin };
}
function parseBody(body) {
  if (typeof body !== 'string') return body || {};
  try { return JSON.parse(body) || {}; } catch { return {}; }
}

module.exports = withDatabase(async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  if (req.method === 'GET' && req.query?.admin === '1' && !await requireAuth(req, res)) return;
  // Filter at the database only for the student's availability refresh.
  // Administrative views and all mutation checks retain the complete history.
  const availabilityOnly = req.method === 'GET' && req.query?.availability === '1' && req.query?.admin !== '1';
  const { today, maxDate } = dateWindow();
  const readReservations = name => availabilityOnly ? require('./_database').readCollectionWindow(name, today, maxDate) : readCollection(name);
  const reservations = await readReservations('reservations');
  const institutional = (await readReservations('institutional')).map(item => ({ ...item, origin: 'institutional' }));
  if (req.method === 'GET') {
    const privateView = req.query?.admin === '1';
    return res.status(200).json({ ok: true, data: privateView ? reservations : reservations.map(publicReservation), institutional: privateView ? institutional : institutional.map(publicReservation) });
  }

  const body = parseBody(req.body);
  const staffCreation = ['admin', 'institutional'].includes(body.origin);
  if ((req.method !== 'POST' || staffCreation) && !await requireAuth(req, res)) return;
  const id = req.query?.id || body.id;
  const existing = req.method === 'POST' ? null : [...reservations, ...institutional].find(item => String(item.id) === String(id));
  if (req.method !== 'POST' && !id) return res.status(400).json({ ok: false, error: 'ID da reserva não informado.' });
  if (req.method !== 'POST' && !existing) return res.status(404).json({ ok: false, error: 'Reserva não encontrada.' });
  const origin = req.method === 'POST' ? (staffCreation ? body.origin : 'student') : existing.origin;
  const collection = origin === 'institutional' ? 'institutional' : 'reservations';
  const records = collection === 'institutional' ? institutional : reservations;
  if (req.method === 'DELETE') {
    await writeCollection(collection, records.filter(item => String(item.id) !== String(id)));
    return res.status(200).json({ ok: true, message: 'Reserva excluída com sucesso.' });
  }

  const studentBody = origin === 'student' && existing ? { ...body, participants: existing.participants, participantRas: existing.participantRas } : body;
  const validationError = reservationError(studentBody, origin === 'student' ? 'student' : 'admin');
  if (validationError) return res.status(400).json({ ok: false, error: validationError });
  if (origin === 'institutional' && body.source && !text(body.source, 120)) return res.status(400).json({ ok: false, error: 'Informe uma referência institucional de até 120 caracteres.' });
  const { date, start, end } = body;
  const blockedDates = await readCollection('blockedDates', []);
  if (blockedDates.some(item => item.date === date)) return res.status(409).json({ ok: false, error: 'Esta data está bloqueada pela administração. Escolha outra data disponível.' });
  const roomId = Number(body.roomId);
  const rooms = await readCollection('rooms');
  if (!rooms.some(room => room.id === roomId && room.status === 'active')) return res.status(409).json({ ok: false, error: 'Esta sala não está disponível para reservas.' });
  const otherRecords = [...reservations, ...institutional].filter(item => !existing || item.id !== existing.id || item.origin !== existing.origin);
  if (origin === 'student') {
    const students = await readCollection('students', []);
    const unregistered = studentBody.participantRas.find(ra => !students.some(item => item.ra === ra && item.active === true));
    if (unregistered) return res.status(400).json({ ok: false, error: `O RA ${unregistered} não está cadastrado ou está inativo. Solicite o cadastro à administração.` });
    const capacity = Math.min(10, Number(rooms.find(room => room.id === roomId).capacity));
    if (studentBody.participants > capacity) return res.status(400).json({ ok: false, error: `A sala comporta no máximo ${capacity} alunos.` });
    for (const ra of studentBody.participantRas) {
      const usedMinutes = reservations.filter(item => (!existing || item.id !== existing.id) && item.date === date && [item.ra, ...(item.participantRas || [])].includes(ra)).reduce((sum, item) => sum + Math.max(0, timeInMinutes(item.end) - timeInMinutes(item.start)), 0);
      if (usedMinutes + timeInMinutes(end) - timeInMinutes(start) > 120) return res.status(409).json({ ok: false, error: `Limite diário de 2 horas atingido para o RA ${ra}.` });
    }
  }
  const conflict = otherRecords.find(item => item.roomId === roomId && item.date === date && overlaps(item, { start, end }));
  if (conflict) return res.status(409).json({ ok: false, error: `Horário indisponível: coincide com reserva existente das ${conflict.start} às ${conflict.end}.` });
  const saved = {
    ...existing, id: existing?.id || randomUUID(), roomId, date, start, end,
    name: req.method === 'POST' && origin === 'student' ? `Aluno · RA ${body.ra.trim()}` : text(body.name, 120),
    ra: String(body.ra || '').trim(), email: req.method === 'POST' && origin === 'student' ? '' : String(body.email || '').trim(), origin,
    ...(req.method === 'POST' && origin === 'student' ? { participants: body.participants, participantRas: body.participantRas } : {}),
    ...(origin === 'institutional' ? { source: text(body.source, 120) || existing?.source || 'Programação institucional' } : {}),
    ...(existing ? { updatedAt: new Date().toISOString() } : { createdAt: new Date().toISOString() })
  };
  await writeCollection(collection, existing ? records.map(item => item.id === saved.id ? saved : item) : [...records, saved]);
  return res.status(existing ? 200 : 201).json({ ok: true, data: saved, managementToken: !existing && origin === 'student' ? createAccess(saved) : undefined });
});
