const { readCollection, writeCollection, withDatabase } = require('./_database');
const { createSession, requireAuth, sessionCookie, clearSessionCookie } = require('./_auth');
const { hashPassword, verifyPassword } = require('./_password');


async function readUsers() { return readCollection('users'); }
async function writeUsers(data) { return writeCollection('users', data); }

const handler = withDatabase(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const session = await requireAuth(req, res);
    if (!session) return;
    return session
      ? res.status(200).json({ ok: true, authenticated: true, user: session })
      : res.status(401).json({ ok: false, authenticated: false });
  }

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearSessionCookie(req));
    return res.status(200).json({ ok: true });
  }

  if (!['POST', 'PATCH'].includes(req.method)) return res.status(405).json({ ok: false, error: 'Método não permitido.' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  if (req.method === 'PATCH') {
    const session = await requireAuth(req, res);
    if (!session) return;
    const { currentPassword, newPassword, confirmPassword } = body || {};
    if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 200) {
      return res.status(400).json({ ok: false, error: 'Informe a senha atual.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 3 || newPassword.length > 200) {
      return res.status(400).json({ ok: false, error: 'A nova senha deve ter entre 3 e 200 caracteres.' });
    }
    if (confirmPassword !== newPassword) {
      return res.status(400).json({ ok: false, error: 'A confirmação não corresponde à nova senha.' });
    }
    const users = await readUsers();
    const index = users.findIndex(user => String(user.id) === session.id);
    if (index < 0) return res.status(401).json({ ok: false, error: 'Sessão inválida. Entre novamente.' });
    if (!verifyPassword(currentPassword, users[index].password)) {
      return res.status(400).json({ ok: false, error: 'A senha atual está incorreta.' });
    }
    users[index] = { ...users[index], password: hashPassword(newPassword), updatedAt: new Date().toISOString() };
    await writeUsers(users);
    return res.status(200).json({ ok: true });
  }
  const login = String(body?.login || '').trim().toLocaleLowerCase('pt-BR');
  const password = String(body?.password || '');
  if (!login || login.length > 120 || !password || password.length > 200) return res.status(401).json({ ok: false, error: 'Usuário ou senha incorretos.' });
  const users = await readUsers();
  const index = users.findIndex(user => String(user.login || '').trim().toLocaleLowerCase('pt-BR') === login);
  const user = index >= 0 ? users[index] : null;
  if (!user || !verifyPassword(password, user.password)) {
    return res.status(401).json({ ok: false, error: 'Usuário ou senha incorretos.' });
  }

  if (!String(user.password).startsWith('scrypt$')) {
    users[index] = { ...user, password: hashPassword(password), updatedAt: new Date().toISOString() };
    await writeUsers(users);
  }

  const token = createSession(user);
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  return res.status(200).json({ ok: true, user: { id: user.id, name: user.name, ra: user.ra || '', role: user.role === 'operator' ? 'operator' : 'admin' } });
});

module.exports = (req, res) => {
  // Encerrar a sessão deve funcionar mesmo durante uma indisponibilidade do banco.
  if (req.method === 'DELETE') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Set-Cookie', clearSessionCookie(req));
    return res.status(200).json({ ok: true });
  }
  return handler(req, res);
};
