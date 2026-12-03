const FALLBACK_ROOMS = Array.from({ length: 14 }, (_, index) => ({
  id: index + 1,
  name: `Tutoria ${index + 1}`,
  capacity: 16,
  status: 'active',
}));
const DEFAULT_ROOMS = Array.isArray(window.ENSALAMENTO_ROOMS) && window.ENSALAMENTO_ROOMS.length ? window.ENSALAMENTO_ROOMS : FALLBACK_ROOMS;

const TIMES = Array.from({ length: 9 }, (_, index) => `${String(index + 8).padStart(2, '0')}:00`);
const RESERVATIONS_KEY = 'gestao-salas-reservas-v4';
const LEGACY_RESERVATIONS_KEY = 'gestao-salas-reservas-v1';
const ROOMS_KEY = 'gestao-salas-ambientes-v3';
const USERS_KEY = 'gestao-salas-usuarios-v1';
const AUTH_KEY = 'gestao-salas-admin-auth';

const state = {
  selectedDate: toDateInput(new Date()), selectedRoomId: null,
  rooms: loadRooms(), reservations: loadReservations(), institutional: [], users: loadUsers(), activeView: 'dashboard', roomFilter: 'all', roomLayout: loadRoomLayout(), reservationSort: { key: 'date', dir: 'asc' },
  availabilityShift: 'all', availabilityQuery: '', currentRole: 'admin', notifications: [], unreadCount: 0,
};

const elements = Object.fromEntries([
  'accessScreen', 'adminApp', 'loginForm', 'loginUser', 'loginPassword', 'loginError',
  'roomsGrid', 'roomsList', 'roomsTimeline', 'roomsBoard', 'agendaList', 'agendaCount', 'agendaTitle', 'greetingTitle', 'heroSub', 'roomFilters', 'kpiUsage', 'kpiUsageRing', 'kpiFreeLabel', 'kpiFreeTotal', 'kpiBusyLabel', 'kpiBusy', 'kpiBookings', 'kpiBookingsHint', 'userMenu', 'userMenuButton', 'sidebarCollapse', 'reservationPeriod', 'reservationOriginFilter', 'reservationCount', 'selectedDate', 'availableCount', 'todayLabel', 'pageTitle',
  'dashboardView', 'reservationsView', 'roomsView', 'usersView', 'reservationSearch', 'reservationsCards', 'reservationsEmpty',
  'scheduleDrawer', 'drawerBackdrop', 'drawerTitle', 'drawerDate', 'drawerSubtitle', 'timeSlots', 'drawerStats', 'drawerDayBar', 'drawerNewReservation',
  'reservationDialog', 'reservationForm', 'dialogKicker', 'dialogTitle', 'reservationId', 'reservationRoom',
  'reservationDate', 'reservationStart', 'reservationEnd', 'reservationName', 'reservationRa',
  'reservationEmail', 'reservationOrigin', 'reservationSource', 'reservationSourceField', 'formError', 'deleteReservationButton', 'toast', 'sidebar', 'mobileMenu', 'currentUserAvatar', 'currentUserName', 'currentUserRole',
  'managementGrid', 'roomDialog', 'roomForm', 'roomDialogKicker', 'roomDialogTitle', 'roomId', 'roomName',
  'roomCapacity', 'roomStatus', 'roomFormError', 'deleteRoomButton', 'newReservationButton',
  'userRole', 'auditView', 'auditList', 'notificationsButton', 'notificationCount', 'notificationsDialog', 'notificationSummary', 'notificationsList', 'markNotificationsRead', 'usersGrid', 'usersEmpty', 'userSearch', 'addUserButton', 'userDialog', 'userForm', 'userDialogKicker', 'userDialogTitle',
  'userId', 'userName', 'userLogin', 'userRa', 'userPassword', 'userPasswordLabel', 'userPasswordHelp', 'userFormError', 'deleteUserButton',
  'changePasswordButton', 'passwordDialog', 'passwordForm', 'currentPassword', 'newPassword', 'confirmPassword', 'passwordFormError',
  'slotDetailsDialog', 'slotDetailsKicker', 'slotDetailsTitle', 'slotDetailsBody', 'slotDetailsFooter', 'closeSlotDetails', 'dismissSlotDetails', 'editFromSlotDetails',
  'reservationDurationInfo', 'reservationDurationText', 'studentPortalUrl', 'copyStudentPortal', 'studentQrCode',
].map(id => [id, document.getElementById(id)]));

function loadRoomLayout() {
  try { if (localStorage.getItem('gestao-salas-room-layout') === 'timeline') return 'timeline'; } catch {}
  return 'board';
}

function seedReservations() {
  return [];
}

function loadRooms() {
  try { const saved = JSON.parse(localStorage.getItem(ROOMS_KEY)); return Array.isArray(saved) ? saved : DEFAULT_ROOMS; }
  catch { return DEFAULT_ROOMS; }
}

function loadReservations() {
  try {
    const current = JSON.parse(localStorage.getItem(RESERVATIONS_KEY));
    if (Array.isArray(current)) return current;
    const legacy = JSON.parse(localStorage.getItem(LEGACY_RESERVATIONS_KEY));
    if (Array.isArray(legacy)) return legacy.map(item => ({ ...item, origin: item.origin || 'admin' }));
    return seedReservations();
  } catch { return seedReservations(); }
}

function loadUsers() {
  try { const saved = JSON.parse(localStorage.getItem(USERS_KEY)); return Array.isArray(saved) ? saved : []; }
  catch { return []; }
}

function persistCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* A confirmação online independe do cache do navegador. */ }
}
function persistRooms() { persistCache(ROOMS_KEY, state.rooms); }
function persistReservations() { persistCache(RESERVATIONS_KEY, state.reservations); }
function persistUsers() { persistCache(USERS_KEY, state.users); }

async function saveRoomsToServer(rooms = state.rooms) {
  const response = await fetch('/api/rooms', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rooms, revision: state.roomsRevision }),
  });
  const json = await response.json().catch(() => ({}));
  if (response.status === 401) throw new Error('Sua sessão expirou. Entre novamente para salvar.');
  if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível salvar as salas no banco online.');
  state.roomsRevision = json.revision;
  return json.data;
}

async function syncRoomsFromServer() {
  try {
    const response = await fetch('/api/rooms', { cache: 'no-store' });
    const json = await response.json();
    if (!response.ok || !json.ok || !Array.isArray(json.data)) throw new Error('Consulta de salas indisponível.');
    if (json.configured) { state.rooms = json.data; state.roomsRevision = json.revision; }
    else if (sessionStorage.getItem(AUTH_KEY) === 'true') state.rooms = await saveRoomsToServer(state.rooms);
    persistRooms();
    fillRoomOptions();
    renderAll();
  } catch (error) {
    console.warn('Sincronização de salas indisponível:', error);
    if (!elements.adminApp.hidden) showToast('Não foi possível atualizar as salas. Os dados exibidos podem estar desatualizados.');
  }
}
function toDateInput(date) { const offset = date.getTimezoneOffset(); return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10); }
function formatDate(dateString, options = { weekday: 'long', day: '2-digit', month: 'long' }) { return new Intl.DateTimeFormat('pt-BR', options).format(new Date(`${dateString}T12:00:00`)); }
function formatShortDate(dateString) { return new Intl.DateTimeFormat('pt-BR').format(new Date(`${dateString}T12:00:00`)); }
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
function nextHour(time) { return addMinutesToTime(time, 60); }
function addHours(time, hours) { return addMinutesToTime(time, Number(hours) * 60); }
function formatDurationText(start, end) {
  if (!start || !end) return '';
  const totalMin = timeInMinutes(end) - timeInMinutes(start);
  if (totalMin <= 0) return '';
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`;
  if (hours > 0) return `${hours} hora${hours > 1 ? 's' : ''}`;
  return `${mins} minutos`;
}
function roomById(id) { return state.rooms.find(room => room.id === Number(id)); }
function allReservations() { return [...state.institutional, ...state.reservations]; }
function roomReservations(roomId, date = state.selectedDate) { return allReservations().filter(item => item.roomId === Number(roomId) && item.date === date); }
function getNowSlot() { return `${String(new Date().getHours()).padStart(2, '0')}:00`; }
function isWeekday(dateString) { const day = new Date(`${dateString}T12:00:00`).getDay(); return day >= 1 && day <= 5; }
function reservationHours(reservation) { return Math.max(0, (timeInMinutes(reservation.end) - timeInMinutes(reservation.start)) / 60); }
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
  return cap > 0 ? cap : defaultCapacityForRoom(room?.name);
}
function roomCapacityText(room) {
  return `Capacidade para ${getRoomCapacity(room)} pessoas`;
}
function studentHoursOnRoom(ra, roomId, date, excludeId = '') {
  const normalizedRa = String(ra).trim().toLocaleLowerCase('pt-BR');
  if (!normalizedRa) return 0;
  return state.reservations
    .filter(item => item.id !== excludeId && item.roomId === Number(roomId) && item.date === date && String(item.ra).trim().toLocaleLowerCase('pt-BR') === normalizedRa)
    .reduce((total, item) => total + reservationHours(item), 0);
}

function isRoomOccupiedNow(roomId) {
  const room = roomById(roomId);
  if (!room || room.status === 'blocked') return true;
  if (state.selectedDate !== toDateInput(new Date())) return roomReservations(roomId).length > 0;
  const now = new Date();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  return roomReservations(roomId).some(item => {
    const s = timeInMinutes(item.start);
    const e = timeInMinutes(item.end);
    return s <= currentMin && e > currentMin;
  });
}

function reservationClockKey(reservation) { return `${reservation.origin || 'admin'}:${reservation.id}`; }

function reservationClockContent(reservation, now = Date.now()) {
  const timing = ReservationClock.timing(reservation, now);
  if (!timing) return '';
  if (timing.phase === 'upcoming') return '<span class="reservation-clock-state">Ainda não iniciada</span>';
  if (timing.phase === 'ended') return `<span class="reservation-clock-state">Encerrada · Tempo total: ${ReservationClock.duration(timing.elapsed)}</span>`;
  return `<span class="reservation-elapsed">Tempo decorrido: <strong>${ReservationClock.duration(timing.elapsed)}</strong></span>${timing.ending ? `<span class="reservation-ending-notice">⚠ Esta reserva está acabando</span><span class="reservation-countdown">Termina em <strong>${ReservationClock.duration(timing.remaining)}</strong></span>` : ''}`;
}

function reservationClockMarkup(reservation, now = Date.now()) {
  return `<div class="reservation-clock" data-reservation-clock="${escapeHtml(reservationClockKey(reservation))}" aria-live="off">${reservationClockContent(reservation, now)}</div>`;
}

function activeRoomReservations(roomId, now = Date.now()) {
  return roomReservations(roomId).filter(item => ReservationClock.timing(item, now)?.phase === 'active');
}

function reservationStatusContent(reservation, now = Date.now()) {
  const timing = ReservationClock.timing(reservation, now);
  if (!timing || timing.phase === 'upcoming') return '<span class="status-chip upcoming">Agendada</span>';
  if (timing.phase === 'ended') return '<span class="status-chip ended">Encerrada</span>';
  return `<span class="status-chip active${timing.ending ? ' ending' : ''}">Em andamento · ${ReservationClock.duration(timing.elapsed)}</span>`;
}

function roomClockContent(reservations, now = Date.now()) {
  return reservations.map(item => `<div class="reservation-clock"><span class="reservation-clock-name">${escapeHtml(item.name)}</span>${reservationClockContent(item, now)}</div>`).join('');
}

let roomClockSignature = '';
function updateReservationClocks(now = Date.now()) {
  if (document.hidden || elements.adminApp.hidden) return;
  const reservations = allReservations();
  // Recriar as salas apenas quando uma reserva começa/termina, preservando o foco a cada segundo.
  const minute = Math.floor(now / 60000);
  const signature = JSON.stringify([state.selectedDate, reservations.filter(item => ReservationClock.timing(item, now)?.phase === 'active').map(reservationClockKey), state.selectedDate === toDateInput(new Date(now)) ? reservations.filter(item => item.date === state.selectedDate && [item.start, item.end].includes(`${String(new Date(now).getHours()).padStart(2, '0')}:${String(new Date(now).getMinutes()).padStart(2, '0')}`)).length + ':' + minute : 0]);
  if (signature !== roomClockSignature) { roomClockSignature = signature; renderRooms(); }
  const byKey = new Map(reservations.map(item => [reservationClockKey(item), item]));
  document.querySelectorAll('[data-reservation-clock]').forEach(node => {
    const item = byKey.get(node.dataset.reservationClock);
    const content = item ? (node.dataset.clockStyle === 'status' ? reservationStatusContent(item, now) : reservationClockContent(item, now)) : '';
    if (node.innerHTML !== content) node.innerHTML = content;
    node.closest('.reservation-card, .reservation-row')?.classList.toggle('reservation-ending', Boolean(item && ReservationClock.timing(item, now)?.ending));
  });
  updateTimelineNow();
  updateBoardProgress();
  document.querySelectorAll('[data-room-clock]').forEach(node => {
    const active = activeRoomReservations(Number(node.dataset.roomClock), now);
    const content = roomClockContent(active, now);
    if (node.innerHTML !== content) node.innerHTML = content;
    const card = node.closest('.room-card, .room-list-row');
    card.classList.toggle('has-reservation-clock', active.length > 0);
    card.classList.toggle('reservation-ending', active.some(item => ReservationClock.timing(item, now)?.ending));
  });
}

function renderRooms() {
  elements.roomsGrid.innerHTML = state.rooms.map(room => {
    const reservations = roomReservations(room.id).sort((a, b) => a.start.localeCompare(b.start));
    const blocked = room.status === 'blocked'; const occupied = isRoomOccupiedNow(room.id);
    const occupiedSlots = TIMES.filter(start => reservations.some(item => reservationOverlapsSlot(item, start))).length;
    const available = blocked ? 0 : Math.max(0, TIMES.length - occupiedSlots);
    const next = reservations.find(item => item.end > getNowSlot()) || reservations[0];
    const active = activeRoomReservations(room.id);
    const info = blocked ? 'Sala bloqueada pela administração' : active.length ? `Em uso: ${active[0].start} às ${active[0].end}` : next ? `Próxima: ${next.start} às ${next.end}` : 'Nenhuma reserva para esta data';
    const statusClass = blocked ? 'blocked' : occupied ? 'occupied' : 'available';
    const dotColor = blocked ? 'amber' : occupied ? 'red' : 'green';
    const ending = active.some(item => ReservationClock.timing(item)?.ending);
    return `<button class="room-card ${statusClass} ${active.length ? 'has-reservation-clock' : ''} ${ending ? 'reservation-ending' : ''}" type="button" data-room-id="${room.id}" aria-label="Abrir horários da ${escapeHtml(room.name)}"><div class="room-card-header"><span class="room-icon">${roomIcon()}</span><span class="status-badge ${statusClass}"><i class="dot ${dotColor}"></i>${blocked ? 'Bloqueada' : occupied ? 'Em uso' : 'Disponível'}</span></div><h3>${escapeHtml(room.name)}</h3><p>${escapeHtml(info)}</p><div class="room-clock" data-room-clock="${room.id}" aria-live="off">${roomClockContent(active)}</div><div class="room-card-footer"><span>${clockIcon()}${available} horários livres</span><span class="chevron">${chevronIcon()}</span></div></button>`;
  }).join('');
  elements.roomsList.innerHTML = state.rooms.map(room => {
    const reservations = roomReservations(room.id); const blocked = room.status === 'blocked'; const occupied = isRoomOccupiedNow(room.id);
    const statusClass = blocked ? 'blocked' : occupied ? 'occupied' : 'available';
    const dotColor = blocked ? 'amber' : occupied ? 'red' : 'green';
    const active = activeRoomReservations(room.id);
    const ending = active.some(item => ReservationClock.timing(item)?.ending);
    return `<button class="room-list-row ${statusClass} ${active.length ? 'has-reservation-clock' : ''} ${ending ? 'reservation-ending' : ''}" type="button" data-room-id="${room.id}"><span class="room-list-title"><span class="room-icon">${roomIcon()}</span>${escapeHtml(room.name)}</span><span>${roomCapacityText(room)}</span><span>${reservations.length} ${reservations.length === 1 ? 'ocupação' : 'ocupações'} no dia</span><span class="status-badge ${statusClass}"><i class="dot ${dotColor}"></i>${blocked ? 'Bloqueada' : occupied ? 'Em uso' : 'Disponível'}</span><span class="chevron">${chevronIcon()}</span><div class="room-clock" data-room-clock="${room.id}" aria-live="off">${roomClockContent(active)}</div></button>`;
  }).join('');
  renderTimeline();
  renderOverview();
}

const ORIGIN_LABELS = { student: 'Portal do aluno', admin: 'Administração', institutional: 'Grade acadêmica' };
function originKey(origin) { return origin === 'student' || origin === 'institutional' ? origin : 'admin'; }
function originLabel(origin) { return ORIGIN_LABELS[originKey(origin)]; }

// Hours shown by the timeline: business hours, widened to fit the day's reservations.
function timelineRange(reservations) {
  let first = 8 * 60; let last = 18 * 60;
  reservations.forEach(item => { first = Math.min(first, timeInMinutes(item.start)); last = Math.max(last, timeInMinutes(item.end)); });
  return { start: Math.max(0, Math.floor(first / 60)) * 60, end: Math.min(24, Math.ceil(last / 60)) * 60 };
}

function timelineNowPercent(range, now = new Date()) {
  if (state.selectedDate !== toDateInput(now)) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < range.start || minutes > range.end) return null;
  return ((minutes - range.start) / (range.end - range.start)) * 100;
}

function clockLabel(minutes) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`; }

