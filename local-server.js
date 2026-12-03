const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const reservationsHandler = require('./api/reservations');
const usersHandler = require('./api/users');
const authHandler = require('./api/auth');
const roomsHandler = require('./api/rooms');
const qrHandler = require('./api/qr');
const notificationsHandler = require('./api/notifications');
const studentReservationHandler = require('./api/student-reservation');
const auditHandler = require('./api/audit');
const studentsHandler = require('./api/students');
const bookingPolicyHandler = require('./api/booking-policy');

const port = Number(process.env.PORT || 3000);
const root = __dirname;
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((request, response) => {
  let parsedUrl;
  try { parsedUrl = new URL(request.url, `http://localhost:${port}`); }
  catch { response.writeHead(400).end('Endereço inválido'); return; }
  const apiRoute = [
    ['/api/reservations', reservationsHandler],
    ['/api/users', usersHandler],
    ['/api/auth', authHandler],
    ['/api/rooms', roomsHandler],
    ['/api/qr', qrHandler],
    ['/api/notifications', notificationsHandler],
    ['/api/student-reservation', studentReservationHandler],
    ['/api/audit', auditHandler],
    ['/api/students', studentsHandler],
    ['/api/booking-policy', bookingPolicyHandler],
  ].find(([route]) => parsedUrl.pathname === route);

  if (apiRoute) {
    const handler = apiRoute[1];
    let body = '';
    let size = 0;
    request.on('data', chunk => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        if (!response.writableEnded) response.writeHead(413).end('Corpo da requisição muito grande');
        return;
      }
      body += chunk;
    });
    request.on('end', async () => {
      if (response.writableEnded) return;
      try {
        request.body = body ? JSON.parse(body) : {};
      } catch {
        request.body = body;
      }
      request.query = Object.fromEntries(parsedUrl.searchParams.entries());

      response.status = (code) => {
        response.statusCode = code;
        return response;
      };
      response.json = (data) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify(data));
        return response;
      };

      try {
        await handler(request, response);
      } catch (err) {
        console.error('API Error:', err);
        response.status(500).json({ ok: false, error: 'Internal Server Error' });
      }
    });
    return;
  }

  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Método não permitido');
    return;
  }
  let requestPath;
  try { requestPath = decodeURIComponent(parsedUrl.pathname); }
  catch { response.writeHead(400).end('Endereço inválido'); return; }
  if (requestPath === '/' || requestPath === '/index') requestPath = '/index.html';
  if (requestPath === '/aluno') requestPath = '/aluno.html';
  const publicFiles = ['index.html', 'aluno.html', 'styles.css', 'app2.js', 'aluno.js', 'receipt.js', 'ensalamento-data.js', 'booking-policy.js', 'admin-booking.js', 'reservation-clock.js', 'reports.js'];
  const relativePath = requestPath.slice(1);
  const publicAsset = /^assets\/[a-z0-9_./-]+\.(?:png|jpe?g|svg|ico|webp)$/i.test(relativePath) && !relativePath.split('/').some(part => part.startsWith('.'));
  if (!publicFiles.includes(relativePath) && !publicAsset && relativePath !== 'assets/pdf-lib.min.js') {
    response.writeHead(404).end('Página não encontrada');
    return;
  }
  const filePath = path.resolve(root, relativePath);
  if (!filePath.startsWith(root + path.sep)) { response.writeHead(403).end('Acesso negado'); return; }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Página não encontrada');
      return;
    }
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : data);
  });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`Sistema disponível em http://localhost:${port}`);
  });
}
module.exports = server;
