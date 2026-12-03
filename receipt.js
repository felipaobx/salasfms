(function(root) {
  async function createReservationPdf(reservation, options = {}) {
    const lib = options.pdfLib || root.PDFLib;
    if (!lib) throw new Error('A ferramenta de PDF não carregou. Atualize a página e tente novamente.');
    const { PDFDocument, StandardFonts, rgb, PDFName, PDFString } = lib;
    const pdf = await PDFDocument.create();
    pdf.setTitle('Comprovante de reserva de sala');
    pdf.setAuthor('Faculdade Medicina do Sertão');
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const page = pdf.addPage([595.28, 841.89]);
    const navy = rgb(.07, .22, .36), blue = rgb(.03, .48, .74);
    const muted = rgb(.32, .40, .47), pale = rgb(.94, .97, .99), lineColor = rgb(.81, .87, .91);
    const white = rgb(1, 1, 1), green = rgb(.16, .38, .23);
    const safeText = value => Array.from(String(value ?? '').replace(/[\r\n\t]/g, ' ')).map(char => { try { font.encodeText(char); return char; } catch { return '?'; } }).join('');
    const draw = (value, x, y, size = 12, face = font, color = navy) => page.drawText(safeText(value), { x, y, size, font: face, color });
    function lines(value, size, width, face = font) {
      const result = []; let current = '';
      for (const word of safeText(value).split(/\s+/)) {
        const next = current ? `${current} ${word}` : word;
        if (face.widthOfTextAtSize(next, size) <= width) { current = next; continue; }
        if (current) result.push(current);
        current = '';
        for (const char of word) {
          if (current && face.widthOfTextAtSize(current + char, size) > width) { result.push(current); current = ''; }
          current += char;
        }
      }
      if (current) result.push(current);
      return result;
    }
    function fit(value, initialSize, width, maxLines, face = bold) {
      let size = initialSize;
      while (lines(value, size, width, face).length > maxLines && size > 10) size -= .5;
      const wrapped = lines(value, size, width, face);
      if (wrapped.length > maxLines) {
        wrapped.length = maxLines;
        let last = wrapped[maxLines - 1];
        while (face.widthOfTextAtSize(`${last}...`, size) > width) last = last.slice(0, -1);
        wrapped[maxLines - 1] = `${last}...`;
      }
      return { size, lines: wrapped };
    }
    const box = (x, y, width, height, color = pale) => page.drawRectangle({ x, y, width, height, color });
    const dateValue = new Date(`${reservation.date}T12:00:00-03:00`);
    const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(dateValue);
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }).format(dateValue);
    const issued = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(reservation.createdAt || Date.now()));
    const duration = (Number(reservation.end.slice(0, 2)) * 60 + Number(reservation.end.slice(3)) - Number(reservation.start.slice(0, 2)) * 60 - Number(reservation.start.slice(3))) / 60;

    box(0, 709, 595.28, 133, navy);
    box(0, 705, 595.28, 4, blue);
    draw('FACULDADE MEDICINA DO SERTÃO', 40, 805, 10, bold, white);
    draw('PORTAL DO ALUNO  /  RESERVA DE SALAS', 40, 786, 9, font, rgb(.78, .88, .96));
    draw('Comprovante de reserva', 40, 748, 25, bold, white);
    draw('Guarde este documento para consultar seu agendamento.', 40, 725, 11, font, rgb(.85, .92, .97));
    if (options.logoBytes) {
      const logo = await pdf.embedPng(options.logoBytes);
      const size = logo.scaleToFit(122, 40);
      box(421, 779, 134, 49, white);
      page.drawImage(logo, { x: 427 + (122 - size.width) / 2, y: 783.5 + (40 - size.height) / 2, width: size.width, height: size.height });
    }

    box(40, 656, 515, 31, rgb(.90, .96, .91));
    draw('CONFIRMAÇÃO REGISTRADA NO SISTEMA', 54, 667, 11, bold, green);
    box(40, 540, 515, 100);
    box(40, 540, 4, 100, blue);
    draw('SALA RESERVADA', 58, 616, 10, bold, muted);
    const room = fit(options.roomName || reservation.roomName || 'Sala', 24, 479, 2);
    room.lines.forEach((text, index) => draw(text, 58, 584 - index * (room.size + 5), room.size, bold));

    box(40, 430, 251, 94);
    box(304, 430, 251, 94);
    draw('DATA', 58, 502, 10, bold, muted);
    draw(date, 58, 473, 23, bold);
    draw(weekday, 58, 450, 12, font, muted);
    draw('HORÁRIO', 322, 502, 10, bold, muted);
    draw(`${reservation.start} às ${reservation.end}`, 322, 473, 22, bold);
    draw(`${duration.toLocaleString('pt-BR')} hora${duration === 1 ? '' : 's'} de utilização`, 322, 450, 12, font, muted);

    draw('IDENTIFICAÇÃO DA RESERVA', 40, 404, 10, bold, muted);
    draw(`RA: ${reservation.ra || '-'}`, 40, 378, 16, bold);
    if (reservation.participants) draw(`Grupo: ${reservation.participants} alunos`, 304, 378, 16, bold);
    draw('PROTOCOLO', 40, 350, 9, bold, muted);
    const protocol = fit(reservation.id || '-', 12, 515, 2, font);
    protocol.lines.forEach((text, index) => draw(text, 40, 332 - index * 14, protocol.size));
    draw(`Confirmação registrada em ${issued}`, 40, 295, 10, font, muted);

    box(40, 155, 515, 120, rgb(.98, .97, .92));
    draw('LEMBRETES PARA UTILIZAR A SALA', 54, 253, 11, bold);
    const reminders = [
      'Grupo de 3 a 10 pessoas. Limite de 2 horas por aluno por dia.',
      'Respeite o início e o término do período reservado.',
      'Após 10 minutos de atraso, a reserva poderá ser cancelada.',
      'Mantenha a sala limpa e preserve os materiais da instituição.',
      'Não é permitido comer, dormir ou levar puffs para as salas.'
    ];
    let reminderY = 232;
    for (const reminder of reminders) {
      draw('•', 54, reminderY, 11, bold, muted);
      for (const text of lines(reminder, 11, 475)) { draw(text, 67, reminderY, 11); reminderY -= 15; }
      reminderY -= 2;
    }
    if (options.managementUrl) {
      box(40, 82, 515, 54, navy);
      draw('GERENCIAR MINHA RESERVA', 54, 113, 12, bold, white);
      draw('Clique neste bloco para abrir seu link privado no portal.', 54, 94, 11, font, rgb(.85, .92, .97));
      const annotation = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [40, 82, 555, 136], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(options.managementUrl) } }));
      page.node.set(PDFName.of('Annots'), pdf.context.obj([annotation]));
      draw('Seu link é privado. Guarde o PDF e evite compartilhá-lo.', 40, 63, 10, font, muted);
    } else {
      draw('Consulte suas reservas pelo RA no Portal do Aluno.', 40, 112, 12, bold);
      draw('As regras completas de utilização estão disponíveis no portal.', 40, 92, 11, font, muted);
    }
    page.drawLine({ start: { x: 40, y: 47 }, end: { x: 555, y: 47 }, thickness: .6, color: lineColor });
    draw('Consulte o portal para verificar a situação atual da reserva.', 40, 29, 9, font, muted);
    draw('1 / 1', 529, 29, 9, font, muted);
    return pdf.save();
  }
  root.createReservationPdf = createReservationPdf;
  if (typeof module !== 'undefined') module.exports = { createReservationPdf };
})(typeof window !== 'undefined' ? window : globalThis);