function renderTimeline() {
  if (!elements.roomsTimeline) return;
  const dayReservations = state.rooms.flatMap(room => roomReservations(room.id));
  const range = timelineRange(dayReservations); const span = range.end - range.start;
  const hours = Array.from({ length: span / 60 }, (_, index) => range.start / 60 + index);
  const nowPercent = timelineNowPercent(range);
  const percent = minutes => ((Math.min(range.end, Math.max(range.start, minutes)) - range.start) / span) * 100;
  const nowLabel = nowPercent === null ? '' : `<span class="timeline-now-label" style="left:${nowPercent}%">${clockLabel(nowMinutes())}</span>`;
  const header = `<div class="timeline-head" aria-hidden="true"><span class="timeline-corner">Salas</span><div class="timeline-hours">${hours.map(hour => `<span style="left:${percent(hour * 60)}%">${String(hour).padStart(2, '0')}h</span>`).join('')}${nowLabel}</div></div>`;
  const rows = state.rooms.map(room => {
    const blocked = room.status === 'blocked'; const occupied = isRoomOccupiedNow(room.id);
    const statusClass = blocked ? 'blocked' : occupied ? 'occupied' : 'available';
    const tag = blocked ? '<span class="timeline-tag blocked">Bloqueada</span>' : occupied ? '<span class="timeline-tag busy">Em uso</span>' : '';
    const blocks = roomReservations(room.id).sort((a, b) => a.start.localeCompare(b.start)).map(item => {
      const startMin = timeInMinutes(item.start); const endMin = timeInMinutes(item.end);
      if (endMin <= range.start || startMin >= range.end) return '';
      const phase = ReservationClock.timing(item)?.phase || 'upcoming';
      const label = `${item.name} · ${item.start} às ${item.end} · ${originLabel(item.origin)}`;
      return `<button class="timeline-block ${originKey(item.origin)} ${phase}" type="button" data-timeline-reservation="${escapeHtml(reservationClockKey(item))}" style="left:${percent(startMin)}%;width:${percent(endMin) - percent(startMin)}%" title="${escapeHtml(label)}" aria-label="${escapeHtml(`${room.name}: ${label}`)}"><span class="timeline-block-inner"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.start)}–${escapeHtml(item.end)}</small></span></button>`;
    }).join('');
    return `<div class="timeline-row ${statusClass}"><button class="timeline-room" type="button" data-room-id="${room.id}" aria-label="Abrir horários da ${escapeHtml(room.name)}"><strong>${escapeHtml(room.name)}</strong>${tag}</button><div class="timeline-track" data-track-room="${room.id}" data-range-start="${range.start}" data-range-end="${range.end}" style="--hours:${hours.length}">${blocked ? '<span class="timeline-blocked">Indisponível — sala bloqueada</span>' : ''}${blocks}</div></div>`;
  }).join('');
  const overlay = nowPercent === null ? '' : `<span class="timeline-past" style="--now:${nowPercent}" aria-hidden="true"></span><span class="timeline-now" style="--now:${nowPercent}" aria-hidden="true"></span>`;
  elements.roomsTimeline.innerHTML = state.rooms.length ? `<div class="timeline">${header}<div class="timeline-body">${rows}${overlay}</div></div>` : '<p class="timeline-empty">Nenhuma sala cadastrada.</p>';
  // On narrow screens, bring the current time into view the first time the timeline appears.
  const box = elements.roomsTimeline; const line = box.querySelector('.timeline-now');
  if (line && !renderTimeline.scrolled && box.clientWidth && box.scrollWidth > box.clientWidth) {
    renderTimeline.scrolled = true;
    box.scrollLeft = Math.max(0, line.getBoundingClientRect().left - box.getBoundingClientRect().left - box.clientWidth / 2);
  }
}

function updateTimelineNow() {
  const track = elements.roomsTimeline?.querySelector?.('[data-track-room]'); if (!track) return;
  const position = timelineNowPercent({ start: Number(track.dataset.rangeStart), end: Number(track.dataset.rangeEnd) });
  const line = elements.roomsTimeline.querySelector('.timeline-now');
  if ((position === null) !== !line) { renderTimeline(); return; }
  if (position === null) return;
  elements.roomsTimeline.querySelectorAll('.timeline-now, .timeline-past').forEach(item => item.style.setProperty('--now', position));
  const label = elements.roomsTimeline.querySelector('.timeline-now-label');
  if (label) { label.style.left = `${position}%`; label.textContent = clockLabel(nowMinutes()); }
}

// Hovering an empty hour shows where a click will book.
function timelineHourAt(track, clientX) {
  const rect = track.getBoundingClientRect(); const rangeStart = Number(track.dataset.rangeStart); const rangeEnd = Number(track.dataset.rangeEnd);
  const minute = rangeStart + ((clientX - rect.left) / rect.width) * (rangeEnd - rangeStart);
  return Math.min(Math.floor(rangeEnd / 60) - 1, Math.max(Math.floor(rangeStart / 60), Math.floor(minute / 60)));
}
function handleTimelineHover(event) {
  const ghost = document.querySelector('.timeline-ghost');
  const track = event.target.closest('[data-track-room]');
  const room = track && roomById(track.dataset.trackRoom);
  if (!track || event.target.closest('[data-timeline-reservation]') || !room || room.status === 'blocked') { ghost?.remove(); return; }
  const hour = timelineHourAt(track, event.clientX); const start = `${String(hour).padStart(2, '0')}:00`;
  const past = isSelectedDateToday() && (hour + 1) * 60 <= nowMinutes();
  if (past || roomReservations(room.id).some(item => reservationOverlapsSlot(item, start))) { ghost?.remove(); return; }
  const rangeStart = Number(track.dataset.rangeStart); const span = Number(track.dataset.rangeEnd) - rangeStart;
  const element = ghost || Object.assign(document.createElement('span'), { className: 'timeline-ghost' });
  element.style.left = `${((hour * 60 - rangeStart) / span) * 100}%`; element.style.width = `${(60 / span) * 100}%`;
  element.textContent = `+ ${start}`;
  if (element.parentElement !== track) track.append(element);
}

function findReservationByKey(key) { return allReservations().find(item => reservationClockKey(item) === key); }

function openReservationDetails(reservation) {
  if (!reservation) return;
  state.selectedRoomId = reservation.roomId;
  openSlotDetails({ reservation });
}

function handleTimelineClick(event) {
  const block = event.target.closest('[data-timeline-reservation]');
  if (block) return openReservationDetails(findReservationByKey(block.dataset.timelineReservation));
  const roomButton = event.target.closest('[data-room-id]');
  if (roomButton) return openDrawer(roomButton.dataset.roomId);
  const track = event.target.closest('[data-track-room]'); if (!track) return;
  const room = roomById(track.dataset.trackRoom); if (!room) return;
  state.selectedRoomId = room.id;
  if (room.status === 'blocked') return openSlotDetails({ isBlocked: true });
  const hour = timelineHourAt(track, event.clientX);
  openReservationDialog({ roomId: room.id, date: state.selectedDate, start: `${String(hour).padStart(2, '0')}:00` });
}

