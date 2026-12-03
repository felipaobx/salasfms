(function (root) {
  'use strict';
  const origins = { student: 'Portal do aluno', admin: 'Administração', institutional: 'Grade acadêmica' };
  const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const number = (value, digits = 1) => Number(value).toLocaleString('pt-BR', { maximumFractionDigits: digits });
  const hours = minutes => `${number(minutes / 60)} h`;
  const dateLabel = date => date.split('-').reverse().join('/');
  const day = date => new Date(`${date}T12:00:00Z`);
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(+day(date)) && day(date).toISOString().slice(0, 10) === date;
  const addDays = (date, amount) => { const d = day(date); d.setUTCDate(d.getUTCDate() + amount); return d.toISOString().slice(0, 10); };
  const minutes = time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time || '') ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : NaN;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function filterError(filters) {
    if (!validDate(filters.start) || !validDate(filters.end)) return 'Informe as datas inicial e final.';
    if (filters.start > filters.end) return 'A data final deve ser igual ou posterior à inicial.';
    if ((day(filters.end) - day(filters.start)) / 86400000 >= 366) return 'Selecione um período de até 366 dias.';
    return '';
  }
  function union(intervals) {
    let total = 0, end = -1;
    for (const [a, b] of intervals.slice().sort((x, y) => x[0] - y[0])) { total += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
    return total;
  }
  function analyze(reservations, rooms, filters) {
    const error = filterError(filters);
    if (error) throw new Error(error);
    const days = Math.round((day(filters.end) - day(filters.start)) / 86400000) + 1;
    const previousStart = addDays(filters.start, -days), previousEnd = addDays(filters.start, -1);
    const scoped = reservations.filter(r => (!filters.room || String(r.roomId) === filters.room) && (!filters.origin || (r.origin || 'admin') === filters.origin));
    const valid = r => validDate(r.date) && Number.isFinite(minutes(r.start)) && Number.isFinite(minutes(r.end)) && minutes(r.end) > minutes(r.start);
    const rows = scoped.filter(r => r.date >= filters.start && r.date <= filters.end && valid(r)).map(r => ({ ...r, origin: r.origin || 'admin', duration: minutes(r.end) - minutes(r.start) })).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || String(a.roomId).localeCompare(String(b.roomId)));
    const previous = scoped.filter(r => r.date >= previousStart && r.date <= previousEnd && valid(r));
    const roomMap = new Map(rooms.filter(r => !filters.room || String(r.id) === filters.room).map(r => [String(r.id), { id: String(r.id), label: r.name, capacity: r.capacity, blocked: r.status === 'blocked', count: 0, minutes: 0, occupied: 0 }]));
    const daily = Array.from({ length: days }, (_, i) => ({ label: addDays(filters.start, i), count: 0, minutes: 0, occupied: 0 }));
    const dateMap = new Map(daily.map(d => [d.label, d]));
    const weekly = weekdays.map((label, i) => ({ label, count: 0, minutes: 0, days: daily.filter(d => day(d.label).getUTCDay() === i).length }));
    const hourly = Array.from({ length: 24 }, (_, i) => ({ label: `${String(i).padStart(2, '0')}:00`, count: 0, minutes: 0 }));
    const shifts = ['Madrugada (00–06h)', 'Manhã (06–12h)', 'Tarde (12–18h)', 'Noite (18–24h)'].map(label => ({ label, count: 0, minutes: 0 }));
    const byOrigin = Object.entries(origins).map(([id, label]) => ({ id, label, count: 0, minutes: 0 }));
    const ras = new Set(), groups = new Map();
    let booked = 0, participants = 0, groupsWithParticipants = 0;
    for (const r of rows) {
      const id = String(r.roomId);
      if (!roomMap.has(id)) roomMap.set(id, { id, label: r.roomName || `Sala removida (#${id})`, count: 0, minutes: 0, occupied: 0 });
      const room = roomMap.get(id); room.count++; room.minutes += r.duration;
      const dailyItem = dateMap.get(r.date); dailyItem.count++; dailyItem.minutes += r.duration;
      const week = weekly[day(r.date).getUTCDay()]; week.count++; week.minutes += r.duration;
      const origin = byOrigin.find(o => o.id === r.origin); if (origin) { origin.count++; origin.minutes += r.duration; }
      booked += r.duration;
      if (r.origin === 'student') {
        for (const ra of [r.ra, ...(Array.isArray(r.participantRas) ? r.participantRas : [])]) if (String(ra || '').trim()) ras.add(String(ra).trim());
        if (Number(r.participants) > 0) { participants += Number(r.participants); groupsWithParticipants++; }
      }
      const key = `${id}|${r.date}`;
      if (!groups.has(key)) groups.set(key, { room, dailyItem, intervals: [] });
      groups.get(key).intervals.push([minutes(r.start), minutes(r.end)]);
      for (let i = 0; i < 24; i++) if (minutes(r.start) < (i + 1) * 60 && minutes(r.end) > i * 60) hourly[i].count++;
      for (let i = 0; i < 4; i++) {
        const overlap = Math.max(0, Math.min(minutes(r.end), (i + 1) * 360) - Math.max(minutes(r.start), i * 360));
        if (overlap) { shifts[i].count++; shifts[i].minutes += overlap; }
      }
    }
    let occupied = 0;
    for (const group of groups.values()) {
      const total = union(group.intervals); occupied += total; group.room.occupied += total; group.dailyItem.occupied += total;
      for (let i = 0; i < 24; i++) hourly[i].minutes += union(group.intervals.map(([a, b]) => [Math.max(a, i * 60), Math.min(b, (i + 1) * 60)]).filter(([a, b]) => b > a));
    }
    const ranking = [...roomMap.values()].sort((a, b) => b.occupied - a.occupied || b.count - a.count || a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
    const peak = hourly.reduce((best, h) => h.minutes > (best?.minutes || 0) ? h : best, null);
    const peakDay = daily.reduce((best, d) => d.occupied > (best?.occupied || 0) ? d : best, null);
    return { filters: { ...filters }, rows, days, previousStart, previousEnd, previousCount: previous.length, previousMinutes: previous.reduce((s, r) => s + minutes(r.end) - minutes(r.start), 0), ranking, daily, weekly, hourly, shifts, byOrigin, booked, occupied, uniqueRas: ras.size, participants, groupsWithParticipants, peak, peakDay, activeDays: daily.filter(d => d.count).length, usedRooms: ranking.filter(r => r.count).length, invalid: scoped.filter(r => r.date >= filters.start && r.date <= filters.end && !valid(r)).length };
  }
  const methodology = [
    'Base: reservas atualmente registradas, pela data agendada, incluindo datas futuras quando selecionadas. Reservas excluídas não aparecem nesta base.',
    'Uso agendado não comprova presença, realização da atividade, faltas ou cancelamentos. Esses eventos não são medidos pelo cadastro atual.',
    'Horas reservadas somam as durações. Horas de ocupação unem intervalos sobrepostos da mesma sala no mesmo dia; salas diferentes somam horas-sala.',
    'Pico por hora considera minutos de ocupação dentro de cada faixa. Uma reserva pode atravessar várias faixas e turnos. Empates usam a primeira faixa.',
    'Participação das salas usa horas de ocupação; não representa taxa de ocupação da capacidade disponível. Não há histórico completo de funcionamento e bloqueios para calcular essa taxa.',
    'RAs únicos incluem responsáveis e participantes identificados nas reservas de alunos. Participações somam o tamanho declarado dos grupos, com repetições entre reservas.'
  ];
  function comparison(current, previous) { return previous ? `${number((current - previous) / previous * 100)}% em relação ao período anterior` : 'Período anterior sem registros para comparação'; }
  async function createPdf(report, options = {}) {
    const lib = options.pdfLib || root.PDFLib;
    if (!lib) throw new Error('A ferramenta de PDF não carregou. Atualize a página.');
    const { PDFDocument, StandardFonts, rgb } = lib;
    const doc = await PDFDocument.create();
    const regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
    doc.setTitle('Relatório de uso agendado das salas'); doc.setAuthor('Faculdade Medicina do Sertão');
    const navy = rgb(.06, .19, .29), blue = rgb(.02, .43, .67), muted = rgb(.36, .43, .49), pale = rgb(.94, .97, .99), white = rgb(1, 1, 1);
    const width = 515, left = 40;
    let page, y;
    const safe = value => Array.from(String(value ?? '').replace(/[\r\n\t]/g, ' ')).map(c => { try { regular.encodeText(c); return c; } catch { return '?'; } }).join('');
    function wrap(value, maxWidth, size = 10, font = regular) {
      const result = []; let line = '';
      for (const word of safe(value).split(/\s+/)) {
        if (line && font.widthOfTextAtSize(`${line} ${word}`, size) > maxWidth) { result.push(line); line = ''; }
        for (const char of (line ? ' ' : '') + word) {
          if (font.widthOfTextAtSize(line + char, size) > maxWidth) { result.push(line); line = ''; }
          line += char;
        }
      }
      if (line) result.push(line); return result.length ? result : [''];
    }
    const text = (value, x, baseline, size = 10, font = regular, color = navy) => page.drawText(safe(value), { x, y: baseline, size, font, color });
    let logo;
    if (options.logoBytes) logo = await doc.embedPng(options.logoBytes);
    function newPage() {
      page = doc.addPage([595.28, 841.89]);
      page.drawRectangle({ x: 0, y: 760, width: 595.28, height: 82, color: navy });
      text('FACULDADE MEDICINA DO SERTÃO', left, 815, 10, bold, white);
      text('Relatório de uso agendado das salas', left, 785, 20, bold, white);
      if (logo) { const fit = logo.scaleToFit(90, 28); page.drawRectangle({ x: 451, y: 802, width: 104, height: 30, color: white }); page.drawImage(logo, { x: 458, y: 803, ...fit }); }
      page.drawRectangle({ x: 0, y: 757, width: 595.28, height: 3, color: blue });
      y = 734;
    }
    function ensure(height) { if (y - height < 54) newPage(); }
    function paragraph(value, size = 10, color = muted) {
      const lines = wrap(value, width, size);
      for (const line of lines) { ensure(size + 7); text(line, left, y, size, regular, color); y -= size + 5; }
      y -= 7;
    }
    function heading(value) { ensure(65); y -= 8; text(value, left, y, 14, bold, blue); y -= 25; }
    function table(headers, rows, widths) {
      function row(values, header = false, index = 0) {
        const lines = values.map((v, i) => wrap(v, widths[i] - 16, 9, header ? bold : regular));
        const height = Math.max(...lines.map(l => l.length)) * 12 + 16;
        if (y - height < 54) { newPage(); if (!header) row(headers, true); }
        if (header || index % 2 === 0) page.drawRectangle({ x: left, y: y - height + 8, width, height, color: header ? blue : pale });
        let x = left;
        lines.forEach((ls, i) => { ls.forEach((l, j) => text(l, x + 8, y - 7 - j * 12, 9, header ? bold : regular, header ? white : navy)); x += widths[i]; });
        y -= height;
      }
      row(headers, true); rows.forEach((r, i) => row(r, false, i)); y -= 16;
    }
    function barChart(title, entries) {
      heading(title);
      const max = Math.max(1, ...entries.map(e => e.minutes));
      for (const entry of entries) {
        const labelLines = wrap(entry.label, 190, 9); const height = Math.max(28, labelLines.length * 12 + 10); ensure(height);
        labelLines.forEach((l, i) => text(l, left, y - 5 - i * 12, 9));
        page.drawRectangle({ x: 245, y: y - 9, width: 230, height: 9, color: pale });
        if (entry.minutes) page.drawRectangle({ x: 245, y: y - 9, width: 230 * entry.minutes / max, height: 9, color: blue });
        text(hours(entry.minutes), 486, y - 7, 9, bold); y -= height;
      }
    }
    newPage();
    paragraph(`${dateLabel(report.filters.start)} a ${dateLabel(report.filters.end)} | ${report.days} dias corridos`, 12, navy);
    paragraph(`Sala: ${options.roomLabel || 'Todas as salas'} | Origem: ${origins[report.filters.origin] || 'Todas as origens'}`);
    paragraph(`Dados atualizados: ${options.updatedLabel || '-'} | Emissão: ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(options.now || new Date())}`);
    heading('Resumo executivo');
    table(['Indicador', 'Resultado'], [
      ['Reservas no período', number(report.rows.length, 0)], ['Horas reservadas / ocupação sem sobreposição', `${hours(report.booked)} / ${hours(report.occupied)}`],
      ['Salas utilizadas / dias com reservas', `${report.usedRooms} / ${report.activeDays}`], ['Duração média por reserva', report.rows.length ? `${number(report.booked / report.rows.length)} min` : '-'],
      ['Horário de pico (horas-sala acumuladas)', report.peak ? `${report.peak.label} - ${hours(report.peak.minutes)}` : 'Sem reservas'],
      ['Dia com maior ocupação agendada', report.peakDay ? `${dateLabel(report.peakDay.label)} - ${hours(report.peakDay.occupied)}` : 'Sem reservas'],
      ['RAs únicos / participações declaradas', `${report.uniqueRas} / ${report.participants}`],
      ['Reservas de alunos com tamanho do grupo informado', number(report.groupsWithParticipants, 0)],
    ], [340, 175]);
    paragraph(`Comparação com ${dateLabel(report.previousStart)} a ${dateLabel(report.previousEnd)}: ${report.previousCount} reservas; ${hours(report.previousMinutes)} reservadas. ${comparison(report.rows.length, report.previousCount)}.`);
    if (!report.rows.length) paragraph('Nenhuma reserva encontrada com os filtros selecionados. Os valores zero indicam ausência de registros nesta consulta.');
    barChart('Picos por faixa de uma hora', report.hourly.filter(r => r.minutes));
    heading('Uso por dia da semana');
    table(['Dia', 'Reservas', 'Horas reservadas', 'Média por dia'], report.weekly.map(r => [r.label, String(r.count), hours(r.minutes), r.days ? `${number(r.count / r.days)} reservas` : '-']), [175, 80, 125, 135]);
    barChart('Distribuição por turno - horas reservadas', report.shifts.slice(1));
    if (report.shifts[0].minutes) paragraph('A distribuição por turno exibe apenas o período das 06h às 24h. Os totais gerais incluem todos os horários.');
    heading('Origem dos agendamentos');
    table(['Origem', 'Reservas', 'Horas reservadas'], report.byOrigin.map(r => [r.label, String(r.count), hours(r.minutes)]), [270, 100, 145]);
    if (options.details) {
      heading('Detalhamento de todas as reservas filtradas');
      paragraph('Relação por data e horário. Dados pessoais não são incluídos neste documento.');
      table(['Data / horário', 'Sala', 'Origem', 'Duração'], report.rows.map(r => [`${dateLabel(r.date)} ${r.start} - ${r.end}`, report.ranking.find(room => room.id === String(r.roomId))?.label || '-', origins[r.origin] || r.origin, `${number(r.duration)} min`]), [150, 170, 120, 75]);
    }
    heading('Como interpretar este relatório'); methodology.forEach(p => paragraph(p, 9));
    if (report.invalid) paragraph(`${report.invalid} registro(s) com data ou horário inválido foram desconsiderados.`, 9);
    const pages = doc.getPages();
    pages.forEach((p, i) => { page = p; p.drawLine({ start: { x: left, y: 40 }, end: { x: 555, y: 40 }, thickness: .5, color: muted }); text('Gestão de Salas | Uso agendado', left, 25, 8, regular, muted); text(`${i + 1} / ${pages.length}`, 518, 25, 8, regular, muted); });
    return doc.save();
  }
  function init(options) {
    const el = id => document.getElementById(id);
    let source = null, report = null, updated = '', pageIndex = 0, busy = false, requestId = 0;
    const filters = () => ({ start: el('reportStart').value, end: el('reportEnd').value, room: el('reportRoom').value, origin: el('reportOrigin').value });
    const today = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(p => [p.type, p.value])); return `${p.year}-${p.month}-${p.day}`; };
    function preset(value) {
      const end = today(); el('reportEnd').value = end;
      el('reportStart').value = value === 'month' ? `${end.slice(0, 7)}-01` : addDays(end, -(Number(value) - 1));
    }
    function visualCharts(r) {
      const palette = ['#087bbd', '#30a78a', '#e8aa38'];
      const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${{ morning: 'M3 17h18M5 21h14M8 17a4 4 0 0 1 8 0M12 3v3M4 8l2 2M20 8l-2 2', afternoon: 'M12 3v2M12 19v2M3 12h2M19 12h2M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0', night: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10' }[name]}"/></svg>`;
      let offset = 0;
      const slices = r.byOrigin.map((item, i) => { const start = offset; offset += r.booked ? item.minutes / r.booked * 100 : 0; return `${palette[i]} ${start}% ${offset}%`; });
      const donut = `<article class="report-panel report-origin-panel"><div class="report-chart-heading"><div><span class="report-chart-kicker">CANAIS DE AGENDAMENTO</span><h3>De onde vem a demanda?</h3></div></div><p>Participação nas horas reservadas.</p><div class="report-donut-layout"><div class="report-donut" aria-hidden="true" style="background:${r.booked ? `conic-gradient(${slices.join(',')})` : '#eaf0f6'}"><span><strong>${hours(r.booked)}</strong><small>horas reservadas</small></span></div><ul class="report-donut-legend">${r.byOrigin.map((item, i) => `<li><i style="background:${palette[i]}" aria-hidden="true"></i><span>${escape(item.label)}<small>${hours(item.minutes)}</small></span><strong>${r.booked ? number(item.minutes / r.booked * 100) : '0'}%</strong></li>`).join('')}</ul></div></article>`;
      const hourly = r.hourly.slice(r.hourly.slice(0, 6).some(h => h.minutes) ? 0 : 6);
      const maxHourly = Math.max(60, ...hourly.map(h => h.minutes));
      const peak = `<article class="report-panel report-peak-panel"><div class="report-chart-heading"><div><span class="report-chart-kicker">DEMANDA AO LONGO DO DIA</span><h3>Em quais horários as salas são mais usadas?</h3></div><span class="report-chart-badge">${r.peak ? `Pico às ${r.peak.label}` : 'Sem reservas'}</span></div><p>Horas-sala acumuladas em cada faixa. Passe o mouse ou toque nas barras para consultar os valores.</p><div class="report-hour-scroll" tabindex="0" role="region" aria-label="Gráfico de ocupação por horário"><div class="report-hour-columns">${hourly.map(h => `<div class="report-hour-column ${r.peak?.label === h.label ? 'is-peak' : ''}"><div class="report-column-space"><button type="button" class="report-column-bar" style="height:${Math.max(h.minutes ? 3 : 1, h.minutes / maxHourly * 100)}%" aria-label="${h.label}: ${hours(h.minutes)}" data-tip="${hours(h.minutes)}"><span class="report-column-tooltip">${h.label} · ${hours(h.minutes)}</span></button></div><span>${h.label.slice(0, 2)}h</span></div>`).join('')}</div></div><div class="report-chart-footnote"><span><i></i>Ocupação agendada</span><span>A barra verde indica a primeira faixa com maior ocupação.</span></div></article>`;
      const shifts = r.shifts.slice(1), total = shifts.reduce((sum, shift) => sum + shift.minutes, 0);
      const shiftNames = ['Manhã', 'Tarde', 'Noite'], shiftTimes = ['06h às 12h', '12h às 18h', '18h às 24h'];
      const shiftPanel = `<article class="report-panel report-shift-panel"><div class="report-chart-heading"><div><span class="report-chart-kicker">PERÍODOS DO DIA</span><h3>Distribuição por turno</h3></div></div><p>Como as horas reservadas se dividem entre manhã, tarde e noite.</p><div class="report-shift-cards">${shifts.map((shift, i) => `<div class="report-shift-card shift-${i}"><span class="report-shift-icon">${icon(['morning', 'afternoon', 'night'][i])}</span><h4>${shiftNames[i]}</h4><small>${shiftTimes[i]}</small><strong>${hours(shift.minutes)}</strong><div class="report-shift-progress"><i style="width:${shift.minutes / Math.max(1, total) * 100}%"></i></div><span>${total ? number(shift.minutes / total * 100) : '0'}% dos turnos</span></div>`).join('')}</div><p class="report-chart-footnote">Percentuais sobre as horas entre 06h e 24h.${r.shifts[0].minutes ? ' Os totais gerais também incluem horários anteriores às 06h.' : ''}</p></article>`;
      const weekly = [...r.weekly.slice(1), r.weekly[0]], maxWeek = Math.max(60, ...weekly.map(d => d.minutes));
      const weekPanel = `<article class="report-panel report-week-panel"><div class="report-chart-heading"><div><span class="report-chart-kicker">PADRÃO DA SEMANA</span><h3>Quais dias concentram as reservas?</h3></div></div><p>Soma das horas reservadas por dia da semana no período selecionado.</p><div class="report-week-columns">${weekly.map(d => `<div class="report-week-column"><strong>${hours(d.minutes)}</strong><div class="report-week-space"><div class="report-week-bar" style="height:${Math.max(d.minutes ? 3 : 1, d.minutes / maxWeek * 100)}%" title="${escape(d.label)}: ${d.count} reservas, ${hours(d.minutes)}"></div></div><span>${escape(d.label.slice(0, 3))}</span><small>${d.count} res.</small></div>`).join('')}</div></article>`;
      return peak + shiftPanel + donut + weekPanel;
    }
    function renderDetails() {
      const rows = report.rows.slice(pageIndex * 20, (pageIndex + 1) * 20);
      el('reportDetailsBody').innerHTML = rows.map(r => `<tr><td>${dateLabel(r.date)}</td><td>${escape(report.ranking.find(room => room.id === String(r.roomId))?.label)}</td><td>${escape(r.start)}–${escape(r.end)}</td><td>${escape(origins[r.origin] || r.origin)}</td><td>${number(r.duration)} min</td></tr>`).join('');
      el('reportPage').textContent = report.rows.length ? `${pageIndex * 20 + 1}–${Math.min((pageIndex + 1) * 20, report.rows.length)} de ${report.rows.length} reservas` : 'Nenhuma reserva';
      el('reportPrevious').disabled = !pageIndex; el('reportNext').disabled = (pageIndex + 1) * 20 >= report.rows.length;
    }
    function render() {
      if (!source) return;
      const error = filterError(filters()); el('reportError').textContent = error; el('reportError').hidden = !error;
      el('reportExport').disabled = busy || !!error;
      el('reportContent').hidden = !!error;
      if (error) { report = null; return; }
      report = analyze(source.reservations, source.rooms, filters()); pageIndex = 0;
      const r = report;
      const cards = [
        ['Reservas no período', number(r.rows.length, 0), comparison(r.rows.length, r.previousCount)],
        ['Horas reservadas', hours(r.booked), comparison(r.booked, r.previousMinutes)],
        ['Ocupação agendada', hours(r.occupied), 'Horas-sala sem sobreposição'],
        ['Salas utilizadas', `${r.usedRooms} / ${r.ranking.length}`, 'Salas com pelo menos uma reserva'],
        ['Duração média', r.rows.length ? `${number(r.booked / r.rows.length)} min` : '—', 'Por reserva no período'],
        ['RAs únicos', String(r.uniqueRas), `${r.participants} participações declaradas em ${r.groupsWithParticipants} grupos`],
      ];
      el('reportSummary').innerHTML = cards.map(([label, value, hint]) => `<article class="report-kpi"><span>${label}</span><strong>${value}</strong><small>${escape(hint)}</small></article>`).join('');
      el('reportEmpty').hidden = !!r.rows.length;
      el('reportHighlights').innerHTML = `<div><span>Sala mais utilizada</span><strong>${escape(r.ranking.find(room => room.count)?.label || 'Sem reservas')}</strong><small>Por horas de ocupação agendada</small></div><div><span>Horário de pico</span><strong>${r.peak ? `${r.peak.label}–${String(Number(r.peak.label.slice(0, 2)) + 1).padStart(2, '0')}:00` : 'Sem reservas'}</strong><small>${r.peak ? `${hours(r.peak.minutes)} acumuladas na faixa` : 'Altere os filtros para consultar'}</small></div><div><span>Dia mais movimentado</span><strong>${r.peakDay ? dateLabel(r.peakDay.label) : 'Sem reservas'}</strong><small>${r.activeDays} de ${r.days} dias com agendamentos</small></div>`;
      el('reportVisuals').innerHTML = visualCharts(r);
      el('reportComparison').textContent = `Comparação: ${dateLabel(r.previousStart)} a ${dateLabel(r.previousEnd)}, com os mesmos filtros de sala e origem. ${r.previousCount} reservas e ${hours(r.previousMinutes)} reservadas.`;
      el('reportInvalid').textContent = r.invalid ? `${r.invalid} registro(s) com data ou horário inválido foram desconsiderados.` : '';
      renderDetails();
    }
    async function refresh() {
      if (!options.authorized()) return;
      const id = ++requestId; busy = true; el('reportExport').disabled = true; el('reportRefresh').disabled = true;
      el('reportStatus').textContent = 'Atualizando dados das salas e reservas…';
      try {
        const responses = await Promise.all([fetch('/api/rooms', { cache: 'no-store' }), fetch('/api/reservations?admin=1', { cache: 'no-store' })]);
        if (id !== requestId || !options.authorized()) return;
        if (responses.some(r => r.status === 401 || r.status === 403)) { options.expired(); throw new Error('Sua sessão expirou ou não permite esta consulta.'); }
        if (responses.some(r => !r.ok)) throw new Error('Não foi possível consultar os dados. Tente atualizar novamente.');
        const [rooms, reservations] = await Promise.all(responses.map(r => r.json()));
        if (id !== requestId || !options.authorized()) return;
        if (!rooms.ok || !reservations.ok || !Array.isArray(rooms.data) || !Array.isArray(reservations.data) || !Array.isArray(reservations.institutional)) throw new Error('A consulta retornou dados incompletos. Tente atualizar novamente.');
        source = { rooms: rooms.data, reservations: [...reservations.data, ...reservations.institutional.map(r => ({ ...r, origin: 'institutional' }))] };
        const selected = el('reportRoom').value;
        const roomOptions = new Map(source.rooms.map(r => [String(r.id), r.name]));
        for (const r of source.reservations) if (!roomOptions.has(String(r.roomId))) roomOptions.set(String(r.roomId), r.roomName || `Sala removida (#${r.roomId})`);
        el('reportRoom').innerHTML = '<option value="">Todas as salas</option>' + [...roomOptions].map(([id, name]) => `<option value="${escape(id)}">${escape(name)}</option>`).join('');
        el('reportRoom').value = roomOptions.has(selected) ? selected : '';
        updated = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date());
        el('reportStatus').textContent = `Dados atualizados em ${updated} · Horário de Brasília`;
      } catch (error) {
        if (id !== requestId) return;
        source = null; report = null; el('reportContent').hidden = true; el('reportStatus').textContent = error.message;
        el('reportError').textContent = 'A exportação ficará disponível após atualizar os dados com sucesso.'; el('reportError').hidden = false;
      } finally {
        if (id === requestId) { busy = false; el('reportRefresh').disabled = false; render(); }
      }
    }
    preset('month');
    el('reportPreset').addEventListener('change', event => { if (event.target.value !== 'custom') { preset(event.target.value); render(); } });
    for (const id of ['reportStart', 'reportEnd', 'reportRoom', 'reportOrigin']) el(id).addEventListener('change', () => { if (['reportStart', 'reportEnd'].includes(id)) el('reportPreset').value = 'custom'; render(); });
    el('reportRefresh').addEventListener('click', refresh);
    el('reportPrevious').addEventListener('click', () => { if (report && pageIndex > 0) { pageIndex--; renderDetails(); } });
    el('reportNext').addEventListener('click', () => { if (report && (pageIndex + 1) * 20 < report.rows.length) { pageIndex++; renderDetails(); } });
    el('reportMethodology').innerHTML = methodology.map(p => `<li>${p}</li>`).join('');
    el('reportExport').addEventListener('click', async () => {
      if (!report || busy || !options.authorized()) return;
      const snapshot = report, details = el('reportIncludeDetails').checked;
      const roomLabel = el('reportRoom').selectedOptions[0].textContent, updatedLabel = updated;
      el('reportExport').disabled = true; el('reportExport').textContent = 'Preparando PDF…';
      try {
        const logoResponse = await fetch('assets/fms-logo.png');
        const logoBytes = logoResponse.ok ? new Uint8Array(await logoResponse.arrayBuffer()) : undefined;
        const bytes = await createPdf(snapshot, { details, logoBytes, updatedLabel, roomLabel });
        if (!options.authorized()) return;
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const link = document.createElement('a'); link.href = url; link.download = `relatorio-salas-${snapshot.filters.start}-a-${snapshot.filters.end}.pdf`; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        options.toast('PDF exportado com sucesso.');
      } catch (error) { options.toast(`Não foi possível gerar o PDF. ${error.message}`); }
      finally { el('reportExport').textContent = 'Exportar PDF'; el('reportExport').disabled = busy || !report; }
    });
    return { open: refresh, reset() { requestId++; source = null; report = null; busy = false; el('reportContent').hidden = true; el('reportExport').disabled = true; el('reportRefresh').disabled = false; } };
  }
  const api = { analyze, union, filterError, createPdf, init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoomReports = api;
})(typeof globalThis === 'undefined' ? this : globalThis);
