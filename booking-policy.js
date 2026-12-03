(function (scope) {
  function nowParts(now = new Date()) {
    return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(now).map(part => [part.type, part.value]));
  }
  function addDays(date, days) {
    const value = new Date(`${date}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }
  function dateWindow(now = new Date()) {
    const parts = nowParts(now);
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    return { today, maxDate: addDays(today, 2), nowMinutes: Number(parts.hour) * 60 + Number(parts.minute) };
  }
  function dateError(date, blockedDates = [], now = new Date()) {
    const parsed = new Date(`${date}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return 'Escolha uma data válida.';
    const { today, maxDate } = dateWindow(now);
    if (date < today || date > maxDate) return 'As reservas são permitidas somente para hoje e os próximos 2 dias corridos.';
    if ([0, 6].includes(parsed.getUTCDay())) return 'Não é possível reservar aos sábados e domingos. Escolha uma data de segunda a sexta-feira.';
    if (blockedDates.some(item => item.date === date)) return 'Esta data está bloqueada pela administração. Escolha outra data disponível.';
    return '';
  }
  const policy = { nowParts, addDays, dateWindow, dateError };
  if (typeof module !== 'undefined' && module.exports) module.exports = policy;
  else scope.BookingPolicy = policy;
})(typeof globalThis === 'undefined' ? this : globalThis);