// ---------- Visão geral: indicadores, quadro de salas e agenda ----------
function isSelectedDateToday() { return state.selectedDate === toDateInput(new Date()); }
function nowMinutes() { const now = new Date(); return now.getHours() * 60 + now.getMinutes(); }
function formatMinutes(total) {
  const minutes = Math.max(0, Math.round(total)); const hours = Math.floor(minutes / 60); const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours}h${String(rest).padStart(2, '0')}` : `${hours}h`;
}

// First full hour from which the room is free for at least one hour (used by "Reservar").
function firstFreeHour(roomId) {
  const reservations = roomReservations(roomId);
  const from = isSelectedDateToday() ? Math.max(8, Math.ceil(nowMinutes() / 60)) : 8;
  for (let hour = from; hour < 22; hour += 1) {
    const start = `${String(hour).padStart(2, '0')}:00`;
    if (!reservations.some(item => reservationOverlapsSlot(item, start))) return start;
  }
  return null;
}

function roomOverview(room) {
  const reservations = roomReservations(room.id).sort((a, b) => a.start.localeCompare(b.start));
  const today = isSelectedDateToday(); const minutes = nowMinutes();
  const blocked = room.status === 'blocked';
  const active = today ? reservations.filter(item => timeInMinutes(item.start) <= minutes && timeInMinutes(item.end) > minutes) : [];
  const upcoming = today ? reservations.filter(item => timeInMinutes(item.start) > minutes) : reservations;
  const group = blocked ? 'blocked' : today ? (active.length ? 'busy' : 'free') : (reservations.length ? 'booked' : 'free');
  return { room, reservations, active, next: upcoming[0] || null, upcoming, blocked, group };
}

function roomNumber(room) { const match = String(room.name).match(/\d+/); return match ? match[0].padStart(2, '0') : String(room.name).slice(0, 2).toUpperCase(); }

const ROOM_GROUPS = {
  today: { free: 'Livres', busy: 'Em uso', blocked: 'Bloqueadas' },
  other: { free: 'Livres', booked: 'Com reservas', blocked: 'Bloqueadas' },
};
const ROOM_PILLS = { free: 'Livre', busy: 'Em uso', booked: 'Reservada', blocked: 'Bloqueada' };

function overviewRange() { return timelineRange(state.rooms.flatMap(room => roomReservations(room.id))); }

const ROOM_STATUS = { free: 'Disponível', busy: 'Em uso', booked: 'Com reservas', blocked: 'Bloqueada' };

function freeSlotsLeft(info) {
  if (info.blocked) return 0;
  const fromHour = isSelectedDateToday() ? new Date().getHours() : 0;
  return TIMES.filter(start => Number(start.slice(0, 2)) >= fromHour && !info.reservations.some(item => reservationOverlapsSlot(item, start))).length;
}

function cardDayBar(info, range) {
  const span = range.end - range.start;
  const percent = minutes => ((Math.min(range.end, Math.max(range.start, minutes)) - range.start) / span) * 100;
  const segments = info.reservations.map(item => {
    const start = timeInMinutes(item.start); const end = timeInMinutes(item.end);
    if (end <= range.start || start >= range.end) return '';
    const phase = ReservationClock.timing(item)?.phase || 'upcoming';
    return `<i class="rc-seg ${originKey(item.origin)} ${phase}" style="left:${percent(start)}%;width:${percent(end) - percent(start)}%"></i>`;
  }).join('');
  const nowPercent = timelineNowPercent(range);
  const now = nowPercent === null ? '' : `<i class="rc-past" style="width:${nowPercent}%"></i><i class="rc-now" style="left:${nowPercent}%"></i>`;
  const label = hour => `${String(hour).padStart(2, '0')}h`;
  return `<span class="rc-day" aria-hidden="true"><span class="rc-track">${now}${segments}</span><span class="rc-scale"><span>${label(range.start / 60)}</span><span>${label(Math.round((range.start + range.end) / 120))}</span><span>${label(range.end / 60)}</span></span></span>`;
}

function roomRow(info, range) {
  const { room, active, next, reservations, group } = info; const today = isSelectedDateToday();
  let info1 = ''; let extra = '';
  if (group === 'busy') {
    const current = active[0]; const start = timeInMinutes(current.start); const end = timeInMinutes(current.end);
    const progress = Math.min(100, Math.max(0, ((nowMinutes() - start) / (end - start)) * 100));
    info1 = `<strong>${escapeHtml(current.name)}</strong><span>${escapeHtml(current.start)} às ${escapeHtml(current.end)} · faltam <b data-remaining="${end}">${formatMinutes(end - nowMinutes())}</b></span>`;
    extra = `<span class="rc-progress" data-progress-start="${start}" data-progress-end="${end}"><span style="width:${progress}%"></span></span>`;
  } else if (group === 'free') {
    info1 = today
      ? (next ? `<strong>Livre até ${escapeHtml(next.start)}</strong><span>Próxima: ${escapeHtml(next.name)}</span>` : '<strong>Livre o resto do dia</strong><span>Nenhuma outra reserva hoje</span>')
      : '<strong>Livre o dia todo</strong><span>Nenhuma reserva nesta data</span>';
  } else if (group === 'booked') {
    info1 = `<strong>Próxima: ${escapeHtml(reservations[0].start)} às ${escapeHtml(reservations[0].end)}</strong><span>${escapeHtml(reservations[0].name)}${reservations.length > 1 ? ` · +${reservations.length - 1}` : ''}</span>`;
  } else {
    info1 = '<strong>Sala bloqueada</strong><span>Indisponível para novas reservas</span>';
  }
  const slots = freeSlotsLeft(info);
  const slotsText = group === 'blocked' ? 'Sem horários' : `${slots} ${slots === 1 ? 'horário livre' : 'horários livres'}${today ? ' hoje' : ''}`;
  const canBook = group !== 'blocked' && firstFreeHour(room.id);
  const hidden = state.roomFilter !== 'all' && state.roomFilter !== group ? ' hidden' : '';
  return `<article class="rc is-${group}"${hidden}>
    <button class="rc-hit" type="button" data-room-id="${room.id}" aria-label="${escapeHtml(room.name)}: ver horários"></button>
    <span class="rc-head"><span class="rc-icon">${roomIcon()}</span><span class="rc-status"><i></i>${ROOM_STATUS[group]}</span></span>
    <h3 class="rc-name">${escapeHtml(room.name)}</h3>
    <p class="rc-info">${info1}</p>
    ${extra}
    ${cardDayBar(info, range)}
    <span class="rc-foot"><span class="rc-slots">${clockIcon()}${slotsText}</span>
      <span class="rc-actions">${canBook ? `<button class="rc-book" type="button" data-quick-book="${room.id}" aria-label="Reservar ${escapeHtml(room.name)}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Reservar</button>` : ''}<span class="rc-arrow" aria-hidden="true">${chevronIcon()}</span></span></span>
  </article>`;
}

function renderBoard(infos) {
  if (!elements.roomsBoard) return;
  const groups = ROOM_GROUPS[isSelectedDateToday() ? 'today' : 'other'];
  if (state.roomFilter !== 'all' && !groups[state.roomFilter]) state.roomFilter = 'all';
  const counts = infos.reduce((all, info) => ({ ...all, [info.group]: (all[info.group] || 0) + 1 }), {});
  elements.roomFilters.innerHTML = [['all', 'Todas', infos.length], ...Object.entries(groups).map(([key, label]) => [key, label, counts[key] || 0])]
    .map(([key, label, count]) => `<button type="button" class="dx-tab" data-room-filter="${key}" aria-pressed="${state.roomFilter === key}">${label}<span>${count}</span></button>`).join('');
  if (!infos.length) { elements.roomsBoard.innerHTML = '<p class="board-empty">Nenhuma sala cadastrada.</p>'; return; }
  const range = overviewRange();
  elements.roomsBoard.innerHTML = infos.map(info => roomRow(info, range)).join('');
}

function renderAgenda() {
  if (!elements.agendaList) return;
  const today = isSelectedDateToday(); const minutes = nowMinutes();
  let items = state.rooms.flatMap(room => roomReservations(room.id)).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  if (today) items = items.filter(item => timeInMinutes(item.end) > minutes);
  elements.agendaTitle.textContent = today ? 'Próximas reservas' : `Reservas de ${formatDate(state.selectedDate, { day: '2-digit', month: 'short' })}`;
  elements.agendaCount.textContent = items.length ? String(items.length) : '';
  if (!items.length) { elements.agendaList.innerHTML = `<li class="dx-agenda-empty"><svg viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14v15H5z"/></svg>${today ? 'Nada mais agendado para hoje.' : 'Nenhuma reserva neste dia.'}</li>`; return; }
  elements.agendaList.innerHTML = items.slice(0, 6).map(item => {
    const live = today && timeInMinutes(item.start) <= minutes;
    return `<li class="dx-agenda-item ${live ? 'is-live' : ''}"><button type="button" data-agenda-key="${escapeHtml(reservationClockKey(item))}"><span class="dx-time ${originKey(item.origin)}"><strong>${escapeHtml(item.start)}</strong><small>${escapeHtml(item.end)}</small></span><span class="dx-agenda-body"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(roomById(item.roomId)?.name || 'Sala removida')} · ${originLabel(item.origin)}</small></span>${live ? '<span class="dx-live">Agora</span>' : ''}</button></li>`;
  }).join('') + (items.length > 6 ? `<li class="dx-agenda-more">+${items.length - 6} reservas neste dia</li>` : '');
}

function renderKpis(infos) {
  const today = isSelectedDateToday();
  const activeRooms = infos.filter(info => !info.blocked); const blockedCount = infos.length - activeRooms.length;
  const free = activeRooms.filter(info => info.group === 'free').length; const used = activeRooms.length - free;
  const reservations = infos.flatMap(info => info.reservations);
  const students = reservations.filter(item => item.origin === 'student').length;
  const hour = new Date().getHours(); const name = (elements.currentUserName?.textContent || '').trim().split(/\s+/)[0];
  elements.greetingTitle.textContent = `${hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'}${name ? `, ${name}` : ''}`;
  elements.heroSub.textContent = `${today ? 'Hoje, ' : ''}${formatDate(state.selectedDate)}${blockedCount ? ` · ${blockedCount} ${blockedCount === 1 ? 'sala bloqueada' : 'salas bloqueadas'}` : ''}`;
  elements.kpiFreeLabel.textContent = today ? 'Livres agora' : 'Livres o dia todo';
  elements.availableCount.textContent = String(free);
  elements.kpiFreeTotal.textContent = ` / ${activeRooms.length}`;
  elements.kpiBusyLabel.textContent = today ? 'Em uso agora' : 'Com reserva';
  elements.kpiBusy.textContent = String(used);
  elements.kpiBookings.textContent = String(reservations.length);
  elements.kpiBookingsHint.textContent = students ? ` · ${students} pelo portal` : '';
  const open = 8 * 60; const close = 18 * 60;
  const bookedMinutes = activeRooms.reduce((sum, info) => {
    let total = 0;
    for (let minute = open; minute < close; minute += 10) if (info.reservations.some(item => timeInMinutes(item.start) <= minute && timeInMinutes(item.end) > minute)) total += 10;
    return sum + total;
  }, 0);
  const usage = activeRooms.length ? Math.round((bookedMinutes / (activeRooms.length * (close - open))) * 100) : 0;
  elements.kpiUsage.textContent = `${usage}%`;
  elements.kpiUsageRing?.setAttribute('stroke-dasharray', `${usage} 100`);
}

function renderOverview() {
  if (!elements.roomsBoard) return;
  const infos = state.rooms.map(roomOverview);
  renderKpis(infos); renderBoard(infos); renderAgenda();
}

function updateBoardProgress() {
  if (!elements.roomsBoard) return;
  const minutes = nowMinutes();
  elements.roomsBoard.querySelectorAll('[data-remaining]').forEach(node => { node.textContent = formatMinutes(Number(node.dataset.remaining) - minutes); });
  elements.roomsBoard.querySelectorAll('[data-progress-start]').forEach(bar => {
    const start = Number(bar.dataset.progressStart); const end = Number(bar.dataset.progressEnd);
    bar.firstElementChild.style.width = `${Math.min(100, Math.max(0, ((minutes - start) / (end - start)) * 100))}%`;
  });
  const position = timelineNowPercent(overviewRange());
  if (position === null) return;
  elements.roomsBoard.querySelectorAll('.rc-now').forEach(node => { node.style.left = `${position}%`; });
  elements.roomsBoard.querySelectorAll('.rc-past').forEach(node => { node.style.width = `${position}%`; });
}

