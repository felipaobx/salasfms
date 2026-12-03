const { dateWindow, dateError } = require('../booking-policy');
function text(value, maxLength) {
  return typeof value === 'string' && value.trim().length <= maxLength ? value.trim() : '';
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function timeInMinutes(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function studentScheduleError({ date, start, end }) {
  const startMin = timeInMinutes(start), endMin = timeInMinutes(end);
  if (startMin < 480 || endMin > 1020 || ![60, 120].includes(endMin - startMin) || startMin % 60 !== 0) return 'Escolha 1 ou 2 horas, das 8h às 17h.';
  const error = dateError(date);
  if (error) return error;
  const { today, nowMinutes } = dateWindow();
  if (date === today && startMin + 60 <= nowMinutes) return 'Escolha um horário em andamento ou futuro. A hora inicial selecionada já terminou.';
  return '';
}

function reservationError({ roomId, date, start, end, name, ra, email, participants, participantRas }, origin) {
  if (!Number.isSafeInteger(Number(roomId)) || Number(roomId) < 1) return 'Informe uma sala válida.';
  if (origin !== 'student' && !text(name, 120)) return 'Informe um nome válido.';
  if (!validDate(date)) return 'Informe uma data válida.';
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (day === 0 || day === 6) return 'As reservas são permitidas apenas de segunda a sexta-feira.';
  const startMin = timeInMinutes(start);
  const endMin = timeInMinutes(end);
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin - startMin < 15) return 'Informe horários válidos, com duração mínima de 15 minutos.';
  if (email && !/^\S+@\S+\.\S+$/.test(text(email, 140))) return 'Informe um e-mail válido.';
  if (ra && !text(ra, 30)) return 'Informe um RA válido.';
  if (origin === 'student') {
    if (!/^\d{9}$/.test(text(ra, 9))) return 'Informe um RA com exatamente 9 números.';
    if (!Number.isSafeInteger(participants) || participants < 3 || participants > 10) return 'Selecione entre 3 e 10 alunos por reserva.';
    if (!Array.isArray(participantRas) || participantRas.length < 3 || participantRas.length > participants || participantRas.some(value => typeof value !== 'string' || !/^\d{9}$/.test(value))) return 'Informe no mínimo 3 RAs válidos de 9 números. Os demais são opcionais.';
    if (new Set(participantRas).size !== participantRas.length || !participantRas.includes(ra)) return 'Informe RAs diferentes para cada aluno e inclua o RA do responsável.';
    return studentScheduleError({ date, start, end });
  }
  return '';
}

module.exports = { text, validDate, timeInMinutes, reservationError, studentScheduleError };
