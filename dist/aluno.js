const FALLBACK_ROOMS = Array.from({ length: 14 }, (_, index) => ({
  id: index + 1,
  name: `Tutoria ${index + 1}`,
  capacity: 16,
  status: 'active',
}));
const ROOMS = Array.isArray(window.ENSALAMENTO_ROOMS) && window.ENSALAMENTO_ROOMS.length ? window.ENSALAMENTO_ROOMS : FALLBACK_ROOMS;

const TIMES = Array.from({ length: 9 }, (_, index) => `${String(index + 8).padStart(2, '0')}:00`);
const RESERVATIONS_KEY = 'gestao-salas-reservas-v4';

const state = {
  rooms: ROOMS,
  userReservations: loadLocalReservations(),
  institutional: [],
  blockedDates: [],
  selectedDate: toDateInput(new Date()),
  step: 1,
  maxStep: 1,
  shift: 'all',
};

const elements = {
  studentForm: document.getElementById('studentForm'),
  studentRa: document.getElementById('studentRa'),
  studentParticipants: document.getElementById('studentParticipants'),
  studentGroupRas: document.getElementById('studentGroupRas'),
  studentParticipantCount: document.getElementById('studentParticipantCount'),
  studentGroupProgress: document.getElementById('studentGroupProgress'),
  decreaseParticipants: document.getElementById('decreaseParticipants'),
  increaseParticipants: document.getElementById('increaseParticipants'),
  studentDate: document.getElementById('studentDate'),
  studentRoomId: document.getElementById('studentRoomId'),
  studentTime: document.getElementById('studentTime'),
  studentDuration: document.getElementById('studentDuration'),
  durationControl: document.getElementById('durationControl'),
  durationHelp: document.getElementById('durationHelp'),
  studentRules: document.getElementById('studentRules'),
  studentError: document.getElementById('studentError'),
  submitButton: document.getElementById('submitButton'),
  toast: document.getElementById('toast'),
  studentDateChips: document.getElementById('studentDateChips'),
  bookingSteps: document.getElementById('bookingSteps'),
  bookingSummary: document.getElementById('bookingSummary'),
};
for (const id of ['studentReceipt', 'receiptSummary', 'downloadReceipt', 'manageReceiptLink', 'copyReservationLink', 'studentManage', 'managedReservationDetails', 'downloadManagedReceipt', 'cancelStudentReservation', 'manageError', 'reservationLookupForm', 'lookupRa', 'lookupButton', 'lookupError', 'lookupResults']) elements[id] = document.getElementById(id);
for (const id of ['wizardBack', 'wizardNext', 'wizardCounter', 'wizardStepName', 'wizardBar', 'roomCards', 'roomSearch', 'timeChips', 'newBookingButton', 'wzTimeHelp', 'wzRoomHelp']) elements[id] = document.getElementById(id);
for (const id of ['editStudentReservation', 'studentEditForm', 'editStudentDate', 'editStudentRoom', 'editStudentDuration', 'editStudentTime', 'editStudentHelp', 'editStudentError', 'saveStudentEdit', 'closeStudentEdit']) elements[id] = document.getElementById(id);