function shiftSelectedDate(days) {
  const date = new Date(`${state.selectedDate}T12:00:00`); date.setDate(date.getDate() + days);
  setSelectedDate(toDateInput(date));
}
function setSelectedDate(value) {
  if (!value || value === state.selectedDate) return;
  elements.selectedDate.value = value;
  elements.selectedDate.dispatchEvent(new Event('change', { bubbles: true }));
}

function setUserMenu(open) {
  if (!elements.userMenu) return;
  elements.userMenu.hidden = !open; elements.userMenuButton.setAttribute('aria-expanded', String(open));
  if (open) elements.userMenu.querySelector('button')?.focus();
}

function setSidebarCollapsed(collapsed) {
  elements.adminApp.classList.toggle('sidebar-collapsed', collapsed);
  elements.sidebarCollapse?.setAttribute('aria-pressed', String(collapsed));
  const label = collapsed ? 'Expandir menu' : 'Recolher menu';
  elements.sidebarCollapse?.setAttribute('aria-label', label); elements.sidebarCollapse?.setAttribute('title', label);
  try { localStorage.setItem('gestao-salas-sidebar', collapsed ? 'collapsed' : 'expanded'); } catch {}
}

function bindOverviewEvents() {
  elements.roomsBoard?.addEventListener('click', event => {
    const quick = event.target.closest('[data-quick-book]');
    if (quick) { const roomId = Number(quick.dataset.quickBook); state.selectedRoomId = roomId; return openReservationDialog({ roomId, date: state.selectedDate, start: firstFreeHour(roomId) || '08:00' }); }
    if (event.target.closest('[data-timeline-reservation], [data-track-room]')) return handleTimelineClick(event);
    const tile = event.target.closest('[data-room-id]'); if (tile) openDrawer(tile.dataset.roomId);
  });
  elements.roomsBoard?.addEventListener('mousemove', handleTimelineHover);
  elements.roomsBoard?.addEventListener('mouseleave', () => document.querySelector('.timeline-ghost')?.remove());
  elements.roomFilters?.addEventListener('click', event => {
    const chip = event.target.closest('[data-room-filter]'); if (!chip) return;
    state.roomFilter = chip.dataset.roomFilter; renderOverview();
  });
  document.getElementById('openAllReservations')?.addEventListener('click', () => switchView('reservations'));
  elements.agendaList?.addEventListener('click', event => {
    const item = event.target.closest('[data-agenda-key]'); if (item) openReservationDetails(findReservationByKey(item.dataset.agendaKey));
  });
  document.getElementById('datePrevious')?.addEventListener('click', () => shiftSelectedDate(-1));
  document.getElementById('dateNext')?.addEventListener('click', () => shiftSelectedDate(1));
  document.getElementById('dateToday')?.addEventListener('click', () => setSelectedDate(toDateInput(new Date())));
  elements.userMenuButton?.addEventListener('click', () => setUserMenu(elements.userMenu.hidden));
  elements.userMenu?.addEventListener('click', event => { if (event.target.closest('[role="menuitem"]')) setUserMenu(false); });
  document.getElementById('sidebarLogout')?.addEventListener('click', logout);
  document.addEventListener('click', event => { if (elements.userMenu && !elements.userMenu.hidden && !event.target.closest('.sidebar-footer')) setUserMenu(false); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && elements.userMenu && !elements.userMenu.hidden) { setUserMenu(false); elements.userMenuButton.focus(); } });
  elements.sidebarCollapse?.addEventListener('click', () => setSidebarCollapsed(!elements.adminApp.classList.contains('sidebar-collapsed')));
  let collapsed = false; try { collapsed = localStorage.getItem('gestao-salas-sidebar') === 'collapsed'; } catch {}
  setSidebarCollapsed(collapsed);
}

function renderManagement() {
  elements.managementGrid.innerHTML = state.rooms.map(room => {
    const total = allReservations().filter(item => item.roomId === room.id).length; const blocked = room.status === 'blocked';
    return `<article class="management-card ${blocked ? 'blocked' : ''}"><div class="management-card-top"><span class="room-icon">${roomIcon()}</span><span class="status-badge ${blocked ? 'blocked' : 'available'}">${blocked ? 'Bloqueada' : 'Ativa'}</span></div><h3>${escapeHtml(room.name)}</h3><p>${roomCapacityText(room)}</p><div class="management-card-footer"><span>${total} ${total === 1 ? 'ocupação cadastrada' : 'ocupações cadastradas'}</span><button class="mini-button" type="button" data-edit-room="${room.id}" aria-label="Editar ${escapeHtml(room.name)}">${editIcon()}</button></div></article>`;
  }).join('');
}

function openDrawer(roomId) {
  state.selectedRoomId = Number(roomId); const room = roomById(roomId); if (!room) return;
  elements.drawerTitle.textContent = room.name;
  const today = isSelectedDateToday();
  const dayLabel = formatDate(state.selectedDate); elements.drawerDate.textContent = today ? `Hoje · ${dayLabel}` : dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
  elements.drawerSubtitle.textContent = roomCapacityText(room);
  renderTimeSlots(); elements.drawerBackdrop.hidden = false; requestAnimationFrame(() => elements.scheduleDrawer.classList.add('open'));
  elements.scheduleDrawer.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
}

function closeDrawer() { elements.scheduleDrawer.classList.remove('open'); elements.scheduleDrawer.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; setTimeout(() => { elements.drawerBackdrop.hidden = true; }, 220); }

function renderTimeSlots() {
  const room = roomById(state.selectedRoomId); if (!room) return;
  const reservations = roomReservations(state.selectedRoomId).sort((a, b) => a.start.localeCompare(b.start));
  const info = roomOverview(room); const today = isSelectedDateToday(); const minutes = nowMinutes();
  const blocked = room.status === 'blocked';
  // Consecutive hours held by the same reservation are shown as a single row.
  const segments = [];
  TIMES.forEach(start => {
    const reservation = reservations.find(item => reservationOverlapsSlot(item, start)) || null;
    const previous = segments[segments.length - 1];
    if (reservation && previous?.reservation === reservation) previous.end = nextHour(start);
    else segments.push({ start, end: nextHour(start), reservation });
  });
  const freeLeft = freeSlotsLeft(info);
  const status = { free: ['free', today ? 'Livre agora' : 'Sem reservas'], busy: ['busy', 'Em uso agora'], booked: ['booked', 'Com reservas'], blocked: ['blocked', 'Bloqueada'] }[info.group];
  elements.drawerStats.innerHTML = `<span class="sd-chip ${status[0]}"><i></i>${status[1]}</span><span class="sd-chip">${blocked ? 'Sem horários' : `${freeLeft} ${freeLeft === 1 ? 'horário livre' : 'horários livres'}${today ? ' hoje' : ''}`}</span><span class="sd-chip">${reservations.length} ${reservations.length === 1 ? 'reserva' : 'reservas'}</span>`;
  elements.drawerDayBar.innerHTML = cardDayBar(info, overviewRange());
  elements.drawerNewReservation.hidden = blocked;

  elements.timeSlots.innerHTML = segments.map(({ start, end, reservation }) => {
    const startMin = timeInMinutes(reservation ? reservation.start : start); const endMin = timeInMinutes(reservation ? reservation.end : end);
    const past = today && endMin <= minutes; const live = today && startMin <= minutes && endMin > minutes;
    const hour = `<span class="sd-hour"><strong>${escapeHtml(reservation ? reservation.start : start)}</strong><small>${escapeHtml(reservation ? reservation.end : end)}</small></span>`;
    const state_ = `${past ? ' is-past' : ''}${live ? ' is-live' : ''}`;
    if (reservation) {
      const origin = originKey(reservation.origin); const duration = formatMinutes(endMin - startMin);
      const who = origin === 'institutional' ? escapeHtml(reservation.source || 'Grade acadêmica') : origin === 'student' ? `RA ${escapeHtml(reservation.ra || '—')}${reservation.participants ? ` · ${reservation.participants} pessoas` : ''}` : escapeHtml(reservation.email || 'Reserva da administração');
      const progress = live ? `<span class="sd-progress"><span style="width:${Math.min(100, ((minutes - startMin) / (endMin - startMin)) * 100)}%"></span></span><span class="sd-left">faltam ${formatMinutes(endMin - minutes)}</span>` : '';
      const attr = origin === 'institutional' ? `data-institutional-id="${escapeHtml(reservation.id)}"` : `data-reservation-id="${escapeHtml(reservation.id)}"`;
      return `<li class="sd-row${state_}">${hour}<button class="time-slot sd-event ${origin}" type="button" ${attr} data-slot-start="${start}" aria-label="Ver detalhes de ${escapeHtml(reservation.name)}"><span class="sd-event-top"><span class="sd-origin">${originLabel(reservation.origin)}</span>${live ? '<span class="sd-live">Agora</span>' : `<span class="sd-duration">${duration}</span>`}</span><strong>${escapeHtml(reservation.name)}</strong><small>${who}</small>${progress}<span class="sd-more">Ver detalhes<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></span></button></li>`;
    }
    if (blocked) return `<li class="sd-row" data-blocked-row>${hour}<button class="time-slot sd-blocked" type="button" data-blocked-slot="${start}"><strong>Sala bloqueada</strong><small>Indisponível para novas reservas</small></button></li>`;
    if (past) return `<li class="sd-row is-past" data-past-start="${start}" data-past-end="${end}">${hour}<div class="sd-free is-past"><span>Horário encerrado</span></div></li>`;
    return `<li class="sd-row${state_}">${hour}<button class="time-slot sd-free" type="button" data-free-time="${start}" aria-label="Reservar das ${start} às ${end}"><span class="sd-free-text">${live ? 'Livre agora' : 'Livre'}</span><span class="sd-free-cta"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Reservar ${start}</span></button></li>`;
  }).join('');
  // Merge consecutive past free hours into one compact row.
  [...elements.timeSlots.querySelectorAll('[data-past-start]')].forEach(row => {
    const previous = row.previousElementSibling;
    if (!previous?.dataset.pastStart) return;
    previous.dataset.pastEnd = row.dataset.pastEnd; row.remove();
    previous.querySelector('.sd-hour').innerHTML = `<strong>${previous.dataset.pastStart}</strong><small>${previous.dataset.pastEnd}</small>`;
    previous.querySelector('.sd-free span').textContent = 'Horários encerrados';
  });
  const blockedRows = [...elements.timeSlots.querySelectorAll('[data-blocked-row]')];
  if (blockedRows.length > 1) {
    blockedRows[0].querySelector('.sd-hour').innerHTML = `<strong>${TIMES[0]}</strong><small>${nextHour(TIMES[TIMES.length - 1])}</small>`;
    blockedRows[0].querySelector('.sd-blocked small').textContent = 'O dia inteiro está indisponível para novas reservas';
    blockedRows.slice(1).forEach(row => row.remove());
  }
  const liveRow = elements.timeSlots.querySelector('.is-live');
  const body = elements.timeSlots.closest('.drawer-body');
  const scroll = () => { if (body) body.scrollTop = liveRow ? Math.max(0, liveRow.offsetTop - body.clientHeight / 3) : 0; };
  scroll(); setTimeout(scroll, 60);
}

