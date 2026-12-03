window.AdminBooking = (() => {
  const id = value => document.getElementById(value);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const format = date => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const data = { students: [], blockedDates: [], page: 0, selected: BookingPolicy.dateWindow().today, month: BookingPolicy.dateWindow().today.slice(0, 7), registryReady: false, calendarReady: false, busy: false };
  function error(element, message = '') { id(element).textContent = message; id(element).hidden = !message; }
  async function request(url, method = 'GET', body) {
    const response = await fetch(url, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível salvar. Tente novamente.');
    return json;
  }
  async function loadStudents() {
    data.registryReady = false; renderStudents(); error('registryLoadError');
    try {
      const json = await request('/api/students'); data.students = json.data; data.registryReady = true; renderStudents();
    } catch (failure) { error('registryLoadError', failure.message); }
  }
  function renderStudents() {
    const query = id('registrySearch').value.trim().toLocaleLowerCase('pt-BR');
    const rows = data.students.filter(item => `${item.ra} ${item.name}`.toLocaleLowerCase('pt-BR').includes(query)).sort((a, b) => a.ra.localeCompare(b.ra));
    const pages = Math.max(1, Math.ceil(rows.length / 50)); data.page = Math.max(0, Math.min(data.page, pages - 1));
    id('registryCount').textContent = data.registryReady ? `${data.students.length} RAs cadastrados · ${data.students.filter(item => item.active).length} ativos` : 'Consultando banco de dados...';
    id('registryList').innerHTML = !data.registryReady ? '' : rows.length ? rows.slice(data.page * 50, (data.page + 1) * 50).map(item => `<article class="registry-row"><div><strong>${escape(item.ra)}</strong>${item.name ? `<span>${escape(item.name)}</span>` : ''}<small>${item.active ? 'Ativo' : 'Inativo'}</small></div><button type="button" class="secondary-button" data-toggle-ra="${escape(item.ra)}" ${data.busy ? 'disabled' : ''} aria-label="${item.active ? 'Desativar' : 'Ativar'} RA ${escape(item.ra)}">${item.active ? 'Desativar' : 'Ativar'}</button></article>`).join('') : '<p class="booking-help">Nenhum RA encontrado. Adicione novos RAs ou altere a busca.</p>';
    id('registryPage').textContent = `${data.page + 1} de ${pages}`;
    id('registryPrevious').disabled = !data.registryReady || data.page === 0;
    id('registryNext').disabled = !data.registryReady || data.page >= pages - 1;
    id('registrySubmit').disabled = data.busy || !data.registryReady;
  }
  async function register(event) {
    event.preventDefault(); error('registryError');
    const ras = id('registryRas').value.trim().split(/[\s,;]+/).filter(Boolean);
    if (!ras.length || ras.length > 1000 || ras.some(ra => !/^\d{9}$/.test(ra))) return error('registryError', 'Informe de 1 a 1000 RAs com exatamente 9 números. Separe por linha, espaço ou vírgula.');
    data.busy = true; renderStudents();
    try {
      const json = await request('/api/students', 'POST', { ras, name: id('registryName').value.trim() });
      data.students = json.data; id('studentRegistryForm').reset(); data.page = 0;
      showToast(json.addedCount ? `${json.addedCount} RA(s) cadastrado(s).` : 'Todos os RAs já estavam cadastrados.');
    } catch (failure) { error('registryError', failure.message); }
    finally { data.busy = false; renderStudents(); }
  }
  async function toggleRa(event) {
    const button = event.target.closest('[data-toggle-ra]');
    if (!button || data.busy || !data.registryReady) return;
    const student = data.students.find(item => item.ra === button.dataset.toggleRa);
    data.busy = true; renderStudents(); error('registryLoadError');
    try {
      const json = await request('/api/students', 'PUT', { ra: student.ra, active: !student.active }); data.students = json.data;
      showToast(student.active ? 'RA desativado para novas reservas.' : 'RA ativado para reservas.');
    } catch (failure) { error('registryLoadError', failure.message); }
    finally { data.busy = false; renderStudents(); }
  }
  async function loadCalendar() {
    data.calendarReady = false; renderCalendar(); error('calendarLoadError');
    try {
      const json = await request('/api/booking-policy?admin=1'); data.blockedDates = json.blockedDates; data.calendarReady = true; renderCalendar();
    } catch (failure) { error('calendarLoadError', failure.message); }
  }
  function selectDate(date) { data.selected = date; data.month = date.slice(0, 7); error('calendarError'); renderCalendar(); }
  function renderCalendar() {
    const today = BookingPolicy.dateWindow().today;
    const first = new Date(`${data.month}-01T12:00:00Z`);
    const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    id('calendarMonth').textContent = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
    const cells = Array.from({ length: first.getUTCDay() }, () => '<span></span>');
    for (let day = 1; day <= days; day++) {
      const date = `${data.month}-${String(day).padStart(2, '0')}`;
      const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
      const blocked = data.blockedDates.some(item => item.date === date);
      const status = weekend ? 'Fim de semana' : blocked ? 'Bloqueado' : 'Livre';
      cells.push(`<button type="button" class="booking-calendar-day ${blocked ? 'blocked' : ''} ${date === data.selected ? 'selected' : ''}" data-calendar-date="${date}" ${date < today ? 'disabled' : ''} aria-pressed="${date === data.selected}" aria-label="${format(date)}: ${status}"><strong>${day}</strong><small>${weekend ? 'Fechado' : blocked ? 'Bloqueado' : ''}</small></button>`);
    }
    id('bookingCalendar').innerHTML = cells.join('');
    const block = data.blockedDates.find(item => item.date === data.selected);
    const weekend = [0, 6].includes(new Date(`${data.selected}T12:00:00Z`).getUTCDay());
    const disabled = !data.calendarReady || data.busy || data.selected < today || weekend;
    id('calendarSelectedDate').textContent = format(data.selected);
    id('calendarDayStatus').textContent = !data.calendarReady ? 'Consultando bloqueios...' : weekend ? 'Fim de semana: reservas bloqueadas automaticamente.' : block ? 'Data bloqueada: não aceita novas reservas.' : 'Data disponível: aceita reservas dentro do prazo permitido.';
    id('calendarReason').value = block?.reason || ''; id('calendarReason').disabled = disabled;
    id('calendarBlock').disabled = disabled; id('calendarBlock').textContent = block ? 'Atualizar motivo do bloqueio' : 'Bloquear este dia';
    id('calendarUnblock').hidden = !block; id('calendarUnblock').disabled = !data.calendarReady || data.busy;
    const upcoming = data.blockedDates.filter(item => item.date >= today);
    id('blockedDatesList').innerHTML = !data.calendarReady ? '' : upcoming.length ? upcoming.map(item => `<button type="button" class="registry-row blocked-date-row" data-calendar-date="${item.date}"><strong>${format(item.date)}</strong><span>${escape(item.reason || 'Bloqueio administrativo')}</span></button>`).join('') : '<p class="booking-help">Nenhuma data bloqueada além dos fins de semana.</p>';
  }
  async function saveBlock(method) {
    if (data.busy || !data.calendarReady) return;
    data.busy = true; error('calendarError');
    const reason = id('calendarReason').value.trim(); renderCalendar();
    try {
      const json = await request('/api/booking-policy', method, { date: data.selected, reason });
      data.blockedDates = json.blockedDates;
      showToast(method === 'DELETE' ? 'Data desbloqueada.' : 'Data bloqueada para novas reservas.');
    } catch (failure) { error('calendarError', failure.message); }
    finally { data.busy = false; renderCalendar(); }
  }
  function shiftMonth(offset) {
    const date = new Date(`${data.month}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + offset); data.month = date.toISOString().slice(0, 7); renderCalendar();
  }
  function init() {
    id('studentRegistryForm').addEventListener('submit', register);
    id('registrySearch').addEventListener('input', () => { data.page = 0; renderStudents(); });
    id('registryReload').addEventListener('click', loadStudents);
    id('registryList').addEventListener('click', toggleRa);
    id('registryPrevious').addEventListener('click', () => { data.page--; renderStudents(); });
    id('registryNext').addEventListener('click', () => { data.page++; renderStudents(); });
    id('calendarPrevious').addEventListener('click', () => shiftMonth(-1));
    id('calendarNext').addEventListener('click', () => shiftMonth(1));
    id('calendarToday').addEventListener('click', () => selectDate(BookingPolicy.dateWindow().today));
    id('calendarReload').addEventListener('click', loadCalendar);
    [id('bookingCalendar'), id('blockedDatesList')].forEach(element => element.addEventListener('click', event => { const button = event.target.closest('[data-calendar-date]'); if (button && !data.busy) selectDate(button.dataset.calendarDate); }));
    id('calendarBlockForm').addEventListener('submit', event => { event.preventDefault(); saveBlock('POST'); });
    id('calendarUnblock').addEventListener('click', () => saveBlock('DELETE'));
  }
  function reset() { data.students = []; data.blockedDates = []; data.registryReady = false; data.calendarReady = false; }
  return { init, reset, loadStudents, loadCalendar };
})();