async function lookupReservations(event) {
  event.preventDefault();
  elements.lookupError.hidden = true;
  elements.lookupResults.replaceChildren();
  const ra = elements.lookupRa.value.trim();
  if (!/^\d{9}$/.test(ra)) return showFormError(elements.lookupError, 'Informe um RA com exatamente 9 números.');
  elements.lookupButton.disabled = true;
  elements.lookupButton.textContent = 'Consultando...';
  try {
    const response = await fetch('/api/student-reservation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ra }), cache: 'no-store' });
    const json = await response.json();
    if (!response.ok || !json.ok || !Array.isArray(json.data)) throw new Error(json.error || 'Não foi possível consultar as reservas.');
    state.lookupReservations = json.data;
    state.lookupRa = ra;
    elements.lookupResults.innerHTML = json.data.length ? json.data.map((item, index) => {
      const started = new Date(`${item.date}T${item.start}:00-03:00`).getTime() <= Date.now();
      const finished = new Date(`${item.date}T${item.end}:00-03:00`).getTime() <= Date.now();
      return `<article class="lookup-reservation"><strong>${escapeHtml(item.roomName)}</strong><p>${formatDate(item.date)} · ${escapeHtml(item.start)} às ${escapeHtml(item.end)}</p><span class="receipt-note">${finished ? 'Encerrada' : started ? 'Em andamento' : 'Agendada'}${item.participants ? ` · ${escapeHtml(item.participants)} alunos` : ''}</span><p class="receipt-note">Protocolo: ${escapeHtml(item.id)}</p><div class="receipt-actions"><button class="primary-button" type="button" data-lookup-action="receipt" data-lookup-index="${index}">Baixar comprovante</button>${item.canManage && !started ? `<button class="secondary-button" type="button" data-lookup-action="edit" data-lookup-index="${index}">Alterar reserva</button><button class="secondary-button danger-button" type="button" data-lookup-action="cancel" data-lookup-index="${index}">Cancelar reserva</button>` : ''}</div><p class="receipt-note">${started ? 'O prazo para alterar ou cancelar esta reserva terminou.' : item.managementToken ? 'Você pode alterar ou cancelar até o início da reserva.' : 'Para alterar ou cancelar, consulte pelo RA do responsável pela reserva.'}</p></article>`;
    }).join('') : '<p>Nenhuma reserva encontrada para este RA.</p>';
  } catch (error) { showFormError(elements.lookupError, error.message || 'Não foi possível consultar as reservas. Tente novamente.'); }
  finally { elements.lookupButton.disabled = false; elements.lookupButton.textContent = 'Consultar reservas'; }
}

async function handleLookupAction(event) {
  const button = event.target.closest('[data-lookup-action]');
  if (!button || button.disabled) return;
  const item = state.lookupReservations?.[Number(button.dataset.lookupIndex)];
  if (!item) return;
  if (button.dataset.lookupAction === 'receipt') return downloadReservationReceipt(item, item.roomName, item.managementToken, button);
  if (!item.managementToken) return;
  button.disabled = true;
  try {
    history.replaceState(null, '', reservationManagementUrl(item.managementToken));
    await loadManagedReservation();
    if (!state.managedReservation) return;
    if (button.dataset.lookupAction === 'edit') await beginStudentEdit();
    else await cancelManagedReservation();
  } finally { button.disabled = false; }
}

async function refreshLookupResults() {
  if (state.lookupRa && state.lookupRa === elements.lookupRa.value.trim()) await lookupReservations({ preventDefault() {} });
}

function reservationManagementUrl(token) {
  const url = new URL('/aluno', window.location.origin);
  url.hash = new URLSearchParams({ acesso: token }).toString();
  return url.href;
}
async function downloadReservationReceipt(reservation, roomName, token, button) {
  button.disabled = true;
  try {
    const logo = await fetch('/assets/fms-logo.png');
    const bytes = await createReservationPdf(reservation, { roomName, managementUrl: token ? reservationManagementUrl(token) : undefined, logoBytes: logo.ok ? new Uint8Array(await logo.arrayBuffer()) : undefined });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a'); link.href = url; link.download = `reserva-${reservation.date}-${String(reservation.id).replace(/[^a-z0-9-]/gi, '').slice(0, 36)}.pdf`;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast('Download do comprovante iniciado.');
  } catch (error) { showToast(error.message || 'Não foi possível gerar o PDF. Tente novamente.'); }
  finally { button.disabled = false; }
}
async function loadManagedReservation() {
  state.managementToken = new URLSearchParams(window.location.hash.slice(1)).get('acesso');
  if (!state.managementToken) { elements.studentManage.hidden = true; return; }
  elements.studentManage.hidden = false;
  state.managedReservation = null;
  elements.studentEditForm.hidden = true;
  elements.editStudentReservation.hidden = true;
  elements.cancelStudentReservation.hidden = true;
  elements.downloadManagedReceipt.hidden = true;
  elements.manageError.hidden = true;
  elements.managedReservationDetails.textContent = 'Consultando sua reserva...';
  try {
    const response = await fetch('/api/student-reservation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: state.managementToken }) });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível consultar sua reserva.');
    renderManagedReservation(json);
  } catch (error) {
    elements.managedReservationDetails.textContent = '';
    elements.downloadManagedReceipt.hidden = true; elements.cancelStudentReservation.hidden = true;
    showFormError(elements.manageError, error.message);
  }
}

function renderManagedReservation(json) {
  state.managedReservation = json.data;
  state.managedRoomName = json.roomName;
  state.managementToken = json.managementToken || state.managementToken;
  const started = new Date(`${json.data.date}T${json.data.start}:00-03:00`).getTime() <= Date.now();
  elements.managedReservationDetails.innerHTML = `<p><strong>${escapeHtml(json.roomName)}</strong> · ${formatDate(json.data.date)} · ${escapeHtml(json.data.start)} às ${escapeHtml(json.data.end)}</p><p>RA do responsável: ${escapeHtml(json.data.ra)}</p>${json.data.participants ? `<p>Quantidade de alunos: ${escapeHtml(json.data.participants)}</p>` : ''}<p class="receipt-note">Protocolo: ${escapeHtml(json.data.id)}</p><p class="receipt-note">${started ? 'O prazo para alterar ou cancelar esta reserva terminou.' : 'Você pode alterar a sala, data e horário ou cancelar até o início da reserva.'}</p>`;
  elements.downloadManagedReceipt.hidden = false;
  elements.cancelStudentReservation.hidden = started;
  elements.editStudentReservation.hidden = started;
}

async function beginStudentEdit() {
  if (!state.managedReservation) return;
  elements.editStudentReservation.disabled = true;
  elements.manageError.hidden = true;
  try {
    const synced = await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncBookingPolicy()]);
    if (synced.some(ok => !ok)) throw new Error('Não foi possível consultar os horários disponíveis. Tente novamente.');
    const reservation = state.managedReservation;
    const { today, maxDate } = BookingPolicy.dateWindow();
    elements.editStudentDate.min = today;
    elements.editStudentDate.max = maxDate;
    elements.editStudentDate.value = reservation.date;
    elements.editStudentRoom.innerHTML = '<option value="">Selecione a sala</option>' + state.rooms.filter(room => room.status === 'active' && (!reservation.participants || getRoomCapacity(room) >= reservation.participants)).map(room => `<option value="${room.id}">${escapeHtml(room.name)}</option>`).join('');
    elements.editStudentRoom.value = String(reservation.roomId);
    elements.editStudentDuration.value = String(reservationHours(reservation));
    if (!elements.editStudentDuration.value) elements.editStudentDuration.value = '1';
    elements.editStudentError.hidden = true;
    elements.studentEditForm.hidden = false;
    updateStudentEditTimes(reservation.start);
    elements.studentEditForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (error) { showFormError(elements.manageError, error.message); }
  finally { elements.editStudentReservation.disabled = false; }
}

function updateStudentEditTimes(preferred = elements.editStudentTime.value) {
  const date = elements.editStudentDate.value;
  const roomId = Number(elements.editStudentRoom.value);
  const duration = Number(elements.editStudentDuration.value);
  const dateError = BookingPolicy.dateError(date, state.blockedDates);
  const bookings = roomReservations(roomId, date).filter(item => item.id !== state.managedReservation?.id);
  const available = dateError || !roomId ? [] : TIMES.filter(start => {
    const end = addHours(start, duration);
    return timeInMinutes(end) <= 1020 && new Date(`${date}T${start}:00-03:00`).getTime() > Date.now() && !bookings.some(item => timeInMinutes(item.start) < timeInMinutes(end) && timeInMinutes(item.end) > timeInMinutes(start));
  });
  elements.editStudentTime.innerHTML = '<option value="">Selecione o horário</option>' + available.map(start => `<option value="${start}">${start} às ${addHours(start, duration)}</option>`).join('');
  elements.editStudentTime.value = available.includes(preferred) ? preferred : '';
  elements.saveStudentEdit.disabled = available.length === 0;
  elements.editStudentHelp.textContent = dateError || (!roomId ? 'Escolha uma sala para consultar os horários.' : available.length ? 'Apenas horários livres são exibidos. O limite diário de 2 horas por aluno será validado ao salvar.' : 'Não há horários disponíveis para esta sala e duração. Escolha outra sala, data ou duração.');
}