function openSlotDetails({ reservation = null, slotStart = null, isBlocked = false } = {}) {
  const room = roomById(state.selectedRoomId) || (reservation ? roomById(reservation.roomId) : null);
  const date = (reservation && reservation.date) || state.selectedDate;
  const startSlot = slotStart || (reservation ? reservation.start.slice(0, 2) + ':00' : '08:00');
  const endSlot = nextHour(startSlot);

  elements.editFromSlotDetails.hidden = true;
  elements.editFromSlotDetails.onclick = null;

  if (isBlocked) {
    elements.slotDetailsKicker.textContent = 'Sala Bloqueada';
    elements.slotDetailsTitle.textContent = `${room?.name || 'Ambiente'} - Bloqueada`;
    elements.slotDetailsBody.innerHTML = `
      <div class="slot-details-hero blocked">
        <div class="slot-details-badge-wrap">
          <span class="status-badge blocked"><i class="dot amber"></i>Bloqueada</span>
          <span class="details-pill">Indisponível</span>
        </div>
        <h3 class="slot-details-main-title">${escapeHtml(room?.name || 'Sala')} - Bloqueada pela Administração</h3>
        <p class="slot-details-subtitle">Este espaço acadêmico está bloqueado e indisponível para novos agendamentos nesta data.</p>
      </div>
      <div class="slot-details-grid">
        <div class="slot-detail-item">
          <span class="slot-detail-label">Ambiente</span>
          <strong class="slot-detail-value">${escapeHtml(room?.name || '')}</strong>
          <small>${roomCapacityText(room)}</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Data</span>
          <strong class="slot-detail-value">${formatDate(date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</strong>
          <small>Data selecionada</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Faixa Horária</span>
          <strong class="slot-detail-value">${startSlot} às ${endSlot}</strong>
          <small>Horário indisponível</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Status</span>
          <strong class="slot-detail-value" style="color: #ea580c;">Bloqueada</strong>
          <small>Requer liberação pela administração</small>
        </div>
      </div>
    `;
    elements.slotDetailsDialog.showModal();
    return;
  }

  if (!reservation) return;

  const isInst = reservation.origin === 'institutional';
  const duration = formatDurationText(reservation.start, reservation.end);

  if (isInst) {
    elements.slotDetailsKicker.textContent = 'Ensalamento Acadêmico';
    elements.slotDetailsTitle.textContent = 'Detalhes da Ocupação';
    elements.slotDetailsBody.innerHTML = `
      <div class="slot-details-hero institutional">
        <div class="slot-details-badge-wrap">
          <span class="status-badge occupied"><i class="dot red"></i>Ocupada</span>
          <span class="details-pill">Ensalamento Institucional</span>
        </div>
        <h3 class="slot-details-main-title">${escapeHtml(reservation.name)}</h3>
        <p class="slot-details-subtitle">Horário reservado pela programação letiva oficial da Faculdade Medicina do Sertão.</p>
      </div>
      <div class="slot-details-grid">
        <div class="slot-detail-item">
          <span class="slot-detail-label">Ambiente</span>
          <strong class="slot-detail-value">${escapeHtml(room?.name || 'Sala')}</strong>
          <small>${roomCapacityText(room)}</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Data</span>
          <strong class="slot-detail-value">${formatDate(reservation.date || date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</strong>
          <small>Dia da aula / atividade</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Horário de Realização</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.start)} às ${escapeHtml(reservation.end)}</strong>
          <small>${duration ? `Duração: ${duration}` : 'Horário oficial'}</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Faixa no Painel</span>
          <strong class="slot-detail-value">${startSlot} às ${endSlot}</strong>
          <small>Horário selecionado</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Origem / Referência</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.source || 'Grade Curricular')}</strong>
          <small>Fonte: Ensalamento Institucional</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Disponibilidade</span>
          <strong class="slot-detail-value" style="color: var(--red);">Indisponível</strong>
          <small>Espaço em uso acadêmico</small>
        </div>
      </div>
    `;
  } else {
    elements.slotDetailsKicker.textContent = reservation.origin === 'student' ? 'Portal do Aluno' : 'Administração';
    elements.slotDetailsTitle.textContent = 'Detalhes da Reserva';
    elements.slotDetailsBody.innerHTML = `
      <div class="slot-details-hero student">
        <div class="slot-details-badge-wrap">
          <span class="status-badge occupied"><i class="dot red"></i>Reservada</span>
          <span class="details-pill">${reservation.origin === 'student' ? 'Portal do Aluno' : 'Administração'}</span>
        </div>
        <h3 class="slot-details-main-title">${escapeHtml(reservation.name)}</h3>
        <p class="slot-details-subtitle">Reserva agendada para uso do espaço acadêmico.</p>
      </div>
      <div class="slot-details-grid">
        <div class="slot-detail-item">
          <span class="slot-detail-label">Solicitante</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.name)}</strong>
          <small>Responsável pelo agendamento</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">RA</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.ra || 'Não informado')}</strong>
          <small>Registro Acadêmico</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">E-mail</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.email || 'Não informado')}</strong>
          <small>Contato</small>
        </div>
        ${reservation.participants ? `<div class="slot-detail-item"><span class="slot-detail-label">Quantidade de alunos</span><strong class="slot-detail-value">${escapeHtml(reservation.participants)} alunos</strong><small>${reservation.participantRas ? `RAs: ${reservation.participantRas.map(escapeHtml).join(', ')}` : 'Total de participantes do grupo'}</small></div>` : ''}
        <div class="slot-detail-item">
          <span class="slot-detail-label">Ambiente</span>
          <strong class="slot-detail-value">${escapeHtml(room?.name || 'Sala')}</strong>
          <small>${roomCapacityText(room)}</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Data</span>
          <strong class="slot-detail-value">${formatDate(reservation.date || date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</strong>
          <small>Dia reservado</small>
        </div>
        <div class="slot-detail-item">
          <span class="slot-detail-label">Horário</span>
          <strong class="slot-detail-value">${escapeHtml(reservation.start)} às ${escapeHtml(reservation.end)}</strong>
          <small>${duration ? `Duração: ${duration}` : 'Período agendado'}</small>
        </div>
      </div>
    `;

    if (allReservations().some(item => item.id === reservation.id)) {
      elements.editFromSlotDetails.hidden = false;
      elements.editFromSlotDetails.onclick = () => {
        elements.slotDetailsDialog.close();
        openReservationDialog({ reservation });
      };
    }
  }

  elements.editFromSlotDetails.hidden = false;
  elements.editFromSlotDetails.onclick = () => { elements.slotDetailsDialog.close(); openReservationDialog({ reservation }); };
  elements.slotDetailsDialog.showModal();
}

function fillRoomOptions() {
  const activeRooms = state.rooms.filter(room => room.status === 'active');
  elements.reservationRoom.innerHTML = activeRooms.map(room => `<option value="${room.id}">${escapeHtml(room.name)}</option>`).join('');
}

function updateAdminDurationDisplay() {
  if (!elements.reservationDurationText || !elements.reservationDurationInfo) return;
  const start = elements.reservationStart.value;
  const end = elements.reservationEnd.value;
  if (!start || !end) {
    elements.reservationDurationText.textContent = 'Informe os horários inicial e final';
    elements.reservationDurationInfo.classList.remove('invalid');
    return;
  }
  const startMin = timeInMinutes(start);
  const endMin = timeInMinutes(end);
  if (endMin <= startMin) {
    elements.reservationDurationText.textContent = 'O horário final deve ser posterior ao inicial';
    elements.reservationDurationInfo.classList.add('invalid');
    return;
  }
  elements.reservationDurationInfo.classList.remove('invalid');
  const durationText = formatDurationText(start, end);
  elements.reservationDurationText.textContent = `Duração: ${durationText}`;
}

function openReservationDialog({ reservation = null, roomId = null, date = null, start = null } = {}) {
  fillRoomOptions();
  elements.reservationForm.reset();
  elements.formError.hidden = true;
  elements.reservationId.value = reservation?.id || '';
  elements.reservationOrigin.value = reservation?.origin || 'admin';
  elements.reservationOrigin.disabled = Boolean(reservation);
  elements.reservationSource.value = reservation?.source || '';
  elements.reservationSourceField.hidden = elements.reservationOrigin.value !== 'institutional';

  const targetRoom = reservation?.roomId || roomId || state.selectedRoomId || state.rooms.find(room => room.status === 'active')?.id;
  elements.reservationRoom.value = String(targetRoom || '');
  elements.reservationDate.value = reservation?.date || date || state.selectedDate;

  const initialStart = reservation?.start || start || '08:00';
  const initialEnd = reservation?.end || (start ? addHours(start, 1) : '09:00');
  elements.reservationStart.value = initialStart;
  elements.reservationEnd.value = initialEnd;
  updateAdminDurationDisplay();

  elements.reservationName.value = reservation?.name || '';
  elements.reservationRa.value = reservation?.ra || '';
  elements.reservationEmail.value = reservation?.email || '';
  elements.dialogKicker.textContent = reservation ? 'Detalhes da reserva' : 'Novo agendamento';
  elements.dialogTitle.textContent = reservation ? 'Editar reserva' : 'Reservar sala';
  elements.deleteReservationButton.hidden = !reservation;
  elements.reservationDialog.showModal();
  setTimeout(() => elements.reservationName.focus(), 50);
}

function validateReservation(data) {
  if (!data.name || !data.roomId || !data.date || !data.start || !data.end) return 'Preencha todos os campos obrigatórios.';
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) return 'Informe um e-mail válido.';
  if (!isWeekday(data.date)) return 'As reservas são permitidas apenas de segunda a sexta-feira.';
  if (roomById(data.roomId)?.status !== 'active') return 'A sala selecionada está bloqueada.';

  const startMin = timeInMinutes(data.start);
  const endMin = timeInMinutes(data.end);
  if (endMin <= startMin) return 'O horário final deve ser posterior ao horário inicial.';
  if (endMin - startMin < 15) return 'A reserva deve ter duração mínima de 15 minutos.';

  if (data.origin === 'student') {
    if (!data.ra) return 'Preencha o RA para reservas de alunos.';
    const requestedHours = reservationHours(data);
    const alreadyReserved = studentHoursOnRoom(data.ra, data.roomId, data.date, data.id);
    if (alreadyReserved + requestedHours > 2) return `Cada aluno pode reservar no máximo 2 horas por dia na mesma sala. Este RA já possui ${alreadyReserved}h reservada${alreadyReserved === 1 ? '' : 's'} nessa sala.`;
  }

  const conflict = allReservations().find(item =>
    item.id !== data.id &&
    item.roomId === data.roomId &&
    item.date === data.date &&
    timeInMinutes(item.start) < endMin &&
    timeInMinutes(item.end) > startMin
  );
  if (conflict) {
    return `Conflito de horário: a sala já está ocupada por "${conflict.name}" das ${conflict.start} às ${conflict.end}.`;
  }
  return '';
}

