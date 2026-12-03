const { readCollection, writeCollection, withDatabase } = require('./_database');
const { readAccess, createAccess } = require('./_reservation-access');
const { text, reservationError, studentScheduleError, timeInMinutes } = require('./_validation');
module.exports = withDatabase(async (req, res) => {
  if (!['POST', 'PUT', 'DELETE'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (req.method === 'POST' && body?.ra !== undefined) {
    const ra = text(body.ra, 9);
    if (!/^\d{9}$/.test(ra)) return res.status(400).json({ ok: false, error: 'Informe um RA com exatamente 9 números.' });
    const reservations = await readCollection('reservations');
    const rooms = await readCollection('rooms');
    // Only the responsible student's RA receives a private management link.
    const data = reservations.filter(item => item.origin === 'student' && [item.ra, ...(item.participantRas || [])].includes(ra))
      .sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`))
      .map(item => ({ id: item.id, roomId: item.roomId, roomName: rooms.find(room => room.id === item.roomId)?.name || 'Sala removida', date: item.date, start: item.start, end: item.end, ra: item.ra, participants: item.participants, createdAt: item.createdAt, updatedAt: item.updatedAt,
        canManage: item.ra === ra && new Date(`${item.date}T${item.start}:00-03:00`).getTime() > Date.now(),
        managementToken: item.ra === ra ? createAccess(item) : undefined }));
    return res.status(200).json({ ok: true, data });
  }
  const access = readAccess(body?.token);
  if (!access) return res.status(401).json({ ok: false, error: 'Link privado inválido ou expirado.' });
  const reservations = await readCollection('reservations');
  const reservation = reservations.find(item => item.id === access.id && item.origin === 'student');
  if (!reservation) return res.status(404).json({ ok: false, error: 'Esta reserva foi cancelada ou não está mais disponível.' });
  if (['PUT', 'DELETE'].includes(req.method)) {
    if (new Date(`${reservation.date}T${reservation.start}:00-03:00`).getTime() <= Date.now()) return res.status(409).json({ ok: false, error: 'O horário desta reserva já começou. Entre em contato com a administração.' });
  }
  if (req.method === 'DELETE') {
    await writeCollection('reservations', reservations.filter(item => item.id !== access.id));
    return res.status(200).json({ ok: true });
  }
  const rooms = await readCollection('rooms');
  if (req.method === 'PUT') {
    // Identity and group stay attached to the original reservation, including legacy bookings.
    const schedule = { roomId: Number(body?.roomId), date: body?.date, start: body?.start, end: body?.end };
    const validationError = reservationError({ ...schedule, name: 'Aluno' }, 'admin') || studentScheduleError(schedule);
    if (validationError) return res.status(400).json({ ok: false, error: validationError });
    if (new Date(`${schedule.date}T${schedule.start}:00-03:00`).getTime() <= Date.now()) return res.status(409).json({ ok: false, error: 'Escolha um horário que ainda não começou.' });
    const blockedDates = await readCollection('blockedDates', []);
    if (blockedDates.some(item => item.date === schedule.date)) return res.status(409).json({ ok: false, error: 'Esta data está bloqueada pela administração. Escolha outra data disponível.' });
    const room = rooms.find(item => item.id === schedule.roomId && item.status === 'active');
    if (!room) return res.status(409).json({ ok: false, error: 'Esta sala não está disponível para reservas.' });
    if (reservation.participants > Math.min(10, Number(room.capacity))) return res.status(400).json({ ok: false, error: 'A sala escolhida não comporta o grupo desta reserva.' });
    const others = reservations.filter(item => item.id !== reservation.id);
    const duration = timeInMinutes(schedule.end) - timeInMinutes(schedule.start);
    for (const ra of new Set([reservation.ra, ...(reservation.participantRas || [])])) {
      const usedMinutes = others.filter(item => item.date === schedule.date && [item.ra, ...(item.participantRas || [])].includes(ra)).reduce((sum, item) => sum + Math.max(0, timeInMinutes(item.end) - timeInMinutes(item.start)), 0);
      if (usedMinutes + duration > 120) return res.status(409).json({ ok: false, error: `Limite diário de 2 horas atingido para o RA ${ra}.` });
    }
    const institutional = await readCollection('institutional');
    const conflict = [...others, ...institutional].find(item => item.roomId === schedule.roomId && item.date === schedule.date && timeInMinutes(item.start) < timeInMinutes(schedule.end) && timeInMinutes(item.end) > timeInMinutes(schedule.start));
    if (conflict) return res.status(409).json({ ok: false, error: `Horário indisponível: coincide com reserva existente das ${conflict.start} às ${conflict.end}.` });
    const saved = { ...reservation, ...schedule, updatedAt: new Date().toISOString() };
    await writeCollection('reservations', reservations.map(item => item.id === reservation.id ? saved : item));
    return res.status(200).json({ ok: true, data: saved, roomName: room.name, managementToken: createAccess(saved) });
  }
  return res.status(200).json({ ok: true, data: reservation, roomName: rooms.find(room => room.id === reservation.roomId)?.name || 'Sala removida', canManage: new Date(`${reservation.date}T${reservation.start}:00-03:00`).getTime() > Date.now(), managementToken: createAccess(reservation) });
});