async function saveStudentEdit(event) {
  event.preventDefault();
  if (!state.managedReservation || !state.managementToken) return;
  const start = elements.editStudentTime.value;
  if (!start) return showFormError(elements.editStudentError, 'Escolha um horário disponível.');
  elements.saveStudentEdit.disabled = true;
  elements.saveStudentEdit.textContent = 'Salvando...';
  elements.editStudentError.hidden = true;
  try {
    const response = await fetch('/api/student-reservation', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: state.managementToken, roomId: Number(elements.editStudentRoom.value), date: elements.editStudentDate.value, start, end: addHours(start, Number(elements.editStudentDuration.value)) }) });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível alterar a reserva.');
    renderManagedReservation(json);
    history.replaceState(null, '', reservationManagementUrl(state.managementToken));
    elements.studentEditForm.hidden = true;
    if (state.lastReceipt?.reservation.id === json.data.id) {
      state.lastReceipt = { reservation: json.data, roomName: json.roomName, token: state.managementToken };
      elements.receiptSummary.textContent = `${json.roomName} · ${formatDate(json.data.date)} · ${json.data.start} às ${json.data.end} · RA: ${json.data.ra}`;
      elements.manageReceiptLink.href = reservationManagementUrl(state.managementToken);
    }
    await syncReservationsFromServer();
    await refreshLookupResults();
    elements.studentManage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast('Reserva alterada. Você já pode baixar o comprovante atualizado.');
  } catch (error) { showFormError(elements.editStudentError, error.message); }
  finally { elements.saveStudentEdit.disabled = false; elements.saveStudentEdit.textContent = 'Salvar alterações'; }
}
async function cancelManagedReservation() {
  if (!window.confirm('Deseja cancelar sua reserva? A sala ficará disponível para outras pessoas.')) return;
  elements.cancelStudentReservation.disabled = true;
  try {
    const response = await fetch('/api/student-reservation', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: state.managementToken }) });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível cancelar sua reserva.');
    elements.managedReservationDetails.textContent = 'Sua reserva foi cancelada. O horário já está disponível para outras pessoas.';
    elements.downloadManagedReceipt.hidden = true; elements.cancelStudentReservation.hidden = true; elements.manageError.hidden = true;
    elements.editStudentReservation.hidden = true; elements.studentEditForm.hidden = true;
    if (state.lastReceipt?.reservation.id === state.managedReservation?.id) elements.studentReceipt.hidden = true;
    await syncReservationsFromServer();
    state.managedReservation = null;
    await refreshLookupResults();
    showToast('Reserva cancelada.');
  } catch (error) { showFormError(elements.manageError, error.message); }
  finally { elements.cancelStudentReservation.disabled = false; }
}