async function saveReservation(event) {
  event.preventDefault();
  const data = {
    id: elements.reservationId.value || crypto.randomUUID(),
    roomId: Number(elements.reservationRoom.value),
    date: elements.reservationDate.value,
    start: elements.reservationStart.value,
    end: elements.reservationEnd.value,
    name: elements.reservationName.value.trim(),
    ra: elements.reservationRa.value.trim(),
    email: elements.reservationEmail.value.trim(),
    origin: elements.reservationOrigin.value,
    source: elements.reservationSource.value.trim()
  };
  const error = validateReservation(data);
  if (error) return showFormError(elements.formError, error);
  const records = data.origin === 'institutional' ? state.institutional : state.reservations;
  const index = records.findIndex(item => item.id === data.id);
  const submitButton = elements.reservationForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    const response = await fetch('/api/reservations', {
      method: index >= 0 ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível salvar a reserva no banco online.');
    const saved = json.data || data;
    if (index >= 0) records[index] = saved;
    else records.push(saved);
    persistReservations();
    elements.reservationDialog.close();
    state.selectedDate = saved.date;
    elements.selectedDate.value = saved.date;
    renderAll();
    if (elements.scheduleDrawer.classList.contains('open')) openDrawer(saved.roomId);
    showToast(index >= 0 ? 'Reserva atualizada e sincronizada.' : 'Reserva confirmada e sincronizada.');
  } catch (error) {
    showFormError(elements.formError, error.message);
  } finally {
    submitButton.disabled = false;
  }
}

async function deleteCurrentReservation() {
  const id = elements.reservationId.value; if (!id || !window.confirm('Deseja cancelar esta reserva?')) return;
  try {
    const response = await fetch(`/api/reservations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível cancelar a reserva online.');
    state.reservations = state.reservations.filter(item => item.id !== id);
    state.institutional = state.institutional.filter(item => item.id !== id);
    persistReservations(); elements.reservationDialog.close(); renderAll();
    if (elements.scheduleDrawer.classList.contains('open')) renderTimeSlots();
    showToast('Reserva cancelada e sincronizada.');
  } catch (error) {
    showFormError(elements.formError, error.message);
  }
}

const RESERVATION_SORTERS = {
  date: item => `${item.date}${item.start}`,
  room: item => (roomById(item.roomId)?.name || '').toLocaleLowerCase('pt-BR'),
  name: item => String(item.name || '').toLocaleLowerCase('pt-BR'),
};

function filteredReservations() {
  const query = elements.reservationSearch.value.trim().toLocaleLowerCase('pt-BR');
  const period = elements.reservationPeriod?.value || 'upcoming'; const origin = elements.reservationOriginFilter?.value || '';
  const today = toDateInput(new Date());
  const { key, dir } = state.reservationSort; const sign = dir === 'desc' ? -1 : 1; const sorter = RESERVATION_SORTERS[key] || RESERVATION_SORTERS.date;
  return allReservations().filter(item => {
    if (origin && originKey(item.origin) !== origin) return false;
    if (period === 'today' && item.date !== today) return false;
    if (period === 'upcoming' && item.date < today) return false;
    if (period === 'past' && item.date >= today) return false;
    const room = roomById(item.roomId)?.name || '';
    return !query || [room, item.name, item.ra, item.email, item.date, item.source].some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(query));
  }).sort((a, b) => sign * (sorter(a).localeCompare(sorter(b), 'pt-BR') || `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`)));
}

function renderReservations() {
  const filtered = filteredReservations();
  elements.reservationsEmpty.hidden = filtered.length > 0;
  if (elements.reservationCount) elements.reservationCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'reserva' : 'reservas'}`;
  if (!filtered.length) { elements.reservationsCards.innerHTML = ''; return; }
  const visible = filtered.slice(0, 250);
  const { key: sortKey, dir } = state.reservationSort;
  const th = (key, label) => `<th scope="col" aria-sort="${key === sortKey ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sort-button" data-sort="${key}">${label}<span class="sort-icon" aria-hidden="true">${key === sortKey ? (dir === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>`;
  const weekday = date => new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(new Date(`${date}T12:00:00`)).replace('.', '');
  const rows = visible.map(item => {
    const institutional = item.origin === 'institutional'; const ending = ReservationClock.timing(item)?.ending; const key = reservationClockKey(item);
    const detail = institutional ? `Fonte: ${escapeHtml(item.source || 'Ensalamento 2.2026')}` : escapeHtml(item.email || '');
    return `<tr class="reservation-row ${originKey(item.origin)} ${ending ? 'reservation-ending' : ''}" data-reservation-card="${escapeHtml(item.id)}" data-reservation-key="${escapeHtml(key)}" tabindex="0" aria-label="Ver detalhes da reserva de ${escapeHtml(item.name)}">`
      + `<td data-label="Data"><strong>${formatShortDate(item.date)}</strong><small>${escapeHtml(weekday(item.date))}</small></td>`
      + `<td data-label="Horário" class="num">${escapeHtml(item.start)}–${escapeHtml(item.end)}</td>`
      + `<td data-label="Sala">${escapeHtml(roomById(item.roomId)?.name || 'Sala removida')}</td>`
      + `<td data-label="Responsável" class="person-cell"><strong>${escapeHtml(item.name)}</strong>${detail ? `<small>${detail}</small>` : ''}</td>`
      + `<td data-label="RA" class="num">${institutional || !item.ra ? '—' : escapeHtml(item.ra)}</td>`
      + `<td data-label="Origem"><span class="origin-chip ${originKey(item.origin)}">${originLabel(item.origin)}</span></td>`
      + `<td data-label="Status"><span data-reservation-clock="${escapeHtml(key)}" data-clock-style="status">${reservationStatusContent(item)}</span></td>`
      + `<td class="actions-cell"><button class="mini-button" type="button" data-edit-reservation="${escapeHtml(item.id)}" data-edit-key="${escapeHtml(key)}" aria-label="Editar reserva de ${escapeHtml(item.name)}">${editIcon()}</button></td></tr>`;
  }).join('');
  const limitNotice = filtered.length > visible.length ? `<p class="results-notice">Mostrando 250 de ${filtered.length} reservas. Use a busca ou os filtros para encontrar uma sala, data ou turma.</p>` : '';
  elements.reservationsCards.innerHTML = `${limitNotice}<div class="table-scroll"><table class="reservations-table"><thead><tr>${th('date', 'Data')}<th scope="col">Horário</th>${th('room', 'Sala')}${th('name', 'Responsável')}<th scope="col">RA</th><th scope="col">Origem</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function openRoomDialog(room = null) {
  elements.roomForm.reset(); elements.roomFormError.hidden = true; elements.roomId.value = room?.id || ''; elements.roomName.value = room?.name || ''; elements.roomCapacity.value = room ? (room.capacity || '') : 30; elements.roomStatus.value = room?.status || 'active';
  elements.roomDialogKicker.textContent = room ? 'Configurações da sala' : 'Nova sala'; elements.roomDialogTitle.textContent = room ? 'Editar sala' : 'Adicionar sala'; elements.deleteRoomButton.hidden = !room; elements.roomDialog.showModal();
}

async function saveRoom(event) {
  event.preventDefault(); const id = Number(elements.roomId.value); const name = elements.roomName.value.trim(); const capacity = Number(elements.roomCapacity.value);
  if (!name || !capacity || capacity < 1) return showFormError(elements.roomFormError, 'Informe um nome e uma capacidade válida.');
  if (state.rooms.some(room => room.id !== id && room.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return showFormError(elements.roomFormError, 'Já existe uma sala com este nome.');
  const previousRooms = state.rooms.map(room => ({ ...room }));
  if (id) { const index = state.rooms.findIndex(room => room.id === id); state.rooms[index] = { ...state.rooms[index], name, capacity, status: elements.roomStatus.value }; }
  else { const nextId = Math.max(0, ...state.rooms.map(room => room.id)) + 1; state.rooms.push({ id: nextId, name, capacity, status: elements.roomStatus.value }); }
  const submitButton = elements.roomForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    state.rooms = await saveRoomsToServer(state.rooms);
    persistRooms(); elements.roomDialog.close(); fillRoomOptions(); renderAll();
    showToast(id ? 'Sala atualizada para todos os alunos.' : 'Sala adicionada para todos os alunos.');
  } catch (error) {
    state.rooms = previousRooms;
    renderAll();
    showFormError(elements.roomFormError, error.message);
  } finally {
    submitButton.disabled = false;
  }
}

async function deleteCurrentRoom() {
  const id = Number(elements.roomId.value); const room = roomById(id); if (!room) return;
  const linkedReservations = allReservations().filter(item => item.roomId === id);
  if (!window.confirm(`Remover ${room.name} e todas as ${linkedReservations.length} reservas vinculadas, incluindo o ensalamento institucional? Esta ação não pode ser desfeita.`)) return;
  const previousRooms = state.rooms.map(item => ({ ...item }));
  state.rooms = state.rooms.filter(item => item.id !== id);
  try {
    state.rooms = await saveRoomsToServer(state.rooms);
    state.reservations = state.reservations.filter(item => item.roomId !== id);
    state.institutional = state.institutional.filter(item => item.roomId !== id);
    persistRooms(); persistReservations(); elements.roomDialog.close(); fillRoomOptions(); closeDrawer(); renderAll(); showToast('Sala e todas as reservas vinculadas removidas.');
  } catch (error) {
    state.rooms = previousRooms;
    renderAll();
    showFormError(elements.roomFormError, error.message);
  }
}

function renderUsers() {
  const query = elements.userSearch.value.trim().toLocaleLowerCase('pt-BR');
  const filtered = state.users.filter(user => !query || [user.name, user.login, user.ra].some(value => String(value).toLocaleLowerCase('pt-BR').includes(query))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  elements.usersEmpty.hidden = filtered.length > 0;
  elements.usersGrid.innerHTML = filtered.map(user => `<article class="management-card user-card"><div class="management-card-top"><span class="user-avatar">${escapeHtml(user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'US')}</span><span class="status-badge available">Ativo</span></div><h3>${escapeHtml(user.name)}</h3><p>Login: ${escapeHtml(user.login)}</p><p>Perfil: ${user.role === "operator" ? "Operador" : "Administrador"}</p><div class="management-card-footer"><span>RA: ${escapeHtml(user.ra)}</span><button class="mini-button" type="button" data-edit-user="${escapeHtml(user.id)}" aria-label="Editar ${escapeHtml(user.name)}">${editIcon()}</button></div></article>`).join('');
}

function openUserDialog(user = null) {
  elements.userForm.reset();
  elements.userFormError.hidden = true;
  elements.userId.value = user?.id || '';
  elements.userName.value = user?.name || '';
  elements.userLogin.value = user?.login || '';
  elements.userRa.value = user?.ra || '';
  elements.userPassword.value = '';
  elements.userRole.value = user ? user.role || 'admin' : 'operator';

  if (user) {
    elements.userPasswordLabel.textContent = 'Nova senha (opcional)';
    elements.userPassword.placeholder = 'Deixe em branco para manter a atual';
    elements.userPassword.required = false;
    elements.userPasswordHelp.hidden = false;
    elements.userDialogKicker.textContent = 'Dados do usuário';
    elements.userDialogTitle.textContent = 'Editar usuário';
    elements.deleteUserButton.hidden = false;
  } else {
    elements.userPasswordLabel.textContent = 'Senha de acesso *';
    elements.userPassword.placeholder = 'Digite a senha';
    elements.userPassword.required = true;
    elements.userPasswordHelp.hidden = true;
    elements.userDialogKicker.textContent = 'Novo usuário';
    elements.userDialogTitle.textContent = 'Adicionar usuário';
    elements.deleteUserButton.hidden = true;
  }

  elements.userDialog.showModal();
  setTimeout(() => elements.userName.focus(), 50);
}

async function saveUser(event) {
  event.preventDefault();
  const id = elements.userId.value;
  const name = elements.userName.value.trim();
  const login = elements.userLogin.value.trim();
  const ra = elements.userRa.value.trim();
  const password = elements.userPassword.value.trim();

  if (!name || !login) return showFormError(elements.userFormError, 'Preencha nome completo e login.');

  if (!id && !password) return showFormError(elements.userFormError, 'A senha é obrigatória para novos usuários.');
  if (password && password.length < 3) return showFormError(elements.userFormError, 'A senha deve ter no mínimo 3 caracteres.');

  if (state.users.some(user => user.id !== id && user.login.toLocaleLowerCase('pt-BR') === login.toLocaleLowerCase('pt-BR'))) return showFormError(elements.userFormError, 'Este login já está cadastrado.');
  if (ra && state.users.some(user => user.id !== id && String(user.ra || '').toLocaleLowerCase('pt-BR') === ra.toLocaleLowerCase('pt-BR'))) return showFormError(elements.userFormError, 'Este RA já está cadastrado.');

  const data = {
    id: id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    name,
    login,
    ra, role: elements.userRole.value
  };
  if (password) data.password = password;

  const index = state.users.findIndex(user => user.id === id);
  const submitButton = elements.userForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    const response = await fetch('/api/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível salvar o usuário online.');
    if (index >= 0) state.users[index] = json.data;
    else state.users.push(json.data);
    persistUsers(); elements.userDialog.close(); renderUsers();
    showToast(index >= 0 ? 'Usuário atualizado e sincronizado.' : 'Usuário cadastrado e sincronizado.');
  } catch (error) {
    showFormError(elements.userFormError, error.message);
  } finally {
    submitButton.disabled = false;
  }
}

async function deleteCurrentUser() {
  const id = elements.userId.value;
  const user = state.users.find(item => item.id === id);
  if (!user || !window.confirm(`Remover o usuário ${user.name}?`)) return;

  try {
    const response = await fetch(`/api/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível remover o usuário online.');
    state.users = state.users.filter(item => item.id !== id);
    persistUsers(); elements.userDialog.close(); renderUsers();
    showToast('Usuário removido e sincronizado.');
  } catch (error) {
    showFormError(elements.userFormError, error.message);
  }
}

async function syncUsersFromServer() {
  if (state.currentRole !== 'admin') { state.users = []; renderUsers(); return; }
  try {
    const res = await fetch('/api/users', { cache: 'no-store' });
    if (res.status === 401) { clearAdminSession(); return; }
    if (!res.ok) throw new Error('Consulta de usuários indisponível.');
    if (res.ok) {
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        state.users = json.data;
        if (sessionStorage.getItem(AUTH_KEY) !== 'true') { state.users = []; return; }
        persistUsers();
        renderUsers();
      }
    }
  } catch (err) {
    console.warn('Backend users sync offline, using local storage.');
    showToast('Não foi possível atualizar os usuários. Verifique sua conexão.');
  }
}

async function syncReservationsFromServer() {
  try {
    const res = await fetch('/api/reservations?admin=1', { cache: 'no-store' });
    if (res.status === 401) { clearAdminSession(); return; }
    if (!res.ok) throw new Error('Consulta de reservas indisponível.');
    if (res.ok) {
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        state.reservations = json.data;
        state.institutional = Array.isArray(json.institutional) ? json.institutional : [];
        if (sessionStorage.getItem(AUTH_KEY) !== 'true') { state.reservations = []; return; }
        persistReservations();
        renderAll();
        if (elements.scheduleDrawer.classList.contains('open')) renderTimeSlots();
      }
    }
  } catch (err) {
    console.warn('Backend sync offline, using local storage.');
    showToast('Não foi possível atualizar as reservas. Os dados exibidos podem estar desatualizados.');
  }
}

