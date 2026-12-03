(function (root) {
  // Os horários das reservas seguem o fuso da faculdade (UTC−03:00).
  function timing(reservation, now = Date.now()) {
    const start = Date.parse(`${reservation.date}T${reservation.start}:00-03:00`);
    const end = Date.parse(`${reservation.date}T${reservation.end}:00-03:00`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    const phase = now < start ? 'upcoming' : now < end ? 'active' : 'ended';
    return {
      phase,
      elapsed: Math.floor(Math.max(0, Math.min(now, end) - start) / 1000),
      remaining: Math.ceil(Math.max(0, end - now) / 1000),
      ending: phase === 'active' && end - now <= 10 * 60 * 1000,
    };
  }
  function duration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    return (hours ? `${String(hours).padStart(2, '0')}:` : '') + `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }
  const api = { timing, duration };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReservationClock = api;
})(typeof window !== 'undefined' ? window : globalThis);
