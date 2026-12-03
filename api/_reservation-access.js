const { createHmac, timingSafeEqual } = require('node:crypto');
const { signingSecret } = require('./_auth');
function signature(payload) {
  const secret = signingSecret();
  if (!secret) throw new Error('Segredo de acesso não configurado.');
  return createHmac('sha256', secret).update(`student-reservation.${payload}`).digest('base64url');
}
function createAccess(reservation) {
  const exp = new Date(`${reservation.date}T23:59:59-03:00`).getTime() + 30 * 86400000;
  const payload = Buffer.from(JSON.stringify({ id: reservation.id, exp })).toString('base64url');
  return `${payload}.${signature(payload)}`;
}
function readAccess(token) {
  try {
    if (typeof token !== 'string' || token.length > 1000) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const supplied = Buffer.from(parts[1]);
    const expected = Buffer.from(signature(parts[0]));
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const value = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return typeof value.id === 'string' && Number(value.exp) > Date.now() ? value : null;
  } catch { return null; }
}
module.exports = { createAccess, readAccess };