function loadLocalReservations() {
  try {
    const saved = JSON.parse(localStorage.getItem(RESERVATIONS_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function persistLocalReservations(data) {
  try {
    localStorage.setItem(RESERVATIONS_KEY, JSON.stringify(data));
  } catch {}
}

async function syncReservationsFromServer() {
  try {
    const res = await fetch('/api/reservations?availability=1', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        state.userReservations = json.data;
        state.institutional = Array.isArray(json.institutional) ? json.institutional : [];
        persistLocalReservations(state.userReservations);
        return true;
      }
    }
  } catch (err) {
    console.warn('Backend sync offline, using local storage cache.');
  }
  return false;
}

async function syncRoomsFromServer() {
  try {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    const json = await res.json();
    if (res.ok && json.ok && Array.isArray(json.data)) { state.rooms = json.data; return true; }
  } catch (err) {
    console.warn('Sincronização de salas indisponível; usando a lista publicada.');
  }
  return false;
}

function updateBookingWindow() {
  const { today, maxDate } = BookingPolicy.dateWindow();
  elements.studentDate.min = today;
  elements.studentDate.max = maxDate;
  const help = document.getElementById('studentDateHelp');
  if (help) help.textContent = `Reserve de ${formatDate(today, { day: '2-digit', month: '2-digit' })} até ${formatDate(maxDate, { day: '2-digit', month: '2-digit' })}. Sábados, domingos e datas bloqueadas não aceitam reservas.`;
}

// Only three dates can be booked, so they are offered as buttons instead of a calendar.
function bookableDates() {
  const { today, maxDate } = BookingPolicy.dateWindow();
  const dates = [];
  for (let date = today; date <= maxDate; date = BookingPolicy.addDays(date, 1)) dates.push(date);
  return dates;
}

function renderDateChips() {
  if (!elements.studentDateChips) return;
  const { today } = BookingPolicy.dateWindow();
  const dates = bookableDates();
  const available = dates.filter(date => !BookingPolicy.dateError(date, state.blockedDates));
  if (!available.includes(elements.studentDate.value) && available.length) {
    const hadChoice = Boolean(elements.studentRoomId.value);
    elements.studentDate.value = available[0];
    if (hadChoice) resetStudentChoice();
  }
  elements.studentDateChips.innerHTML = dates.map((date, index) => {
    const error = BookingPolicy.dateError(date, state.blockedDates);
    const selected = date === elements.studentDate.value && !error;
    const title = index === 0 ? 'Hoje' : index === 1 ? 'Amanhã' : formatDate(date, { weekday: 'long' });
    const detail = formatDate(date, { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
    const reason = error ? ([0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'Fim de semana' : 'Bloqueada') : detail;
    return `<button type="button" class="date-chip${selected ? ' selected' : ''}" role="radio" aria-checked="${selected}" tabindex="${selected || (!available.includes(elements.studentDate.value) && date === today) ? 0 : -1}" data-date-chip="${date}" ${error ? `disabled title="${escapeHtml(error)}"` : ''}><strong>${escapeHtml(title)}</strong><small>${escapeHtml(reason)}</small></button>`;
  }).join('');
  if (!available.length) document.getElementById('studentDateHelp').textContent = 'Nenhuma data disponível para reserva nos próximos dias.';
}

function selectDateChip(date) {
  if (!date || date === elements.studentDate.value) return;
  elements.studentDate.value = date;
  elements.studentDate.dispatchEvent(new Event('change', { bubbles: true }));
  elements.studentDateChips.querySelector(`[data-date-chip="${date}"]`)?.focus();
}

// ---------- Assistente de reserva (passo a passo) ----------
const WIZARD_STEPS = ['Regras', 'Dia', 'Sala', 'Horário', 'Grupo', 'Confirmar'];

function updateBookingSteps() {
  if (!elements.bookingSteps) return;
  const total = WIZARD_STEPS.length;
  elements.wizardCounter.textContent = `Passo ${state.step} de ${total}`;
  elements.wizardStepName.textContent = WIZARD_STEPS[state.step - 1];
  elements.wizardBar.style.width = `${(state.step / total) * 100}%`;
  elements.bookingSteps.querySelectorAll('[data-step-nav]').forEach(item => {
    const number = Number(item.dataset.stepNav); const button = item.querySelector('button');
    item.classList.toggle('done', number < state.step || (number <= state.maxStep && number !== state.step && !stepError(number)));
    item.classList.toggle('current', number === state.step);
    button.disabled = number > state.maxStep;
    if (number === state.step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
  });
  elements.wizardBack.hidden = state.step === 1;
  elements.wizardNext.hidden = state.step === total;
  elements.submitButton.hidden = state.step !== total;
  elements.wizardNext.firstChild.textContent = state.step === total - 1 ? 'Revisar reserva' : 'Avançar';
  if (state.step === total) renderBookingSummary();
}

function groupError() {
  const ra = elements.studentRa.value.trim();
  const participants = Number(elements.studentParticipants.value);
  const groupRas = [ra, ...Array.from(elements.studentGroupRas.querySelectorAll('input'), input => input.value.trim())];
  const participantRas = groupRas.filter(Boolean);
  if (!/^\d{9}$/.test(ra)) return 'Informe o seu RA com exatamente 9 números.';
  if (groupRas.slice(0, 3).some(value => !/^\d{9}$/.test(value))) return 'Preencha os 3 RAs obrigatórios com exatamente 9 números.';
  if (participantRas.length > participants || participantRas.some(value => !/^\d{9}$/.test(value))) return 'Confira os RAs adicionais: preencha 9 números ou deixe o campo vazio.';
  if (new Set(participantRas).size !== participantRas.length) return 'Cada aluno deve ter um RA diferente. Confira os RAs repetidos.';
  return '';
}

function stepError(step) {
  if (step === 1 && !elements.studentRules.checked) return 'Marque que você leu e concorda com as regras para continuar.';
  if (step === 2) { const date = elements.studentDate.value; if (!date) return 'Escolha o dia da reserva.'; const error = BookingPolicy.dateError(date, state.blockedDates); if (error) return error; }
  if (step === 3 && !roomById(elements.studentRoomId.value)) return 'Escolha uma sala para continuar.';
  if (step === 4) { if (!elements.studentTime.value) return 'Escolha um horário livre.'; if (![1, 2].includes(Number(elements.studentDuration.value))) return 'Escolha a duração: 1 ou 2 horas.'; }
  if (step === 5) return groupError();
  return '';
}

async function refreshBookingData() {
  const synced = await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncBookingPolicy()]);
  return synced.every(Boolean);
}

async function goToStep(step) {
  step = Math.max(1, Math.min(WIZARD_STEPS.length, step));
  if (step > state.step) {
    for (let current = state.step; current < step; current += 1) {
      const error = stepError(current);
      if (error) return showFormError(elements.studentError, error);
    }
  }
  elements.studentError.hidden = true;
  if ([3, 4].includes(step) && step !== state.step) {
    elements.wizardNext.disabled = true;
    const ok = await refreshBookingData();
    elements.wizardNext.disabled = false;
    if (!ok) return showFormError(elements.studentError, 'Não foi possível consultar a disponibilidade online. Verifique sua conexão e tente novamente.');
  }
  state.step = step; state.maxStep = Math.max(state.maxStep, step);
  document.querySelectorAll('.wz-step').forEach(section => { section.hidden = Number(section.dataset.step) !== step; });
  if (step === 3) renderRoomCards();
  if (step === 4) renderTimeChips();
  updateBookingSteps();
  const card = elements.studentForm.getBoundingClientRect();
  if (card.top < 0 || card.top > innerHeight * .4) elements.studentForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.querySelector(`.wz-step[data-step="${step}"] h2`)?.focus?.({ preventScroll: true });
}

// Hours of a room on a date: occupied, already past, or free to book.
function roomSlots(room, date) {
  const { today, nowMinutes } = BookingPolicy.dateWindow();
  const isAvailableSlot = time => date > today || (date === today && timeInMinutes(nextHour(time)) > nowMinutes);
  const bookings = roomReservations(room.id, date);
  return TIMES.map(time => ({ time, busy: bookings.some(item => reservationOverlapsSlot(item, time)), past: !isAvailableSlot(time) }));
}

function inShift(time) {
  const hour = Number(time.slice(0, 2));
  if (state.shift === 'morning') return hour < 12;
  if (state.shift === 'afternoon') return hour >= 12;
  return true;
}

function slotDayBar(slots, date) {
  const span = TIMES.length;
  let html = ''; let run = null;
  slots.forEach((slot, index) => {
    if (slot.busy && !run) run = index;
    if ((!slot.busy || index === span - 1) && run !== null) { const end = slot.busy ? index + 1 : index; html += `<i class="rc-seg busy" style="left:${(run / span) * 100}%;width:${((end - run) / span) * 100}%"></i>`; run = null; }
  });
  const { today, nowMinutes } = BookingPolicy.dateWindow();
  const start = timeInMinutes(TIMES[0]); const end = timeInMinutes(nextHour(TIMES[TIMES.length - 1]));
  if (date === today && nowMinutes > start && nowMinutes < end) { const now = ((nowMinutes - start) / (end - start)) * 100; html = `<i class="rc-past" style="width:${now}%"></i>${html}<i class="rc-now" style="left:${now}%"></i>`; }
  return `<span class="rc-day" aria-hidden="true"><span class="rc-track">${html}</span><span class="rc-scale"><span>08h</span><span>12h</span><span>17h</span></span></span>`;
}

function renderRoomCards() {
  const date = elements.studentDate.value; if (!date) return;
  const query = (elements.roomSearch.value || '').trim().toLocaleLowerCase('pt-BR');
  const rooms = state.rooms.filter(room => !query || room.name.toLocaleLowerCase('pt-BR').includes(query));
  elements.wzRoomHelp.textContent = `${formatDate(date, { weekday: 'long', day: '2-digit', month: 'long' })} · veja quantos horários cada sala ainda tem livres.`;
  if (!rooms.length) { elements.roomCards.innerHTML = `<p class="wz-empty">Nenhuma sala encontrada para “${escapeHtml(query)}”.</p>`; return; }
  const selected = Number(elements.studentRoomId.value);
  elements.roomCards.innerHTML = rooms.map(room => {
    const blocked = room.status !== 'active';
    const slots = roomSlots(room, date);
    const free = slots.filter(slot => !slot.busy && !slot.past && inShift(slot.time));
    const group = blocked ? 'blocked' : free.length ? 'free' : 'busy';
    const label = blocked ? 'Bloqueada' : free.length ? `${free.length} ${free.length === 1 ? 'livre' : 'livres'}` : 'Lotada';
    const info = blocked ? 'Indisponível para reservas' : free.length ? `Próximo livre às ${free[0].time}` : state.shift === 'all' ? 'Sem horários livres' : 'Nada livre neste turno';
    const isSelected = selected === room.id;
    return `<button type="button" class="rc wz-room is-${group}${isSelected ? ' is-selected' : ''}" role="radio" aria-checked="${isSelected}" data-room="${room.id}" ${group !== 'free' ? 'disabled' : ''}>
      <span class="rc-head"><span class="rc-icon">${roomIcon()}</span><span class="rc-status"><i></i>${label}</span></span>
      <span class="rc-name">${escapeHtml(room.name)}</span>
      <span class="wz-room-info">${info}</span>
      ${slotDayBar(slots, date)}
      <span class="rc-foot"><span class="rc-slots"><svg viewBox="0 0 24 24"><path d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0"/></svg>Até ${getRoomCapacity(room)} pessoas</span><span class="wz-pick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg></span></span>
    </button>`;
  }).join('');
}

function selectRoom(roomId) {
  if (Number(elements.studentRoomId.value) !== Number(roomId)) { elements.studentTime.value = ''; elements.studentDuration.value = ''; state.maxStep = Math.min(state.maxStep, 4); }
  elements.studentRoomId.value = roomId;
  elements.studentParticipants.max = String(getRoomCapacity(roomById(roomId)));
  if (Number(elements.studentParticipants.value) > Number(elements.studentParticipants.max)) { elements.studentParticipants.value = elements.studentParticipants.max; renderStudentGroup(); }
  renderRoomCards(); updateGroupProgress();
  setTimeout(() => goToStep(4), 180);
}

function renderTimeChips() {
  const room = roomById(elements.studentRoomId.value); const date = elements.studentDate.value;
  if (!room || !date) return;
  const slots = roomSlots(room, date);
  const freeCount = slots.filter(slot => !slot.busy && !slot.past).length;
  elements.wzTimeHelp.textContent = `${room.name} · ${formatDate(date, { weekday: 'long', day: '2-digit', month: 'long' })} · ${freeCount} ${freeCount === 1 ? 'horário livre' : 'horários livres'}`;
  if (elements.studentTime.value && slots.find(slot => slot.time === elements.studentTime.value && (slot.busy || slot.past))) { elements.studentTime.value = ''; elements.studentDuration.value = ''; }
  const groups = [['Manhã', slots.filter(slot => Number(slot.time.slice(0, 2)) < 12)], ['Tarde', slots.filter(slot => Number(slot.time.slice(0, 2)) >= 12)]];
  elements.timeChips.innerHTML = groups.map(([title, items]) => `<div class="wz-time-group"><span class="wz-time-title">${title}</span><div class="wz-time-grid">${items.map(slot => {
    const state_ = slot.busy ? 'busy' : slot.past ? 'past' : 'free';
    const selected = elements.studentTime.value === slot.time;
    return `<button type="button" class="wz-time is-${state_}${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-time="${slot.time}" ${state_ !== 'free' ? 'disabled' : ''}><strong>${slot.time}</strong><small>${state_ === 'busy' ? 'Ocupado' : state_ === 'past' ? 'Encerrado' : `até ${nextHour(slot.time)}`}</small></button>`;
  }).join('')}</div></div>`).join('');
  updateDurationOptions(slots);
}

function updateDurationOptions(slots = roomSlots(roomById(elements.studentRoomId.value), elements.studentDate.value)) {
  const time = elements.studentTime.value;
  const index = TIMES.indexOf(time); const following = slots[index + 1];
  const canTwo = Boolean(time && following && !following.busy && !following.past);
  elements.durationControl.classList.toggle('is-disabled', !time);
  document.querySelectorAll('[data-duration]').forEach(button => {
    const hours = Number(button.dataset.duration);
    button.disabled = !time || (hours === 2 && !canTwo);
    button.classList.toggle('active', Number(elements.studentDuration.value) === hours);
    button.setAttribute('aria-pressed', String(Number(elements.studentDuration.value) === hours));
  });
  if (Number(elements.studentDuration.value) === 2 && !canTwo) { elements.studentDuration.value = time ? '1' : ''; return updateDurationOptions(slots); }
  elements.durationHelp.textContent = !time ? 'Escolha primeiro o horário de início.' : canTwo ? `${time} às ${addHours(time, Number(elements.studentDuration.value) || 1)} · você pode ficar 1 ou 2 horas.` : `Somente 1 hora disponível a partir das ${time}.`;
}

function selectTime(time) {
  elements.studentTime.value = time;
  if (![1, 2].includes(Number(elements.studentDuration.value))) elements.studentDuration.value = '1';
  renderTimeChips(); updateBookingSteps();
}

function renderBookingSummary() {
  const room = roomById(elements.studentRoomId.value); const date = elements.studentDate.value; const time = elements.studentTime.value; const duration = Number(elements.studentDuration.value);
  const ras = [elements.studentRa.value, ...Array.from(elements.studentGroupRas.querySelectorAll('input'), input => input.value)].filter(ra => /^\d{9}$/.test(ra));
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const rows = [
    [2, icon('<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/>'), 'Dia', date ? formatDate(date, { weekday: 'long', day: '2-digit', month: 'long' }) : '—'],
    [3, roomIcon(), 'Sala', room ? `${room.name} · até ${getRoomCapacity(room)} pessoas` : '—'],
    [4, icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), 'Horário', time && duration ? `${time} às ${addHours(time, duration)} · ${duration} ${duration === 1 ? 'hora' : 'horas'}` : '—'],
    [5, icon('<path d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 4.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3"/>'), 'Grupo', `${elements.studentParticipants.value} alunos · responsável RA ${elements.studentRa.value || '—'}${ras.length > 1 ? ` · +${ras.length - 1} ${ras.length - 1 === 1 ? 'RA' : 'RAs'}` : ''}`],
  ];
  elements.bookingSummary.innerHTML = `<div class="wz-ticket-head"><span>${room ? escapeHtml(room.name) : 'Sua reserva'}</span><strong>${time && duration ? `${escapeHtml(time)} – ${escapeHtml(addHours(time, duration))}` : ''}</strong></div><dl>${rows.map(([step, svg, term, value]) => `<div class="wz-ticket-row"><span class="wz-ticket-icon">${svg}</span><div><dt>${term}</dt><dd>${escapeHtml(value)}</dd></div><button type="button" class="wz-edit" data-goto-step="${step}">Alterar</button></div>`).join('')}</dl><p class="wz-ticket-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v5c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>Regras aceitas. Chegue no horário: após 10 minutos a reserva pode ser cancelada.</p>`;
}

async function syncBookingPolicy() {
  updateBookingWindow();
  try {
    const response = await fetch('/api/booking-policy', { cache: 'no-store' });
    const json = await response.json();
    if (response.ok && json.ok && Array.isArray(json.blockedDates)) { state.blockedDates = json.blockedDates; renderDateChips(); return true; }
  } catch {}
  return false;
}

function toDateInput(date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function formatDate(dateString, options = { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${dateString}T12:00:00`));
}

function timeInMinutes(time) {
  const [hours, minutes] = String(time || '00:00').split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

function addMinutesToTime(time, minutesToAdd) {
  const [h, m] = String(time || '08:00').split(':').map(Number);
  const totalMin = (h || 0) * 60 + (m || 0) + Number(minutesToAdd);
  const clampedMin = Math.min(23 * 60 + 59, Math.max(0, totalMin));
  const newH = String(Math.floor(clampedMin / 60)).padStart(2, '0');
  const newM = String(clampedMin % 60).padStart(2, '0');
  return `${newH}:${newM}`;
}

function nextHour(time) {
  return addMinutesToTime(time, 60);
}

function addHours(time, hours) {
  return addMinutesToTime(time, Number(hours) * 60);
}

function roomById(id) {
  return state.rooms.find(room => room.id === Number(id));
}

function allReservations() {
  return [...state.institutional, ...state.userReservations];
}

function roomReservations(roomId, date = state.selectedDate) {
  return allReservations().filter(item => item.roomId === Number(roomId) && item.date === date);
}

function isWeekday(dateString) {
  const day = new Date(`${dateString}T12:00:00`).getDay();
  return day >= 1 && day <= 5;
}

function reservationHours(reservation) {
  return Math.max(0, (timeInMinutes(reservation.end) - timeInMinutes(reservation.start)) / 60);
}

function reservationOverlapsSlot(reservation, slotStart) {
  const slotStartMin = timeInMinutes(slotStart);
  const slotEndMin = slotStartMin + 60;
  const resStartMin = timeInMinutes(reservation.start);
  const resEndMin = timeInMinutes(reservation.end);
  return resStartMin < slotEndMin && resEndMin > slotStartMin;
}

function defaultCapacityForRoom(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('auditório') || n.includes('auditorio')) return 120;
  if (n.includes('anfiteatro')) return 80;
  if (n.includes('metodologia')) return 45;
  if (n.includes('tutoria')) return 16;
  if (n.includes('informática') || n.includes('informatica') || n.includes('lab')) return 35;
  if (n.includes('habilidades') || n.includes('morfofuncional')) return 30;
  return 35;
}

function getRoomCapacity(room) {
  const cap = Number(room?.capacity);
  return Math.min(10, cap > 0 ? cap : defaultCapacityForRoom(room?.name));
}

function roomCapacityText(room) {
  return `Até ${getRoomCapacity(room)} pessoas por reserva`;
}

function studentHoursOnDate(ra, date) {
  const normalizedRa = String(ra).trim().toLocaleLowerCase('pt-BR');
  if (!normalizedRa) return 0;
  return state.userReservations
    .filter(item => item.date === date && [item.ra, ...(item.participantRas || [])].some(value => String(value).trim().toLocaleLowerCase('pt-BR') === normalizedRa))
    .reduce((total, item) => total + reservationHours(item), 0);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}

function roomIcon() {
  return '<svg viewBox="0 0 24 24"><path d="M4 20V7l8-4 8 4v13M9 20v-5h6v5M8 9h1M15 9h1M8 12h1M15 12h1"/></svg>';
}

function showFormError(element, message) {
  element.textContent = message;
  element.hidden = false;
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => elements.toast.classList.remove('show'), 3500);
}

async function saveStudentReservation(event) {
  event.preventDefault();
  const duration = Number(elements.studentDuration.value);
  if (![1, 2].includes(duration)) {
    return showFormError(elements.studentError, 'Escolha a duração da reserva: 1 hora ou 2 horas.');
  }

  const roomId = Number(elements.studentRoomId.value);
  const date = elements.studentDate.value;
  const start = elements.studentTime.value;
  const end = start ? addHours(start, duration) : '';
  const ra = elements.studentRa.value.trim();
  const participants = Number(elements.studentParticipants.value);
  const groupRas = [ra, ...Array.from(elements.studentGroupRas.querySelectorAll('input'), input => input.value.trim())];
  const participantRas = groupRas.filter(Boolean);

  if (!roomId || !start || !end) {
    return showFormError(elements.studentError, 'Escolha uma sala e horário disponíveis.');
  }
  if (!/^\d{9}$/.test(ra)) return showFormError(elements.studentError, 'Informe um RA com exatamente 9 números.');
  if (!Number.isSafeInteger(participants) || participants < 3 || participants > 10) return showFormError(elements.studentError, 'Selecione entre 3 e 10 alunos por reserva.');
  if (groupRas.slice(0, 3).some(value => !/^\d{9}$/.test(value)) || participantRas.length < 3) return showFormError(elements.studentError, 'Preencha os 3 RAs obrigatórios com exatamente 9 números.');
  if (participantRas.length > participants || participantRas.some(value => !/^\d{9}$/.test(value))) return showFormError(elements.studentError, 'Confira os RAs adicionais: preencha 9 números ou deixe o campo vazio.');
  if (new Set(participantRas).size !== participantRas.length) return showFormError(elements.studentError, 'Cada aluno deve ter um RA diferente. Confira os RAs repetidos.');
  const capacity = getRoomCapacity(roomById(roomId));
  if (participants > capacity) return showFormError(elements.studentError, `A sala comporta no máximo ${capacity} alunos. Escolha outra sala ou ajuste a quantidade.`);
  const dateError = BookingPolicy.dateError(date, state.blockedDates);
  if (dateError) return showFormError(elements.studentError, dateError);
  if (!elements.studentRules.checked) {
    return showFormError(elements.studentError, 'Confirme que você leu e concorda com as regras.');
  }

  elements.studentError.hidden = true;
  elements.submitButton.disabled = true;
  elements.submitButton.textContent = 'Confirmando reserva...';

  const reservationData = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    roomId,
    date,
    start,
    end,
    ra,
    participants,
    participantRas,
    origin: 'student'
  };

  try {
    const res = await fetch('/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reservationData)
    });

    const json = await res.json();
    if (!res.ok || !json.ok) {
      elements.submitButton.disabled = false;
      elements.submitButton.textContent = 'Confirmar reserva';
      return showFormError(elements.studentError, json.error || 'Não foi possível confirmar a reserva.');
    }

    const saved = json.data || reservationData;
    state.lastReceipt = { reservation: saved, roomName: roomById(roomId)?.name || 'Sala', token: json.managementToken };
    elements.receiptSummary.textContent = `${state.lastReceipt.roomName} · ${formatDate(saved.date)} · ${saved.start} às ${saved.end} · RA: ${saved.ra} · ${saved.participants} alunos`;
    elements.studentReceipt.hidden = false;
    elements.studentForm.hidden = true;
    elements.copyReservationLink.hidden = !json.managementToken;
    elements.manageReceiptLink.hidden = !json.managementToken;
    if (json.managementToken) elements.manageReceiptLink.href = reservationManagementUrl(json.managementToken);
    state.userReservations.push(saved);
    persistLocalReservations(state.userReservations);

    const room = roomById(roomId);
    showToast(`✅ Reserva confirmada! ${room?.name} agendada para ${start} às ${end}.`);

    elements.studentForm.reset();
    elements.studentDate.value = state.selectedDate;
    resetStudentChoice();
    state.step = 1; state.maxStep = 1;
    elements.studentReceipt.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    console.error('Reservation submission error:', err);
    showFormError(elements.studentError, 'Não foi possível confirmar no banco online. Verifique sua conexão e tente novamente.');
  } finally {
    elements.submitButton.disabled = false;
    elements.submitButton.textContent = 'Confirmar reserva';
  }
}

function resetStudentChoice() {
  elements.studentParticipants.max = '10';
  elements.studentRoomId.value = '';
  elements.studentTime.value = '';
  elements.studentDuration.value = '';
  state.maxStep = Math.min(state.maxStep, 3);
  renderDateChips();
  updateGroupProgress();
  if (state.step === 3) renderRoomCards();
}

function startNewBooking() {
  elements.studentReceipt.hidden = true;
  elements.studentForm.hidden = false;
  elements.studentRules.checked = true;
  state.step = 1; state.maxStep = 1;
  goToStep(2);
}

function updateGroupProgress() {
  const count = Number(elements.studentParticipants.value);
  const ras = [elements.studentRa.value, ...Array.from(elements.studentGroupRas.querySelectorAll('input'), input => input.value)];
  const filled = ras.slice(0, 3).filter(ra => /^\d{9}$/.test(ra)).length;
  const additional = ras.slice(3).filter(ra => /^\d{9}$/.test(ra)).length;
  elements.studentParticipantCount.textContent = count;
  elements.studentGroupProgress.textContent = `${filled} de 3 RAs obrigatórios preenchidos${additional ? ` · ${additional} adiciona${additional === 1 ? 'l' : 'is'}` : ''}${new Set(ras.filter(Boolean)).size < ras.filter(Boolean).length ? ' · Há RAs repetidos' : ''}`;
  elements.studentGroupProgress.classList.toggle('complete', filled === 3 && new Set(ras.filter(Boolean)).size === ras.filter(Boolean).length);
  updateBookingSteps();
  elements.decreaseParticipants.disabled = count <= 3;
  elements.increaseParticipants.disabled = count >= Math.min(10, Number(elements.studentParticipants.max || 10));
}

function renderStudentGroup() {
  const count = Number(elements.studentParticipants.value);
  state.groupRas ||= [];
  const card = (index, required) => `<label class="group-ra-card${required ? '' : ' optional'}"><span><b class="group-student-number">${String(index + 2).padStart(2, '0')}</b>Aluno ${index + 2}<small>${required ? 'RA obrigatório' : 'RA opcional'}</small></span><input data-group-ra="${index}" aria-label="RA do aluno ${index + 2}, ${required ? 'obrigatório' : 'opcional'}" type="text" inputmode="numeric" pattern="[0-9]{9}" minlength="9" maxlength="9" ${required ? 'required' : ''} autocomplete="off" placeholder="${required ? 'RA com 9 números' : 'Opcional · 9 números'}" value="${escapeHtml(state.groupRas[index] || '')}"></label>`;
  elements.studentGroupRas.innerHTML = Array.from({ length: 2 }, (_, index) => card(index, true)).join('') + (count > 3 ? `<section class="group-optional-section"><div class="group-section-heading"><strong>Alunos adicionais</strong><span class="group-optional-badge">Opcional</span></div><p class="group-help">Você pode deixar estes RAs em branco.</p><div class="group-ra-grid">${Array.from({ length: count - 3 }, (_, index) => card(index + 2, false)).join('')}</div></section>` : '');
  updateGroupProgress();
}

function changeStudentGroup(delta) {
  const next = Number(elements.studentParticipants.value) + delta;
  if (next < 3 || (delta > 0 && next > Math.min(10, Number(elements.studentParticipants.max || 10)))) return;
  elements.studentParticipants.value = String(next);
  renderStudentGroup();
}

function bindEvents() {
  elements.decreaseParticipants.addEventListener('click', () => changeStudentGroup(-1));
  elements.increaseParticipants.addEventListener('click', () => changeStudentGroup(1));
  elements.studentRa.addEventListener('input', updateGroupProgress);
  elements.studentGroupRas.addEventListener('input', event => {
    const input = event.target.closest('[data-group-ra]');
    if (!input) return;
    input.value = input.value.replace(/\D/g, '').slice(0, 9);
    state.groupRas[Number(input.dataset.groupRa)] = input.value;
    updateGroupProgress();
  });
  elements.studentForm.addEventListener('reset', () => {
    state.groupRas = [];
    elements.studentParticipants.value = '3';
    renderStudentGroup();
    queueMicrotask(updateGroupProgress);
  });
  elements.reservationLookupForm.addEventListener('submit', lookupReservations);
  elements.lookupResults.addEventListener('click', handleLookupAction);
  elements.editStudentReservation.addEventListener('click', beginStudentEdit);
  elements.studentEditForm.addEventListener('submit', saveStudentEdit);
  elements.closeStudentEdit.addEventListener('click', () => { elements.studentEditForm.hidden = true; });
  [elements.editStudentDate, elements.editStudentRoom, elements.editStudentDuration].forEach(input => input.addEventListener('change', () => { elements.editStudentError.hidden = true; updateStudentEditTimes(); }));
  [elements.studentRa, elements.lookupRa].forEach(input => input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 9); if (input === elements.studentRa) updateGroupProgress(); }));
  elements.downloadReceipt.addEventListener('click', () => { const receipt = state.lastReceipt; if (receipt) downloadReservationReceipt(receipt.reservation, receipt.roomName, receipt.token, elements.downloadReceipt); });
  elements.downloadManagedReceipt.addEventListener('click', () => { if (state.managedReservation) downloadReservationReceipt(state.managedReservation, state.managedRoomName, state.managementToken, elements.downloadManagedReceipt); });
  elements.cancelStudentReservation.addEventListener('click', cancelManagedReservation);
  elements.copyReservationLink.addEventListener('click', async () => {
    const token = state.lastReceipt?.token;
    if (!token) return;
    const url = reservationManagementUrl(token);
    try { await navigator.clipboard.writeText(url); showToast('Link privado copiado. Guarde-o para consultar sua reserva.'); }
    catch { window.prompt('Copie e guarde este link privado:', url); }
  });
  elements.studentDate.addEventListener('change', resetStudentChoice);
  // In-page links scroll without touching the hash, which holds the private management token.
  document.querySelectorAll('a[href="#consultar"], a[href="#regras"]').forEach(link => link.addEventListener('click', event => {
    const target = document.querySelector(link.getAttribute('href')); if (!target) return;
    event.preventDefault(); target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    (target.querySelector('input, h2') || target).focus?.({ preventScroll: true });
  }));
  elements.studentDateChips?.addEventListener('click', event => { const chip = event.target.closest('[data-date-chip]'); if (chip && !chip.disabled) selectDateChip(chip.dataset.dateChip); });
  elements.studentDateChips?.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const chips = [...elements.studentDateChips.querySelectorAll('[data-date-chip]:not(:disabled)')]; if (!chips.length) return;
    const index = chips.indexOf(document.activeElement); const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
    event.preventDefault(); selectDateChip(chips[(index + step + chips.length) % chips.length].dataset.dateChip);
  });
  elements.wizardNext.addEventListener('click', () => goToStep(state.step + 1));
  elements.wizardBack.addEventListener('click', () => goToStep(state.step - 1));
  elements.bookingSteps.addEventListener('click', event => { const button = event.target.closest('[data-goto-step]'); if (button && !button.disabled) goToStep(Number(button.dataset.gotoStep)); });
  elements.bookingSummary.addEventListener('click', event => { const button = event.target.closest('[data-goto-step]'); if (button) goToStep(Number(button.dataset.gotoStep)); });
  elements.studentRules.addEventListener('change', () => { elements.studentError.hidden = true; updateBookingSteps(); });
  elements.roomCards.addEventListener('click', event => { const card = event.target.closest('[data-room]'); if (card && !card.disabled) selectRoom(Number(card.dataset.room)); });
  elements.roomSearch.addEventListener('input', renderRoomCards);
  document.querySelectorAll('[data-shift]').forEach(button => button.addEventListener('click', () => {
    state.shift = button.dataset.shift;
    document.querySelectorAll('[data-shift]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    renderRoomCards();
  }));
  elements.timeChips.addEventListener('click', event => { const chip = event.target.closest('[data-time]'); if (chip && !chip.disabled) selectTime(chip.dataset.time); });
  document.querySelectorAll('[data-duration]').forEach(button => button.addEventListener('click', () => {
    if (button.disabled) return;
    elements.studentDuration.value = button.dataset.duration; updateDurationOptions(); updateBookingSteps();
  }));
  elements.newBookingButton.addEventListener('click', startNewBooking);
  elements.studentForm.addEventListener('submit', event => {
    if (state.step < WIZARD_STEPS.length) { event.preventDefault(); goToStep(state.step + 1); return; }
    saveStudentReservation(event);
  });
}

async function init() {
  const { today } = BookingPolicy.dateWindow();
  updateBookingWindow();
  elements.studentDate.value = today;
  state.selectedDate = today;

  bindEvents();
  renderStudentGroup();
  renderDateChips();
  updateBookingSteps();
  if (new URLSearchParams(window.location.hash.slice(1)).get('acesso')) elements.studentForm.hidden = false;
  await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncBookingPolicy()]);
  await loadManagedReservation();
}

window.addEventListener('hashchange', loadManagedReservation);

let refreshingAvailability = false;
async function refreshAvailability() {
  if (document.hidden || refreshingAvailability) return;
  refreshingAvailability = true;
  try {
    const synchronized = await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncBookingPolicy()]);
    if (!synchronized.every(Boolean)) return;
    if (state.step === 3) renderRoomCards();
    if (state.step === 4) renderTimeChips();
  } finally { refreshingAvailability = false; }
}
window.addEventListener('focus', refreshAvailability);
setInterval(refreshAvailability, 15000);

init();