function updateCurrentUserDisplay() {
  const storedName = sessionStorage.getItem('current_user_name') || 'Administrador';
  const storedRole = sessionStorage.getItem('current_user_role') || 'Acesso geral';
  if (elements.currentUserName) elements.currentUserName.textContent = storedName;
  if (elements.currentUserRole) elements.currentUserRole.textContent = storedRole;
  if (elements.currentUserAvatar) {
    const initials = storedName.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || 'AD';
    elements.currentUserAvatar.textContent = initials;
  }
}

function showAccess() {
  elements.accessScreen.hidden = false;
  elements.adminApp.hidden = true;
  document.body.style.overflow = '';
}

function showAdmin() {
  document.querySelectorAll('[data-admin-only]').forEach(element => element.hidden = state.currentRole !== 'admin');
  elements.accessScreen.hidden = true;
  elements.adminApp.hidden = false;
  updateCurrentUserDisplay();
  switchView(state.activeView);
}

async function login(event) {
  event.preventDefault();
  const userInput = elements.loginUser.value.trim();
  const passInput = elements.loginPassword.value;
  const submitButton = elements.loginForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    const response = await fetch('/api/auth', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: userInput, password: passInput })
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível entrar.');
    sessionStorage.setItem(AUTH_KEY, 'true');
    sessionStorage.setItem('current_user_name', json.user.name);
    state.currentRole = json.user.role === 'operator' ? 'operator' : 'admin';
    sessionStorage.setItem('current_user_role', state.currentRole === 'admin' ? 'Administrador' : 'Operador');
    elements.loginError.hidden = true;
    elements.loginForm.reset();
    showAdmin();
    await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncUsersFromServer(), syncNotifications()]);
  } catch (error) {
    showFormError(elements.loginError, error.message);
  } finally {
    submitButton.disabled = false;
  }
}

function clearAdminSession() {
  sessionStorage.removeItem(AUTH_KEY);
  sessionStorage.removeItem('current_user_name');
  sessionStorage.removeItem('current_user_role');
  state.users = [];
  AdminBooking.reset();
  reportsController.reset();
  state.reservations = [];
  state.notifications = []; state.unreadCount = 0; renderNotifications();
  try { localStorage.removeItem(USERS_KEY); localStorage.removeItem(RESERVATIONS_KEY); } catch {}
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  setMobileMenu(false);
  closeDrawer();
  showAccess();
}

function openPasswordDialog() {
  elements.passwordForm.reset();
  elements.passwordFormError.hidden = true;
  setMobileMenu(false);
  elements.passwordDialog.showModal();
}

async function changePassword(event) {
  event.preventDefault();
  const submitButton = elements.passwordForm.querySelector('[type="submit"]');
  if (submitButton.disabled) return;
  elements.passwordFormError.hidden = true;
  const currentPassword = elements.currentPassword.value;
  const newPassword = elements.newPassword.value;
  const confirmPassword = elements.confirmPassword.value;
  if (!currentPassword || currentPassword.length > 200) return showFormError(elements.passwordFormError, 'Informe a senha atual.');
  if (newPassword.length < 3 || newPassword.length > 200) return showFormError(elements.passwordFormError, 'A nova senha deve ter entre 3 e 200 caracteres.');
  if (newPassword !== confirmPassword) return showFormError(elements.passwordFormError, 'A confirmação não corresponde à nova senha.');
  submitButton.disabled = true;
  try {
    const response = await fetch('/api/auth', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
    });
    const json = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearAdminSession();
      showToast('Sua sessão expirou. Entre novamente.');
      return;
    }
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível alterar a senha. Tente novamente.');
    elements.passwordDialog.close();
    showToast('Senha alterada com sucesso.');
  } catch (error) {
    showFormError(elements.passwordFormError, error.message);
  } finally {
    submitButton.disabled = false;
  }
}

async function logout() {
  try {
    const response = await fetch('/api/auth', { method: 'DELETE' });
    if (!response.ok) throw new Error('Não foi possível encerrar a sessão. Tente novamente.');
    clearAdminSession();
  } catch (error) { showToast(error.message); }
}

async function restoreSession() {
  try {
    const response = await fetch('/api/auth', { cache: 'no-store' });
    const json = await response.json();
    if (!response.ok || !json.authenticated) throw new Error('Sessão inválida');
    sessionStorage.setItem(AUTH_KEY, 'true');
    sessionStorage.setItem('current_user_name', json.user.name);
    state.currentRole = json.user.role === 'operator' ? 'operator' : 'admin';
    sessionStorage.setItem('current_user_role', state.currentRole === 'admin' ? 'Administrador' : 'Operador');
    showAdmin();
    return true;
  } catch {
    clearAdminSession();
    return false;
  }
}

function setMobileMenu(open) {
  const focusWasInside = elements.sidebar.contains(document.activeElement);
  elements.sidebar.classList.toggle('open', open);
  elements.mobileMenu.setAttribute('aria-expanded', String(open));
  document.getElementById('mobileNavBackdrop').hidden = !open;
  elements.sidebar.inert = !open && window.matchMedia('(max-width: 900px)').matches;
  document.querySelector('.main-content').inert = open;
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) document.getElementById('closeMobileMenu').focus();
  else if (focusWasInside) elements.mobileMenu.focus();
}

function switchView(view) {
  if (state.currentRole !== 'admin' && ['rooms', 'users', 'audit', 'students', 'calendar', 'reports'].includes(view)) view = 'dashboard';
  state.activeView = view; const views = { reports: document.getElementById('reportsView'), dashboard: elements.dashboardView, reservations: elements.reservationsView, rooms: elements.roomsView, users: elements.usersView, audit: elements.auditView, students: document.getElementById('studentsView'), calendar: document.getElementById('calendarView') };
  Object.entries(views).forEach(([key, element]) => element.classList.toggle('active', key === view));
  const titles = { reports: 'Relatórios e indicadores', dashboard: 'Visão geral das salas', reservations: 'Gestão de reservas', rooms: 'Gerenciar salas', users: 'Gerenciar usuários', audit: 'Histórico de alterações', students: 'Cadastro de RAs', calendar: 'Calendário de bloqueios' }; elements.pageTitle.textContent = titles[view]; elements.newReservationButton.hidden = ['users', 'students', 'calendar', 'audit', 'reports'].includes(view);
  document.querySelectorAll('.nav-item[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view)); setMobileMenu(false);
  if (view === 'audit') loadAudit();
  if (view === 'reports') reportsController.open();
  if (view === 'students') AdminBooking.loadStudents();
  if (view === 'calendar') AdminBooking.loadCalendar();
  if (view === 'reservations') renderReservations(); if (view === 'rooms') renderManagement(); if (view === 'users') renderUsers();
}

function setRoomLayout(layout) {
  if (!['board', 'timeline'].includes(layout)) layout = 'board';
  state.roomLayout = layout; elements.roomsGrid.hidden = true; elements.roomsList.hidden = true; if (elements.roomsBoard) elements.roomsBoard.hidden = layout !== 'board'; if (elements.roomsTimeline) elements.roomsTimeline.hidden = layout !== 'timeline'; if (elements.roomFilters) elements.roomFilters.hidden = layout !== 'board';
  try { localStorage.setItem('gestao-salas-room-layout', layout); } catch {}
  document.querySelectorAll('[data-legend]').forEach(legend => { legend.hidden = (legend.dataset.legend === 'timeline') !== (layout === 'timeline'); }); document.querySelectorAll('[data-layout]').forEach(button => { button.classList.toggle('active', button.dataset.layout === layout); button.setAttribute('aria-pressed', String(button.dataset.layout === layout)); }); }
function showFormError(element, message) { element.textContent = message; element.hidden = false; }
function showToast(message) { elements.toast.textContent = message; elements.toast.classList.add('show'); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => elements.toast.classList.remove('show'), 3000); }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char])); }
function roomIcon() { return '<svg viewBox="0 0 24 24"><path d="M4 20V7l8-4 8 4v13M9 20v-5h6v5M8 9h1M15 9h1M8 12h1M15 12h1"/></svg>'; }
function clockIcon() { return '<svg viewBox="0 0 24 24"><path d="M12 8v4l2.5 2.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"/></svg>'; }
function chevronIcon() { return '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>'; }
function editIcon() { return '<svg viewBox="0 0 24 24"><path d="m14 5 5 5M4 20l3.5-.7L19 7.8a2.1 2.1 0 0 0-3-3L4.7 16.3 4 20Z"/></svg>'; }
function renderAll() { renderRooms(); renderReservations(); renderManagement(); renderUsers(); }

function renderNotifications() {
  elements.notificationCount.hidden = !state.unreadCount;
  elements.notificationCount.textContent = state.unreadCount > 99 ? '99+' : String(state.unreadCount);
  elements.notificationsButton.setAttribute('aria-label', `Notificações de reservas: ${state.unreadCount} não lidas`);
  elements.notificationSummary.textContent = state.unreadCount ? `${state.unreadCount} notificação(ões) não lida(s)` : 'Todas as notificações foram lidas.';
  elements.markNotificationsRead.disabled = !state.unreadCount;
  elements.notificationsList.innerHTML = state.notifications.length ? state.notifications.map(item => `<button type="button" class="notification-item ${item.unread ? 'unread' : ''}" data-notification-id="${escapeHtml(item.id)}"><span class="notification-dot" aria-hidden="true"></span><span><strong>${item.origin === 'student' ? 'Nova reserva de aluno' : item.origin === 'institutional' ? 'Novo ensalamento institucional' : 'Nova reserva administrativa'}</strong><span>${escapeHtml(item.name)} · ${escapeHtml(item.roomName)}</span><span>${formatShortDate(item.date)} · ${escapeHtml(item.start)} às ${escapeHtml(item.end)}</span><small>${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.createdAt))}${item.unread ? ' · Não lida' : ' · Lida'}</small></span></button>`).join('') : '<p class="notification-empty">Nenhuma reserva recebida ainda.</p>';
}
async function syncNotifications() {
  if (sessionStorage.getItem(AUTH_KEY) !== 'true') return;
  try {
    const response = await fetch('/api/notifications', { cache: 'no-store' });
    if (response.status === 401) { clearAdminSession(); return; }
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error('Não foi possível atualizar as notificações.');
    if (sessionStorage.getItem(AUTH_KEY) !== 'true') return;
    state.notifications = json.data; state.unreadCount = json.unreadCount; state.latestNotification = json.latestCreatedAt;
    renderNotifications();
  } catch (error) { elements.notificationSummary.textContent = error.message; }
}
async function markNotifications(body) {
  elements.markNotificationsRead.disabled = true;
  try {
    const response = await fetch('/api/notifications', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível marcar as notificações.');
    state.notifications = json.data; state.unreadCount = json.unreadCount; state.latestNotification = json.latestCreatedAt; renderNotifications();
  } catch (error) { showToast(error.message); elements.markNotificationsRead.disabled = !state.unreadCount; }
}
async function loadAudit() {
  elements.auditList.textContent = 'Carregando histórico...';
  try {
    const response = await fetch('/api/audit', { cache: 'no-store' });
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(json.error || 'Não foi possível consultar o histórico.');
    const actions = { created: 'Criou', updated: 'Alterou', deleted: 'Removeu / cancelou' };
    const entities = { reservations: 'reserva', institutional: 'reserva institucional', rooms: 'sala', users: 'usuário', students: 'cadastro de RA', blockedDates: 'bloqueio de data' };
    elements.auditList.innerHTML = json.data.length ? json.data.map(item => {
      const detail = item.after || item.before;
      const labels = { name: 'Nome', login: 'Login', role: 'Perfil', ra: 'RA', email: 'E-mail', roomId: 'Sala', capacity: 'Capacidade', status: 'Situação', date: 'Data', start: 'Início', end: 'Fim', source: 'Referência', active: 'RA ativo', reason: 'Motivo' };
      const display = (key, value) => value === undefined || value === '' ? '-' : key === 'role' ? value === 'operator' ? 'Operador' : 'Administrador' : key === 'status' ? value === 'blocked' ? 'Bloqueada' : 'Ativa' : key === 'roomId' ? roomById(value)?.name || `Sala ${value}` : key === 'date' ? formatShortDate(value) : key === 'capacity' ? `${value} pessoas` : String(value);
      const differences = item.before && item.after ? Object.keys(labels).filter(key => item.before[key] !== item.after[key]).map(key => `<div class="audit-change"><strong>${labels[key]}</strong><span>Antes: ${escapeHtml(display(key, item.before[key]))}</span><span>Depois: ${escapeHtml(display(key, item.after[key]))}</span></div>`).join('') : '';
      const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.createdAt));
      return `<article class="audit-item"><strong>${escapeHtml(item.actor.name)} · ${actions[item.action]} ${entities[item.entity]}</strong><p>${escapeHtml(detail?.name || detail?.login || item.entityId)}${detail?.date ? ` · ${formatShortDate(detail.date)} · ${escapeHtml(detail.start)} às ${escapeHtml(detail.end)}` : ''}</p><small>${date} · ${item.actor.role === 'student' ? 'Portal do aluno' : item.actor.role === 'operator' ? 'Operador' : 'Administrador'}</small>${differences ? `<details><summary>Ver o que mudou</summary><div class="audit-diff">${differences}</div></details>` : ''}</article>`;
    }).join('') : '<p class="notification-empty">As próximas alterações aparecerão aqui.</p>';
  } catch (error) { elements.auditList.textContent = error.message; }
}

