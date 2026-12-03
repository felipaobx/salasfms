const { randomUUID } = require('node:crypto');
const { readSession } = require('./_auth');
const collections = { '/api/reservations': ['reservations', 'institutional'], '/api/student-reservation': ['reservations'], '/api/rooms': ['rooms', 'reservations', 'institutional'], '/api/users': ['users'], '/api/students': ['students'], '/api/booking-policy': ['blockedDates'] };
const safe = value => value && Object.fromEntries(Object.entries(value).filter(([key]) => !['password', 'managementToken', 'token'].includes(key)).sort(([a], [b]) => a.localeCompare(b)));
async function auditBefore(req) {
  if (!['POST', 'PUT', 'DELETE'].includes(req.method)) return null;
  const route = String(req.url || '').split('?')[0];
  const names = collections[route];
  if (!names) return null;
  const { readCollection } = require('./_database');
  const snapshots = [];
  for (const collection of names) snapshots.push({ collection, data: await readCollection(collection, []) });
  return { route, collections: snapshots };
}
async function auditAfter(req, before) {
  if (!before) return;
  const { readCollection, upsertCollection } = require('./_database');
  const session = readSession(req);
  const users = await readCollection('users', []);
  const operator = users.find(user => String(user.id) === session?.id);
  const entries = await readCollection('audit', []);
  const initialLength = entries.length;
  for (const snapshot of before.collections) {
    const currentData = await readCollection(snapshot.collection, []);
    const previous = new Map(snapshot.data.map(item => [String(item.id), safe(item)]));
    const current = new Map(currentData.map(item => [String(item.id), safe(item)]));
    const changes = [...new Set([...previous.keys(), ...current.keys()])].filter(id => JSON.stringify(previous.get(id)) !== JSON.stringify(current.get(id)));
    for (const id of changes) {
      const actor = before.route === '/api/student-reservation' || (!operator && snapshot.collection === 'reservations') ? { id: null, name: current.get(id)?.name || previous.get(id)?.name || 'Aluno', role: 'student' } : { id: operator?.id || session?.id, name: operator?.name || session?.name || 'Administrador', role: operator?.role || 'admin' };
      entries.push({ id: randomUUID(), createdAt: new Date().toISOString(), entity: snapshot.collection, entityId: id, action: !previous.has(id) ? 'created' : !current.has(id) ? 'deleted' : 'updated', actor, before: previous.get(id) || null, after: current.get(id) || null });
    }
  }
  if (entries.length === initialLength) return;
  await upsertCollection('audit', entries);
}
module.exports = { auditBefore, auditAfter };