function bindEvents() {
  AdminBooking.init();
  elements.changePasswordButton.addEventListener('click', openPasswordDialog);
  elements.passwordForm.addEventListener('submit', changePassword);
  elements.passwordDialog.addEventListener('close', () => {
    elements.passwordForm.reset();
    elements.passwordFormError.hidden = true;
  });
  document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  elements.notificationsButton.addEventListener('click', async () => { elements.notificationsDialog.showModal(); await syncNotifications(); });
  elements.markNotificationsRead.addEventListener('click', () => markNotifications({ through: state.latestNotification }));
  elements.notificationsList.addEventListener('click', async event => { const button = event.target.closest('[data-notification-id]'); if (!button) return; const item = state.notifications.find(item => item.id === button.dataset.notificationId); if (!item) return; await markNotifications({ ids: [item.id] }); await syncReservationsFromServer(); const reservation = allReservations().find(item => item.id === button.dataset.notificationId); if (reservation) { elements.notificationsDialog.close(); state.selectedDate = reservation.date; elements.selectedDate.value = reservation.date; openSlotDetails({ reservation }); } else showToast('Esta reserva não está mais disponível.'); });
  elements.loginForm.addEventListener('submit', login);
  document.getElementById('backToAccess')?.addEventListener('click', () => sessionStorage.getItem(AUTH_KEY) === 'true' ? showAdmin() : showAccess()); document.getElementById('logoutButton').addEventListener('click', logout);
  [elements.roomsGrid, elements.roomsList].forEach(container => container.addEventListener('click', event => { const card = event.target.closest('[data-room-id]'); if (card) openDrawer(card.dataset.roomId); }));
  document.getElementById('closeDrawer').addEventListener('click', closeDrawer);
  document.getElementById('drawerPrevDay').addEventListener('click', () => shiftSelectedDate(-1));
  document.getElementById('drawerNextDay').addEventListener('click', () => shiftSelectedDate(1));
  document.getElementById('drawerNewReservation').addEventListener('click', () => { const roomId = state.selectedRoomId; openReservationDialog({ roomId, date: state.selectedDate, start: firstFreeHour(roomId) || '08:00' }); }); elements.drawerBackdrop.addEventListener('click', closeDrawer);
  elements.timeSlots.addEventListener('click', event => {
    const inst = event.target.closest('[data-institutional-id]');
    const reserved = event.target.closest('[data-reservation-id]');
    const blocked = event.target.closest('[data-blocked-slot]');
    const free = event.target.closest('[data-free-time]');

    if (inst) {
      const res = state.institutional.find(item => item.id === inst.dataset.institutionalId);
      if (res) openSlotDetails({ reservation: res, slotStart: inst.dataset.slotStart });
      return;
    }
    if (reserved) {
      const res = state.reservations.find(item => item.id === reserved.dataset.reservationId);
      if (res) openSlotDetails({ reservation: res, slotStart: reserved.dataset.slotStart });
      return;
    }
    if (blocked) {
      openSlotDetails({ isBlocked: true, slotStart: blocked.dataset.blockedSlot });
      return;
    }
    if (free) {
      openReservationDialog({ roomId: state.selectedRoomId, date: state.selectedDate, start: free.dataset.freeTime });
    }
  });
  elements.closeSlotDetails?.addEventListener('click', () => elements.slotDetailsDialog.close());
  elements.dismissSlotDetails?.addEventListener('click', () => elements.slotDetailsDialog.close());
  elements.selectedDate.addEventListener('change', event => { state.selectedDate = event.target.value; renderRooms(); if (elements.scheduleDrawer.classList.contains('open')) openDrawer(state.selectedRoomId); });
  elements.newReservationButton.addEventListener('click', () => openReservationDialog());
  elements.reservationOrigin.addEventListener('change', () => { elements.reservationSourceField.hidden = elements.reservationOrigin.value !== 'institutional'; });
  elements.reservationStart.addEventListener('input', () => {
    const startMin = timeInMinutes(elements.reservationStart.value);
    const endMin = timeInMinutes(elements.reservationEnd.value);
    if (!elements.reservationEnd.value || endMin <= startMin) {
      elements.reservationEnd.value = addHours(elements.reservationStart.value, 1);
    }
    updateAdminDurationDisplay();
  });
  elements.reservationEnd.addEventListener('input', updateAdminDurationDisplay);

  document.querySelectorAll('[data-duration-add]').forEach(button => {
    button.addEventListener('click', () => {
      const start = elements.reservationStart.value || '08:00';
      const addMins = Number(button.dataset.durationAdd);
      elements.reservationEnd.value = addMinutesToTime(start, addMins);
      updateAdminDurationDisplay();
    });
  });

  document.querySelectorAll('[data-preset-shift]').forEach(button => {
    button.addEventListener('click', () => {
      const shift = button.dataset.presetShift;
      if (shift === 'manha') {
        elements.reservationStart.value = '08:00';
        elements.reservationEnd.value = '12:00';
      } else if (shift === 'tarde') {
        elements.reservationStart.value = '13:30';
        elements.reservationEnd.value = '17:30';
      } else if (shift === 'noite') {
        elements.reservationStart.value = '18:30';
        elements.reservationEnd.value = '22:00';
      }
      updateAdminDurationDisplay();
    });
  });

  elements.reservationForm.addEventListener('submit', saveReservation); elements.deleteReservationButton.addEventListener('click', deleteCurrentReservation); elements.reservationSearch.addEventListener('input', renderReservations);
  elements.reservationsCards.addEventListener('click', event => {
    const sortButton = event.target.closest('[data-sort]');
    if (sortButton) {
      const key = sortButton.dataset.sort;
      state.reservationSort = { key, dir: state.reservationSort.key === key && state.reservationSort.dir === 'asc' ? 'desc' : 'asc' };
      renderReservations(); elements.reservationsCards.querySelector(`[data-sort="${key}"]`)?.focus();
      return;
    }
    const editBtn = event.target.closest('[data-edit-reservation]');
    if (editBtn) {
      openReservationDialog({ reservation: findReservationByKey(editBtn.dataset.editKey) || allReservations().find(item => item.id === editBtn.dataset.editReservation) });
      return;
    }
    const row = event.target.closest('[data-reservation-key]');
    if (row) openReservationDetails(findReservationByKey(row.dataset.reservationKey));
  });
  elements.reservationsCards.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches('[data-reservation-key]')) return;
    event.preventDefault(); openReservationDetails(findReservationByKey(event.target.dataset.reservationKey));
  });
  elements.reservationPeriod?.addEventListener('change', () => { state.reservationSort = { key: 'date', dir: elements.reservationPeriod.value === 'past' ? 'desc' : 'asc' }; renderReservations(); });
  elements.reservationOriginFilter?.addEventListener('change', renderReservations);
  elements.roomsTimeline?.addEventListener('click', handleTimelineClick);
  elements.roomsTimeline?.addEventListener('mousemove', handleTimelineHover);
  elements.roomsTimeline?.addEventListener('mouseleave', () => elements.roomsTimeline.querySelector('.timeline-ghost')?.remove());
  bindOverviewEvents();
  document.querySelectorAll('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view))); document.querySelectorAll('[data-layout]').forEach(button => button.addEventListener('click', () => setRoomLayout(button.dataset.layout)));
  elements.mobileMenu.addEventListener('click', () => setMobileMenu(!elements.sidebar.classList.contains('open')));
  document.getElementById('closeMobileMenu').addEventListener('click', () => setMobileMenu(false));
  document.getElementById('mobileNavBackdrop').addEventListener('click', () => setMobileMenu(false));
  window.matchMedia('(max-width: 900px)').addEventListener('change', () => setMobileMenu(false));
  document.getElementById('addRoomButton').addEventListener('click', () => openRoomDialog()); elements.managementGrid.addEventListener('click', event => { const button = event.target.closest('[data-edit-room]'); if (button) openRoomDialog(roomById(button.dataset.editRoom)); });
  elements.roomForm.addEventListener('submit', saveRoom);
  elements.deleteRoomButton.addEventListener('click', deleteCurrentRoom);
  elements.addUserButton.addEventListener('click', () => openUserDialog());
  elements.userSearch.addEventListener('input', renderUsers);
  elements.usersGrid.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-user]');
    if (button) openUserDialog(state.users.find(user => user.id === button.dataset.editUser));
  });
  elements.userForm.addEventListener('submit', saveUser);
  elements.deleteUserButton.addEventListener('click', deleteCurrentUser);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && elements.scheduleDrawer.classList.contains('open')) closeDrawer();
    if (event.key === 'Escape' && elements.sidebar.classList.contains('open')) setMobileMenu(false);
  });
}

function configureStudentAccess() {
  const portalUrl = new URL('/aluno', window.location.origin).href;
  if (elements.studentPortalUrl) elements.studentPortalUrl.value = portalUrl;
  elements.copyStudentPortal?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(portalUrl);
      showToast('Link do Portal do Aluno copiado.');
    } catch {
      elements.studentPortalUrl?.select();
      document.execCommand('copy');
      showToast('Link do Portal do Aluno copiado.');
    }
  });
}

async function init() {
  elements.todayLabel.textContent = formatDate(toDateInput(new Date()));
  elements.selectedDate.value = state.selectedDate;
  fillRoomOptions();
  bindEvents();
  renderAll();
  setRoomLayout(state.roomLayout);
  updateCurrentUserDisplay();
  configureStudentAccess();
  const authenticated = await restoreSession();
  if (authenticated) await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncUsersFromServer(), syncNotifications()]);
  else await syncRoomsFromServer();
}

const reportsController = RoomReports.init({
  authorized: () => state.currentRole === 'admin' && sessionStorage.getItem(AUTH_KEY) === 'true',
  expired: clearAdminSession,
  toast: showToast,
});
init();

let refreshingDashboard = false;
async function refreshDashboard() {
  if (document.hidden || refreshingDashboard || sessionStorage.getItem(AUTH_KEY) !== 'true') return;
  refreshingDashboard = true;
  try {
    await syncNotifications();
    if (!document.querySelector('dialog[open]')) await Promise.all([syncRoomsFromServer(), syncReservationsFromServer(), syncUsersFromServer()]);
  }
  finally { refreshingDashboard = false; }
}
window.addEventListener('focus', () => { updateReservationClocks(); refreshDashboard(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateReservationClocks(); });
setInterval(updateReservationClocks, 1000);
setInterval(refreshDashboard, 15000);
